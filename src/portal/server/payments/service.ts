import "server-only";
import { z } from "zod";
import { Prisma } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { formatMoney, parseMoney } from "../money";
import { putFile, readFile } from "../storage";
import { getBusinessProfile } from "../settings/service";
import { applyConfirmedPayment, applyProcessedRefund, lockInvoice, notifyAdminsOfPayment } from "../billing/ledger";
import { balanceOf, manualMethods, needsReference } from "../billing/types";
import { todayIST } from "../billing/service";
import { queueEmail } from "../email/send";
import { env } from "../env";
import {
  capturePayment, createOrder, fetchPayment, fetchRefund, orderPayments, razorpayStatus, refundPayment, verifyCheckoutSignature, verifyWebhookSignature,
  RazorpayError, type RazorpayConfig, type RzpPayment,
} from "./razorpay";

const money = (minor: bigint, c = "INR") => formatMoney(minor, c)!;
/** UTR and cheque references compared without spaces, dashes or case. */
export const referenceKey = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
const DUPLICATE = "This transaction reference has already been recorded. If you paid twice, add a note with the second reference.";

export const PROOF_LIMIT = 1_500_000;
/** PNG, JPEG or PDF, checked by content, not by name. */
export function proofType(b: Uint8Array): "image/png" | "image/jpeg" | "application/pdf" | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return "application/pdf";
  return null;
}

const manualSchema = z.object({
  method: z.enum(manualMethods.map(([k]) => k) as [string, ...string[]], { message: "Choose how you paid." }),
  amount: z.string().trim().min(1, "Enter the amount you paid.").max(20),
  reference: optionalText(60),
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose the payment date."),
  note: optionalText(1000),
});

function readManual(raw: unknown, balance: bigint, issueDate: Date, currency: string) {
  const v = parse(manualSchema, raw);
  const fields: Record<string, string> = {};
  let amount: bigint | null = null;
  try { amount = parseMoney(v.amount); } catch (e) { fields.amount = (e as Error).message; }
  if (!fields.amount && (!amount || amount <= 0n)) fields.amount = "Enter an amount above zero.";
  if (amount && amount > balance) fields.amount = `At most ${money(balance, currency)} is outstanding.`;
  if (needsReference(v.method) && (!v.reference || referenceKey(v.reference).length < 4)) fields.reference = v.method === "CHEQUE" ? "Enter the cheque number." : "Enter the UTR or transaction reference.";
  const paidOn = new Date(`${v.paidOn}T00:00:00Z`);
  if (Number.isNaN(paidOn.getTime()) || paidOn.getTime() > todayIST().date.getTime()) fields.paidOn = "The payment date cannot be in the future.";
  else if (paidOn.getTime() < issueDate.getTime() - 90 * 86_400_000) fields.paidOn = "That date is long before the invoice. Check it.";
  if (Object.keys(fields).length) throw new AppError("INVALID", Object.values(fields)[0]!, fields);
  return { method: v.method as (typeof manualMethods)[number][0], amount: amount!, reference: v.reference ?? null, key: v.reference ? referenceKey(v.reference) || null : null, paidOn, note: v.note ?? null };
}

async function assertFreshReference(tx: Prisma.TransactionClient, key: string | null) {
  if (!key) return;
  if (await tx.payment.findFirst({ where: { referenceKey: key, status: { not: "REJECTED" } }, select: { id: true } })) throw new AppError("CONFLICT", DUPLICATE, { reference: DUPLICATE });
}

/* ─── Manual payments ─────────────────────────────────────────────────────── */

/**
 * The client says they paid outside the portal. This never changes the balance: it waits for the
 * owner to check the real bank records and confirm or reject it.
 */
