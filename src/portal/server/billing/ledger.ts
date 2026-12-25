import "server-only";
import { queueStartCheck } from "../projects/automation";
import { careOnInvoicePaid } from "../care/hooks";
import type { Prisma } from "@/portal/generated/prisma/client";
import type { Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { formatRef, nextNumber } from "../numbering";
import { queueEmail } from "../email/send";
import { formatMoney } from "../money";
import { notFound } from "../errors";
import { getBusinessProfile } from "../settings/service";
import { appendSystemDocumentVersion } from "../documents/service";
import type { Actor } from "../auth/policy";
import { receiptMarkup } from "./render";
import { balanceOf, methodLabel, settledStatus } from "./types";

/**
 * Every change to what a client owes goes through here, inside a transaction that holds the invoice
 * row lock, so two payments (or a payment and a webhook retry) can never both read the old balance.
 */

export async function lockInvoice(tx: Tx, id: string, clientId?: string) {
  const rows = clientId
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM invoices WHERE id = ${id} AND client_id = ${clientId} FOR UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM invoices WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Invoice");
  return tx.invoice.findUniqueOrThrow({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      client: { select: { id: true, companyName: true, reference: true, gstin: true, state: true, status: true, email: true, addressLine1: true, addressLine2: true, city: true, postalCode: true, allowManualPayment: true, allowRazorpay: true, contacts: { where: { isPrimary: true }, take: 1, select: { name: true } } } },
      project: { select: { id: true, name: true, reference: true } },
      offer: { select: { id: true, reference: true, title: true, status: true } },
    },
  });
}
export type LockedInvoice = Awaited<ReturnType<typeof lockInvoice>>;

/** Who hears about an invoice: active portal contacts, or the company email when nobody uses the portal yet. */
export async function billingContacts(tx: Tx, clientId: string) {
  const contacts = await tx.clientContact.findMany({ where: { clientId, status: "ACTIVE", userId: { not: null } }, select: { id: true, name: true, email: true, userId: true } });
  if (contacts.length) return contacts;
  const c = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { companyName: true, email: true } });
  return [{ id: `client:${clientId}`, name: c.companyName, email: c.email, userId: null as string | null }];
}

export async function notifyAdminsOfPayment(tx: Tx, n: { invoiceId: string; clientId: string; what: string; companyName: string; number: string; amountMinor: bigint; currency: string; note: string | null; key: string }) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  const amount = formatMoney(n.amountMinor, n.currency)!;
  for (const a of admins) {
    await tx.notification.create({ data: { userId: a.id, kind: "payment.admin", title: `${n.what}: ${amount}`, body: `${n.companyName} · ${n.number}${n.note ? ` · ${n.note.slice(0, 100)}` : ""}`, href: `/admin/invoices/${n.invoiceId}`, dedupeKey: `pay-admin:${n.key}:${a.id}` } });
  }
  if (env.ADMIN_NOTIFICATION_EMAIL) {
    await queueEmail(tx, { template: "admin.payment", to: env.ADMIN_NOTIFICATION_EMAIL, clientId: n.clientId, dedupeKey: `pay-admin-mail:${n.key}`, data: { what: n.what, companyName: n.companyName, invoice: n.number, amount, note: n.note, url: `${env.PORTAL_URL}/admin/invoices/${n.invoiceId}` } });
  }
}

const ymd = (d: Date) => d.toISOString().slice(0, 10);
const todayYmd = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

/**
 * Counts a payment towards its invoice and issues its receipt, exactly once (the receipt is unique per
 * payment). The payment row must already be CONFIRMED and the invoice locked by the caller.
 */