export async function submitManualPayment(actor: ClientActor, invoiceId: string, raw: unknown, proof: { bytes: Uint8Array; filename: string } | null) {
  if (proof && proof.bytes.length > PROOF_LIMIT) throw new AppError("INVALID", "The proof must be under 1.5 MB.", { proof: "Under 1.5 MB, please." });
  const type = proof ? proofType(proof.bytes) : null;
  if (proof && !type) throw new AppError("INVALID", "Upload a PNG or JPEG screenshot, or a PDF.", { proof: "PNG, JPEG or PDF only." });
  try {
    return await db.$transaction(async (tx) => {
      const inv = await lockInvoice(tx, invoiceId, actor.clientId);
      if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") throw new AppError("CONFLICT", "This invoice is not open for payment.");
      if (!inv.allowManual || !inv.client.allowManualPayment) throw new AppError("FORBIDDEN", "Manual payment is not available for this invoice.");
      const pending = await tx.payment.aggregate({ where: { invoiceId, status: "SUBMITTED" }, _sum: { amountMinor: true } });
      const open = balanceOf(inv) - (pending._sum.amountMinor ?? 0n);
      if (open <= 0n) throw new AppError("CONFLICT", "Payments already waiting for confirmation cover the balance.");
      const m = readManual(raw, open, inv.issueDate!, inv.currency);
      if (needsReference(m.method) && !proof) throw new AppError("INVALID", "Upload the payment screenshot or bank advice.", { proof: "Upload the screenshot or advice." });
      await assertFreshReference(tx, m.key);
      const contact = await tx.clientContact.findFirst({ where: { userId: actor.userId, clientId: actor.clientId, status: "ACTIVE" }, select: { name: true } });
      if (!contact) throw new AppError("FORBIDDEN", "Your access to this company is not active.");
      const file = proof ? await putFile(tx, { bytes: proof.bytes, filename: proof.filename.replace(/[^A-Za-z0-9._-]+/g, "-").slice(-80) || "proof", contentType: type!, clientId: actor.clientId, prefix: `payments/${invoiceId}` }) : null;
      const p = await tx.payment.create({ data: { invoiceId, clientId: actor.clientId, method: m.method, source: "CLIENT", status: "SUBMITTED", amountMinor: m.amount, currency: inv.currency, reference: m.reference, referenceKey: m.key, paidOn: m.paidOn, note: m.note, proofFileId: file?.id ?? null, submittedById: actor.userId }, select: { id: true } });
      await audit(actor, { action: "payment.submitted", entityType: "Invoice", entityId: invoiceId, clientId: actor.clientId, details: { paymentId: p.id, amountMinor: m.amount.toString(), method: m.method } }, tx);
      await notifyAdminsOfPayment(tx, { invoiceId, clientId: inv.clientId, companyName: inv.client.companyName, number: inv.number!, amountMinor: m.amount, currency: inv.currency, key: `submitted:${p.id}`, what: "Payment to verify", note: `${contact.name} reports a ${m.method.replace("_", " ").toLowerCase()} payment${m.reference ? `, reference ${m.reference}` : ""}. Check your bank records before confirming.` });
      return p;
    });
  } catch (e) {
    if (isUnique(e)) throw new AppError("CONFLICT", DUPLICATE, { reference: DUPLICATE });
    throw e;
  }
}

export async function reviewPayment(actor: Actor | null, paymentId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.discriminatedUnion("decision", [z.object({ decision: z.literal("confirm") }), z.object({ decision: z.literal("reject"), reason: z.string().trim().min(5, "Tell the client why.").max(1000) })]), raw);
  return db.$transaction(async (tx) => {
    const pre = await tx.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } });
    if (!pre) throw notFound("Payment");
    const inv = await lockInvoice(tx, pre.invoiceId);
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (p.status !== "SUBMITTED") throw new AppError("CONFLICT", "This payment has already been reviewed.");
    if (v.decision === "reject") {
      await tx.payment.update({ where: { id: paymentId }, data: { status: "REJECTED", reviewedById: actor.userId, reviewedAt: new Date(), rejectReason: v.reason } });
      if (p.submittedById) {
        const c = await tx.clientContact.findFirst({ where: { userId: p.submittedById, clientId: p.clientId }, select: { name: true, email: true } });
        if (c) {
          const key = `payment-rejected:${p.id}`;
          await tx.notification.create({ data: { userId: p.submittedById, kind: "payment.rejected", title: `Payment not confirmed: ${money(p.amountMinor, p.currency)}`, body: v.reason.slice(0, 140), href: `/portal/invoices/${inv.id}`, dedupeKey: key } });
          await queueEmail(tx, { template: "payment.rejected", to: c.email, clientId: p.clientId, dedupeKey: key, data: { name: c.name, invoice: inv.number!, amount: money(p.amountMinor, p.currency), reason: v.reason, url: `${env.PORTAL_URL}/portal/invoices/${inv.id}` } });
        }
      }
      await audit(actor, { action: "payment.rejected", entityType: "Invoice", entityId: inv.id, clientId: inv.clientId, details: { paymentId, reason: v.reason } }, tx);
      return { confirmed: false };
    }
    if (inv.status === "CANCELLED" || inv.status === "CREDITED") throw new AppError("CONFLICT", "This invoice is closed. Reject the submission and return the money.");
    if (p.amountMinor > balanceOf(inv)) throw new AppError("CONFLICT", `This is more than the ${money(balanceOf(inv), inv.currency)} still owed. Reject it, or record the correct amount yourself.`);
    await tx.payment.update({ where: { id: paymentId }, data: { status: "CONFIRMED", reviewedById: actor.userId, reviewedAt: new Date() } });
    await applyConfirmedPayment(tx, actor, inv, paymentId);
    return { confirmed: true };
  });
}