export async function applyConfirmedPayment(tx: Tx, actor: Actor | null, inv: LockedInvoice, paymentId: string) {
  const p = await tx.payment.findUniqueOrThrow({ where: { id: paymentId }, include: { receipt: { select: { id: true } } } });
  if (p.status !== "CONFIRMED" || p.invoiceId !== inv.id) throw new Error("applyConfirmedPayment: payment is not a confirmed payment of this invoice");
  if (p.receipt) return { receiptId: p.receipt.id, duplicate: true };

  const paid = inv.paidMinor + p.amountMinor;
  const frozen = inv.status === "CANCELLED" || inv.status === "CREDITED";
  const status = frozen ? inv.status : settledStatus({ totalMinor: inv.totalMinor, paidMinor: paid, creditedMinor: inv.creditedMinor });
  await tx.invoice.update({ where: { id: inv.id }, data: { paidMinor: paid, status, version: { increment: 1 } } });
  const balance = balanceOf({ totalMinor: inv.totalMinor, paidMinor: paid, creditedMinor: inv.creditedMinor });

  const profile = await getBusinessProfile();
  const number = formatRef("WB-R", await nextNumber(tx, "receipt"));
  const date = todayYmd();
  const body = receiptMarkup({
    number, date, currency: p.currency, companyName: inv.client.companyName, clientReference: inv.client.reference, invoiceNumber: inv.number!, invoiceTitle: inv.title,
    project: inv.project ? { name: inv.project.name, reference: inv.project.reference } : null, amountMinor: p.amountMinor, method: methodLabel[p.method] ?? p.method,
    reference: p.reference ?? p.providerPaymentId, paidOn: ymd(p.paidOn), invoiceTotalMinor: inv.totalMinor - inv.creditedMinor, balanceAfterMinor: balance > 0n ? balance : 0n,
    legalName: profile.legalName, gstin: inv.taxMode !== "NONE" ? profile.gstin : null,
  });
  const doc = await appendSystemDocumentVersion(tx, {
    documentId: null, type: "PAYMENT_RECEIPT", title: `Receipt ${number} for ${inv.number}`, clientId: inv.clientId, projectId: inv.projectId, body,
    data: { ref: number, issuedOn: `${date}T00:00:00Z`, meta: [["Receipt", number], ["Client", inv.client.companyName], ["Invoice", inv.number!], ["Amount", formatMoney(p.amountMinor, p.currency)!]] } as Prisma.InputJsonValue,
    actorId: actor?.userId ?? p.reviewedById ?? null,
  });
  const receipt = await tx.receipt.create({ data: { number, paymentId: p.id, invoiceId: inv.id, amountMinor: p.amountMinor, balanceAfterMinor: balance > 0n ? balance : 0n, documentId: doc.documentId }, select: { id: true } });

  const amount = formatMoney(p.amountMinor, p.currency)!;
  for (const c of await billingContacts(tx, inv.clientId)) {
    const key = `payment-received:${p.id}:${c.id}`;
    if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "payment.received", title: `Payment received: ${amount}`, body: `${inv.number} · receipt ${number}`, href: `/portal/invoices/${inv.id}`, dedupeKey: key } });
    await queueEmail(tx, { template: "payment.received", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, invoice: inv.number!, amount, method: methodLabel[p.method] ?? p.method, receipt: number, balance: formatMoney(balance > 0n ? balance : 0n, p.currency)!, url: `${env.PORTAL_URL}/portal/invoices/${inv.id}` } });
  }
  await audit(actor, { action: "payment.confirmed", entityType: "Invoice", entityId: inv.id, clientId: inv.clientId, details: { paymentId: p.id, receipt: number, amountMinor: p.amountMinor.toString(), method: p.method, balanceMinor: balance.toString() } }, tx);

  // Explicit cases the owner must act on: money above the balance, or money on a closed invoice.
  if (balance < 0n || frozen) {
    await notifyAdminsOfPayment(tx, {
      invoiceId: inv.id, clientId: inv.clientId, companyName: inv.client.companyName, number: inv.number!, amountMinor: p.amountMinor, currency: p.currency, key: `alert:${p.id}`,
      what: frozen ? "Payment on a closed invoice" : "Overpayment received",
      note: frozen ? `This invoice is ${inv.status.toLowerCase()}. Refund the payment.` : `The client paid ${formatMoney(-balance, p.currency)} more than they owed. Refund the difference or keep it as credit by agreement.`,
    });
  }
  // A paid advance may be the last thing a project was waiting for.
  if (status === "PAID" && inv.projectId) await queueStartCheck(tx, inv.projectId, `paid:${inv.id}`);
  // Renewals, AMC years and quoted website updates waiting on this invoice.
  if (status === "PAID") await careOnInvoicePaid(tx, inv.id);
  return { receiptId: receipt.id, duplicate: false };
}

/** Lowers the amount paid after money went back to the client. The refund row is already PROCESSED. */
export async function applyProcessedRefund(tx: Tx, actor: Actor | null, refundId: string) {
  const r = await tx.refund.findUniqueOrThrow({ where: { id: refundId }, include: { payment: { select: { id: true, invoiceId: true, amountMinor: true, refundedMinor: true, currency: true } } } });
  const inv = await lockInvoice(tx, r.payment.invoiceId);
  await tx.payment.update({ where: { id: r.paymentId }, data: { refundedMinor: { increment: r.amountMinor } } });
  const paid = inv.paidMinor - r.amountMinor;
  const frozen = inv.status === "CANCELLED" || inv.status === "CREDITED";
  await tx.invoice.update({ where: { id: inv.id }, data: { paidMinor: paid < 0n ? 0n : paid, status: frozen ? inv.status : settledStatus({ totalMinor: inv.totalMinor, paidMinor: paid < 0n ? 0n : paid, creditedMinor: inv.creditedMinor }), version: { increment: 1 } } });
  const amount = formatMoney(r.amountMinor, r.payment.currency)!;
  for (const c of await billingContacts(tx, inv.clientId)) {
    const key = `payment-refunded:${r.id}:${c.id}`;
    if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "payment.refunded", title: `Refund of ${amount}`, body: inv.number!, href: `/portal/invoices/${inv.id}`, dedupeKey: key } });
    await queueEmail(tx, { template: "payment.refunded", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, invoice: inv.number!, amount, url: `${env.PORTAL_URL}/portal/invoices/${inv.id}` } });
  }
  await audit(actor, { action: "payment.refunded", entityType: "Invoice", entityId: inv.id, clientId: inv.clientId, details: { refundId: r.id, paymentId: r.paymentId, amountMinor: r.amountMinor.toString() } }, tx);
}