/** The owner records money received outside the portal (bank, cash, cheque). Counts at once. */
export async function recordPayment(actor: Actor | null, invoiceId: string, raw: unknown) {
  assertAdmin(actor);
  try {
    return await db.$transaction(async (tx) => {
      const inv = await lockInvoice(tx, invoiceId);
      if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") throw new AppError("CONFLICT", "This invoice is not open for payment.");
      const m = readManual(raw, balanceOf(inv), inv.issueDate!, inv.currency);
      await assertFreshReference(tx, m.key);
      const p = await tx.payment.create({ data: { invoiceId, clientId: inv.clientId, method: m.method, source: "ADMIN", status: "CONFIRMED", amountMinor: m.amount, currency: inv.currency, reference: m.reference, referenceKey: m.key, paidOn: m.paidOn, note: m.note, submittedById: actor.userId, reviewedById: actor.userId, reviewedAt: new Date() }, select: { id: true } });
      await applyConfirmedPayment(tx, actor, inv, p.id);
      return p;
    });
  } catch (e) {
    if (isUnique(e)) throw new AppError("CONFLICT", DUPLICATE, { reference: DUPLICATE });
    throw e;
  }
}

export async function getPaymentProof(actor: Actor, paymentId: string) {
  const p = await db.payment.findUnique({ where: { id: paymentId }, select: { proofFileId: true, clientId: true, invoiceId: true } });
  if (!p || !p.proofFileId || (actor.role === "CLIENT" && p.clientId !== actor.clientId)) throw notFound("Proof");
  const f = await readFile(p.proofFileId);
  if (!f) throw notFound("Proof");
  await audit(actor, { action: "payment.proof.viewed", entityType: "Invoice", entityId: p.invoiceId, clientId: p.clientId, details: { paymentId } });
  return f;
}

/* ─── Refunds ─────────────────────────────────────────────────────────────── */

export async function refund(actor: Actor | null, paymentId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ amount: z.string().trim().min(1, "Enter the amount to refund.").max(20), reason: z.string().trim().min(5, "Give a reason.").max(500) }), raw);
  let amount = 0n;
  try { amount = parseMoney(v.amount) ?? 0n; } catch (e) { throw new AppError("INVALID", (e as Error).message, { amount: (e as Error).message }); }
  if (amount <= 0n) throw new AppError("INVALID", "Enter an amount above zero.", { amount: "Enter an amount above zero." });

  const created = await db.$transaction(async (tx) => {
    const pre = await tx.payment.findUnique({ where: { id: paymentId }, select: { invoiceId: true } });
    if (!pre) throw notFound("Payment");
    await lockInvoice(tx, pre.invoiceId);
    const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { refunds: { where: { status: "PENDING" }, select: { amountMinor: true } } } });
    if (p.status !== "CONFIRMED") throw new AppError("CONFLICT", "Only a confirmed payment can be refunded.");
    const pendingSum = p.refunds.reduce((s, r) => s + r.amountMinor, 0n);
    const left = p.amountMinor - p.refundedMinor - pendingSum;
    if (amount > left) throw new AppError("INVALID", `At most ${money(left, p.currency)} of this payment can still be refunded.`, { amount: `At most ${money(left, p.currency)}.` });
    const r = await tx.refund.create({ data: { paymentId, amountMinor: amount, reason: v.reason, createdById: actor.userId, status: p.method === "RAZORPAY" ? "PENDING" : "PROCESSED", processedAt: p.method === "RAZORPAY" ? null : new Date() }, select: { id: true } });
    await audit(actor, { action: "refund.created", entityType: "Invoice", entityId: p.invoiceId, clientId: p.clientId, details: { refundId: r.id, paymentId, amountMinor: amount.toString(), method: p.method } }, tx);
    // Money returned outside the portal (bank, cash): the owner has already sent it, so it counts now.
    if (p.method !== "RAZORPAY") await applyProcessedRefund(tx, actor, r.id);
    return { refundId: r.id, razorpay: p.method === "RAZORPAY", providerPaymentId: p.providerPaymentId };
  });
  if (!created.razorpay) return { status: "processed" as const };

  const st = razorpayStatus();
  if (!st.ok) {
    await db.refund.update({ where: { id: created.refundId }, data: { status: "FAILED" } });
    throw new AppError("CONFLICT", "Razorpay is not configured, so the refund could not be sent. Nothing was refunded.");
  }
  try {
    const res = await refundPayment(st.config, created.providerPaymentId!, Number(amount), { refund_id: created.refundId, reason: v.reason.slice(0, 200) });
    await db.refund.update({ where: { id: created.refundId }, data: { providerRefundId: res.id } });
    return { status: await syncRefund(st.config, created.refundId, res) };
  } catch (e) {
    await db.refund.update({ where: { id: created.refundId }, data: { status: "FAILED" } });
    await audit(actor, { action: "refund.failed", entityType: "Refund", entityId: created.refundId, details: { error: e instanceof Error ? e.message.slice(0, 200) : "failed" } });
    throw new AppError("CONFLICT", `Razorpay refused the refund: ${e instanceof RazorpayError ? e.message : "try again later"}. Nothing was refunded.`);
  }
}

/** Brings a Razorpay refund up to date. Idempotent: applies the money only on the PENDING to PROCESSED step. */
async function syncRefund(cfg: RazorpayConfig, refundId: string, known?: { id: string; status: string }) {
  const r0 = await db.refund.findUnique({ where: { id: refundId }, include: { payment: { select: { providerPaymentId: true } } } });
  if (!r0 || r0.status !== "PENDING" || !r0.providerRefundId) return r0?.status === "PROCESSED" ? "processed" : r0?.status === "FAILED" ? "failed" : "pending";
  const remote = known?.id === r0.providerRefundId ? known : await fetchRefund(cfg, r0.payment.providerPaymentId!, r0.providerRefundId);
  if (remote.status === "pending") return "pending" as const;
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string }[]>`SELECT status FROM refunds WHERE id = ${refundId} FOR UPDATE`;
    if (rows[0]?.status !== "PENDING") return rows[0]?.status === "PROCESSED" ? ("processed" as const) : ("failed" as const);
    if (remote.status === "processed") {
      await tx.refund.update({ where: { id: refundId }, data: { status: "PROCESSED", processedAt: new Date() } });
      await applyProcessedRefund(tx, null, refundId);
      return "processed" as const;
    }
    await tx.refund.update({ where: { id: refundId }, data: { status: "FAILED" } });
    await audit(null, { action: "refund.failed", entityType: "Refund", entityId: refundId }, tx);
    return "failed" as const;
  });
}

/* ─── Razorpay ────────────────────────────────────────────────────────────── */

function config() {
  const st = razorpayStatus();
  if (!st.ok) throw new AppError("CONFLICT", "Online payment is not available right now. Please pay by bank transfer or UPI.");
  return st.config;
}

/**
 * Creates (or reuses) an order for an amount the server decides: the whole balance, or a part of it
 * when the invoice allows part payments. The browser never chooses what is charged beyond that.
 */
export async function startOnlinePayment(actor: ClientActor, invoiceId: string, raw: unknown) {
  const { amount: typed } = parse(z.object({ amount: z.string().trim().max(20).optional() }), raw);
  const cfg = config();
  const profile = await getBusinessProfile();
  if (!profile.razorpayEnabled) throw new AppError("CONFLICT", "Online payment is not available right now. Please pay by bank transfer or UPI.");
  const inv = await db.invoice.findFirst({ where: { id: invoiceId, clientId: actor.clientId }, select: { id: true, number: true, status: true, currency: true, totalMinor: true, paidMinor: true, creditedMinor: true, allowRazorpay: true, allowPartial: true, client: { select: { reference: true, allowRazorpay: true } } } });
  if (!inv) throw notFound("Invoice");
  if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") throw new AppError("CONFLICT", "This invoice is not open for payment.");
  if (!inv.allowRazorpay || !inv.client.allowRazorpay) throw new AppError("FORBIDDEN", "Online payment is not available for this invoice.");
  const balance = balanceOf(inv);
  let amount = balance;
  if (typed && inv.allowPartial) {
    try { amount = parseMoney(typed) ?? balance; } catch (e) { throw new AppError("INVALID", (e as Error).message, { amount: (e as Error).message }); }
  }
  if (amount > balance) throw new AppError("INVALID", `At most ${money(balance, inv.currency)} is outstanding.`, { amount: `At most ${money(balance, inv.currency)}.` });
  if (amount < 100n) throw new AppError("INVALID", "Online payments start at ₹1.", { amount: "At least ₹1." });

  const fresh = await db.razorpayOrder.findFirst({ where: { invoiceId, amountMinor: amount, status: "CREATED", mode: cfg.mode, createdAt: { gt: new Date(Date.now() - 30 * 60_000) } }, orderBy: { createdAt: "desc" } });
  let orderId = fresh?.providerOrderId;
  if (!orderId) {
    const o = await createOrder(cfg, { amount: Number(amount), currency: inv.currency, receipt: inv.number!.slice(0, 40), notes: { invoice_id: inv.id, invoice_number: inv.number!, client: inv.client.reference } });
    if (o.amount !== Number(amount) || o.currency !== inv.currency) throw new AppError("CONFLICT", "Razorpay returned a different amount. Nothing was charged.");
    await db.razorpayOrder.create({ data: { providerOrderId: o.id, invoiceId, amountMinor: amount, currency: inv.currency, mode: cfg.mode, createdById: actor.userId } });
    await audit(actor, { action: "payment.order.created", entityType: "Invoice", entityId: invoiceId, clientId: actor.clientId, details: { orderId: o.id, amountMinor: amount.toString(), mode: cfg.mode } });
    orderId = o.id;
  }
  const user = await db.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { name: true, email: true } });
  return { keyId: cfg.keyId, orderId, amount: Number(amount), currency: inv.currency, description: `Invoice ${inv.number}`, prefill: { name: user.name ?? "", email: user.email }, checkoutUrl: cfg.checkoutUrl, mode: cfg.mode };
}

export type SettleResult = { state: "paid" | "pending" | "failed" | "ignored"; message?: string };

/**
 * The single place a Razorpay payment becomes money on an invoice. Always re-reads the payment from
 * Razorpay (never trusts the browser or a webhook body), checks it belongs to one of our orders for the
 * exact amount and currency, captures it if only authorised, and records it once (unique payment id
 * plus the invoice lock). Safe to call any number of times, in any order.
 */
export async function settleRazorpayPayment(cfg: RazorpayConfig, providerPaymentId: string, actor: Actor | null): Promise<SettleResult> {
  let pay: RzpPayment = await fetchPayment(cfg, providerPaymentId);
  if (!pay.order_id) return { state: "ignored" };
  const order = await db.razorpayOrder.findUnique({ where: { providerOrderId: pay.order_id }, include: { invoice: { select: { id: true, clientId: true, number: true, client: { select: { companyName: true } } } } } });
  if (!order) return { state: "ignored" };
  if (pay.currency !== order.currency || BigInt(pay.amount) !== order.amountMinor) {
    await db.razorpayOrder.update({ where: { id: order.id }, data: { lastError: `Amount or currency mismatch on ${pay.id}` } });
    await db.$transaction((tx) => notifyAdminsOfPayment(tx, { invoiceId: order.invoiceId, clientId: order.invoice.clientId, companyName: order.invoice.client.companyName, number: order.invoice.number!, amountMinor: BigInt(pay.amount), currency: pay.currency, key: `mismatch:${pay.id}`, what: "Payment needs checking", note: `Razorpay payment ${pay.id} does not match its order. It was not counted.` }));
    return { state: "failed", message: "The payment did not match the invoice. It was not counted; we will look into it." };
  }
  if (pay.status === "authorized") {
    try { pay = await capturePayment(cfg, pay.id, pay.amount, pay.currency); } catch { return { state: "pending", message: "Your bank approved the payment and we are confirming it." }; }
  }
  if (pay.status === "failed") {
    await db.razorpayOrder.updateMany({ where: { id: order.id, status: "CREATED" }, data: { lastError: (pay.error_description ?? "Payment failed").slice(0, 300) } });
    return { state: "failed", message: pay.error_description ?? "The payment did not go through." };
  }
  if (pay.status !== "captured" && pay.status !== "refunded") return { state: "pending", message: "We are confirming your payment." };

  return db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, order.invoiceId);
    if (await tx.payment.findUnique({ where: { providerPaymentId: pay.id }, select: { id: true } })) return { state: "paid" as const };
    const p = await tx.payment.create({
      data: { invoiceId: inv.id, clientId: inv.clientId, method: "RAZORPAY", source: "RAZORPAY", status: "CONFIRMED", amountMinor: order.amountMinor, currency: order.currency, reference: pay.id, paidOn: todayIST().date, providerPaymentId: pay.id, orderId: order.id, reviewedAt: new Date(), note: pay.method ? `Paid by ${pay.method}` : null },
      select: { id: true },
    });
    await tx.razorpayOrder.update({ where: { id: order.id }, data: { status: "PAID", lastError: null } });
    await applyConfirmedPayment(tx, actor, inv, p.id);
    return { state: "paid" as const };
  });
}

const checkoutSchema = z.object({ orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/), paymentId: z.string().regex(/^pay_[A-Za-z0-9]{6,40}$/), signature: z.string().regex(/^[0-9a-f]{64}$/i) });

/** Checkout handed us a payment. Verify its signature, then settle from Razorpay's own record. */
export async function confirmCheckout(actor: ClientActor, raw: unknown): Promise<SettleResult> {
  const v = parse(checkoutSchema, raw);
  const cfg = config();
  const order = await db.razorpayOrder.findUnique({ where: { providerOrderId: v.orderId }, select: { invoiceId: true, invoice: { select: { clientId: true } } } });
  if (!order || order.invoice.clientId !== actor.clientId) throw notFound("Payment");
  if (!verifyCheckoutSignature(cfg, v.orderId, v.paymentId, v.signature)) {
    await audit(actor, { action: "payment.signature.invalid", entityType: "Invoice", entityId: order.invoiceId, clientId: actor.clientId, details: { orderId: v.orderId, paymentId: v.paymentId } });
    throw new AppError("INVALID", "We could not verify this payment. If money left your account, it will be matched or returned automatically.");
  }
  return settleRazorpayPayment(cfg, v.paymentId, actor);
}

/** Records a failed or cancelled checkout so the owner can see attempts. Changes no money. */
export async function noteCheckoutProblem(actor: ClientActor, raw: unknown) {
  const v = parse(z.object({ orderId: z.string().regex(/^order_[A-Za-z0-9]{6,40}$/), kind: z.enum(["failed", "cancelled"]), message: optionalText(300) }), raw);
  const order = await db.razorpayOrder.findUnique({ where: { providerOrderId: v.orderId }, select: { id: true, invoiceId: true, status: true, invoice: { select: { clientId: true } } } });
  if (!order || order.invoice.clientId !== actor.clientId) return;
  if (order.status === "CREATED" && v.kind === "failed") await db.razorpayOrder.update({ where: { id: order.id }, data: { lastError: (v.message ?? "Payment failed").slice(0, 300) } });
  await audit(actor, { action: v.kind === "failed" ? "payment.online.failed" : "payment.online.cancelled", entityType: "Invoice", entityId: order.invoiceId, clientId: actor.clientId, details: { orderId: v.orderId, message: v.message ?? null } });
}

/**
 * Webhook entry. The raw body is verified before it is parsed. Each event id is stored once, so retries
 * and replays are answered without doing anything twice; the work itself re-reads Razorpay, so events
 * arriving out of order still end in the right state.
 */
export async function handleRazorpayWebhook(rawBody: Buffer, signature: string | null, eventId: string | null): Promise<{ status: number; body: string }> {
  const st = razorpayStatus();
  if (!st.ok || !st.config.webhookSecret) return { status: 503, body: "not configured" };
  if (!signature || !verifyWebhookSignature(st.config.webhookSecret, rawBody, signature)) return { status: 400, body: "invalid signature" };
  if (!eventId || !/^[A-Za-z0-9_-]{6,80}$/.test(eventId)) return { status: 400, body: "missing event id" };
  let body: { event?: string; payload?: { payment?: { entity?: { id?: string } }; refund?: { entity?: { id?: string } } } };
  try { body = JSON.parse(rawBody.toString("utf8")); } catch { return { status: 400, body: "invalid json" }; }
  const type = String(body.event ?? "unknown").slice(0, 60);

  let ev = await db.webhookEvent.findUnique({ where: { provider_eventId: { provider: "razorpay", eventId } } });
  if (ev?.processedAt) return { status: 200, body: "duplicate" };
  if (!ev) {
    try {
      ev = await db.webhookEvent.create({ data: { provider: "razorpay", eventId, type, payload: body as Prisma.InputJsonValue } });
    } catch (e) {
      if (isUnique(e)) return { status: 200, body: "duplicate" };
      throw e;
    }
  }
  try {
    const paymentId = body.payload?.payment?.entity?.id;
    const refundId = body.payload?.refund?.entity?.id;
    if (["payment.captured", "payment.authorized", "payment.failed", "order.paid"].includes(type) && paymentId) {
      await settleRazorpayPayment(st.config, paymentId, null);
    } else if ((type === "refund.processed" || type === "refund.failed") && refundId) {
      const r = await db.refund.findUnique({ where: { providerRefundId: refundId }, select: { id: true } });
      if (r) await syncRefund(st.config, r.id);
    }
    await db.webhookEvent.update({ where: { id: ev.id }, data: { processedAt: new Date(), error: null } });
    return { status: 200, body: "ok" };
  } catch (e) {
    await db.webhookEvent.update({ where: { id: ev.id }, data: { error: (e instanceof Error ? e.message : "failed").slice(0, 500) } });
    return { status: 500, body: "retry" }; // Razorpay retries; the event id keeps it idempotent
  }
}

/** Catches anything a missed webhook or a closed browser left behind. Run by the job tick. */
export async function reconcileRazorpay() {
  const st = razorpayStatus();
  if (!st.ok) return { orders: 0, refunds: 0 };
  const cfg = st.config;
  const orders = await db.razorpayOrder.findMany({ where: { status: "CREATED", mode: cfg.mode, createdAt: { lt: new Date(Date.now() - 3 * 60_000) } }, orderBy: { createdAt: "asc" }, take: 20 });
  let settled = 0;
  for (const o of orders) {
    try {
      const { items } = await orderPayments(cfg, o.providerOrderId);
      for (const p of items) if (p.status === "captured" || p.status === "authorized") { if ((await settleRazorpayPayment(cfg, p.id, null)).state === "paid") settled++; }
      if (!items.some((p) => p.status === "captured" || p.status === "authorized") && o.createdAt.getTime() < Date.now() - 2 * 86_400_000) {
        await db.razorpayOrder.updateMany({ where: { id: o.id, status: "CREATED" }, data: { status: "EXPIRED" } });
      }
    } catch { /* try again on the next tick */ }
  }
  const refunds = await db.refund.findMany({ where: { status: "PENDING", providerRefundId: { not: null } }, take: 20, select: { id: true } });
  for (const r of refunds) { try { await syncRefund(cfg, r.id); } catch { /* next tick */ } }
  return { orders: settled, refunds: refunds.length };
}
