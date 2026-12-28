import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { company } from "../company";
import { nextNumber } from "../numbering";
import { queueEmail } from "../email/send";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { formatMoney, parseMoney } from "../money";
import { getBusinessProfile, taxReady } from "../settings/service";
import { appendSystemDocumentVersion } from "../documents/service";
import { mulDivRound, parsePercent, parseQuantity, priceOffer, PricingError } from "../offers/pricing";
import type { Snapshot as OfferSnapshot } from "../offers/types";
import { razorpayStatus } from "../payments/razorpay";
import { billingContacts, lockInvoice, notifyAdminsOfPayment, type LockedInvoice } from "./ledger";
import { creditNoteMarkup, fmtDate, invoiceHeading, invoiceMarkup } from "./render";
import { balanceOf, financialYear, invoiceKindLabel, invoiceKinds, settledStatus, type InvoiceSnapshot } from "./types";

const MAX_ITEMS = 60;

/** Today's date in India as yyyy-mm-dd, and as the UTC midnight Date that @db.Date columns use. */
export function todayIST() {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return { ymd, date: new Date(`${ymd}T00:00:00Z`) };
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
function addMonth(d: Date) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 2, 0)).getUTCDate();
  return new Date(Date.UTC(y, m + 1, Math.min(day, last)));
}
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
const hashOf = (s: InvoiceSnapshot) => createHash("sha256").update(canonical(s)).digest("hex");
const money = (minor: bigint, c = "INR") => formatMoney(minor, c)!;
const longDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(d);

/* ─── Draft input ─────────────────────────────────────────────────────────── */

const itemSchema = z.object({
  name: z.string().trim().max(200),
  description: z.string().trim().max(1000).optional(),
  sacCode: z.string().trim().max(8).optional(),
  quantity: z.string().trim().max(12).optional(),
  unit: z.string().trim().max(20).optional(),
  discount: z.string().trim().max(8).optional(),
});
const on = z.enum(["on", "1", "true"]).optional().transform((v) => !!v);
const draftSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(200),
  kind: z.enum(invoiceKinds.map(([k]) => k) as [string, ...string[]]),
  projectId: z.string().max(40).optional().transform((v) => v || undefined),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a due date."),
  discount: z.string().trim().max(20).optional(),
  taxMode: z.enum(["NONE", "GST_INTRA", "GST_INTER"]).default("NONE"),
  taxRate: z.string().trim().max(6).optional(),
  notes: optionalText(4000),
  paymentTerms: optionalText(4000),
  internalNotes: optionalText(4000),
  allowManual: on, allowRazorpay: on, allowPartial: on, repeatMonthly: on,
  items: z.array(itemSchema).max(MAX_ITEMS, `At most ${MAX_ITEMS} lines.`).default([]),
  version: z.coerce.number().int().min(1),
});

type Line = { name: string; description: string | null; sacCode: string | null; quantityMilli: number; unitMinor: bigint; discountBps: number };

function readDraft(raw: unknown) {
  const v = parse(draftSchema, raw);
  const fields: Record<string, string> = {};
  const dueDate = new Date(`${v.dueDate}T00:00:00Z`);
  if (Number.isNaN(dueDate.getTime())) fields.dueDate = "Choose a valid date.";
  let discountMinor = 0n;
  try { discountMinor = parseMoney(v.discount) ?? 0n; } catch (e) { fields.discount = (e as Error).message; }
  const taxRateBps = v.taxMode === "NONE" ? 0 : (parsePercent(v.taxRate ?? "", 50) ?? -1);
  if (taxRateBps < 0 || (v.taxMode !== "NONE" && taxRateBps === 0)) fields.taxRate = "Enter the GST rate, like 18.";
  if (!v.allowManual && !v.allowRazorpay) fields.allowManual = "Allow at least one way to pay.";
  const items: Line[] = [];
  v.items.forEach((it, i) => {
    if (!it.name && !it.unit && !it.description) return;
    const n = i + 1;
    if (!it.name) { fields[`items.${i}.name`] = `Line ${n} needs a name.`; return; }
    const quantityMilli = parseQuantity(it.quantity || "1");
    if (quantityMilli === null) { fields[`items.${i}.quantity`] = `Line ${n}: enter a quantity like 1 or 1.5.`; return; }
    let unitMinor: bigint | null = null;
    try { unitMinor = parseMoney(it.unit); } catch (e) { fields[`items.${i}.unit`] = `Line ${n}: ${(e as Error).message}`; return; }
    if (unitMinor === null) { fields[`items.${i}.unit`] = `Line ${n} needs a price.`; return; }
    const discountBps = parsePercent(it.discount ?? "");
    if (discountBps === null) { fields[`items.${i}.discount`] = `Line ${n}: enter a discount like 10.`; return; }
    if (it.sacCode && !/^\d{4,8}$/.test(it.sacCode)) { fields[`items.${i}.sacCode`] = `Line ${n}: a SAC code is 4 to 8 digits.`; return; }
    items.push({ name: it.name, description: it.description || null, sacCode: it.sacCode || null, quantityMilli, unitMinor, discountBps });
  });
  if (Object.keys(fields).length) throw new AppError("INVALID", Object.values(fields)[0]!, fields);
  return { ...v, kind: v.kind as InvoiceSnapshot["kind"], dueDate, discountMinor, taxRateBps: Math.max(0, taxRateBps), items };
}

function price(d: { items: Line[]; discountMinor: bigint; taxMode: "NONE" | "GST_INTRA" | "GST_INTER"; taxRateBps: number }) {
  try {
    return priceOffer({ lines: d.items.map((l) => ({ ...l, billingType: "ONE_TIME" as const, optional: false })), discountMinor: d.discountMinor, taxMode: d.taxMode, taxRateBps: d.taxRateBps, schedule: [] });
  } catch (e) {
    if (e instanceof PricingError) throw new AppError("INVALID", e.message, e.field ? { [e.field]: e.message } : undefined);
    throw e;
  }
}

/* ─── Create, edit, delete drafts ─────────────────────────────────────────── */

const createSchema = z.object({
  clientId: z.string().min(1, "Choose a client.").max(40),
  kind: z.enum(invoiceKinds.map(([k]) => k) as [string, ...string[]]).default("CUSTOM"),
  projectId: z.string().max(40).optional().transform((v) => v || undefined),
  offerId: z.string().max(40).optional().transform((v) => v || undefined),
  /** Index of a payment schedule instalment of the accepted quotation, or "all" for every line. */
  instalment: z.string().max(4).optional().transform((v) => v || undefined),
});

export async function createInvoice(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(createSchema, raw);
  const profile = await getBusinessProfile();
  return db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: input.clientId }, select: { status: true, companyName: true, state: true, allowManualPayment: true, allowRazorpay: true } });
    if (!client) throw new AppError("INVALID", "Choose a client.", { clientId: "Choose a client." });
    if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    let projectId = input.projectId ?? null;
    if (projectId && !(await tx.project.findFirst({ where: { id: projectId, clientId: input.clientId }, select: { id: true } }))) throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });

    const ready = taxReady(profile);
    const sameState = !!client.state && !!profile.state && client.state.trim().toLowerCase() === profile.state.trim().toLowerCase();
    let taxMode: "NONE" | "GST_INTRA" | "GST_INTER" = ready ? (sameState ? "GST_INTRA" : "GST_INTER") : "NONE";
    let taxRateBps = ready ? profile.defaultTaxRateBps! : 0;
    let title = `${invoiceKindLabel[input.kind as InvoiceSnapshot["kind"]]} invoice for ${client.companyName}`;
    let lines: Line[] = [];
    let discountMinor = 0n;
    let offerId: string | null = null;

    if (input.offerId) {
      const o = await tx.offer.findFirst({ where: { id: input.offerId, clientId: input.clientId }, select: { id: true, reference: true, title: true, kind: true, status: true, projectId: true, acceptedVersion: { select: { snapshot: true } } } });
      if (!o || o.kind !== "QUOTATION" && o.kind !== "PROPOSAL") throw new AppError("INVALID", "Choose one of this client's quotations.", { offerId: "Choose one of this client's quotations." });
      if (o.status !== "ACCEPTED" || !o.acceptedVersion) throw new AppError("CONFLICT", "Only an accepted quotation or proposal can be invoiced.");
      const snap = o.acceptedVersion.snapshot as unknown as OfferSnapshot;
      offerId = o.id;
      projectId = projectId ?? o.projectId;
      if (snap.taxMode !== "NONE" && ready) { taxMode = snap.taxMode; taxRateBps = snap.taxRateBps; }
      const oneTime = snap.lines.filter((l) => !l.optional && l.billingType === "ONE_TIME");
      const idx = input.instalment && input.instalment !== "all" ? Number(input.instalment) : null;
      if (idx !== null) {
        const x = snap.schedule[idx];
        if (!x) throw new AppError("INVALID", "That instalment is not in the quotation's payment schedule.");
        // The instalment's share of the taxable value; tax is added on the invoice the usual way.
        const taxable = mulDivRound(BigInt(snap.oneTime.taxableMinor), BigInt(x.percentBps), 10_000n);
        lines = [{ name: `${x.label} (${x.percentBps / 100}%) for ${o.reference}`, description: o.title, sacCode: null, quantityMilli: 1000, unitMinor: taxable, discountBps: 0 }];
        title = `${x.label} invoice for ${o.title}`.slice(0, 200);
      } else {
        lines = oneTime.map((l) => ({ name: l.name, description: l.description, sacCode: null, quantityMilli: l.quantityMilli, unitMinor: BigInt(l.unitMinor), discountBps: l.discountBps }));
        discountMinor = BigInt(snap.oneTime.discountMinor);
        title = `Invoice for ${o.title}`.slice(0, 200);
      }
    }

    const inv = await tx.invoice.create({
      data: {
        kind: input.kind as InvoiceSnapshot["kind"], clientId: input.clientId, projectId, offerId, title, taxMode, taxRateBps, discountMinor,
        dueDate: addDays(todayIST().date, profile.invoiceDueDays), paymentTerms: profile.defaultPaymentTerms,
        allowManual: client.allowManualPayment, allowRazorpay: client.allowRazorpay, createdById: actor.userId,
        items: { create: lines.map((l, i) => ({ ...l, sortOrder: i })) },
      },
      select: { id: true },
    });
    await audit(actor, { action: "invoice.created", entityType: "Invoice", entityId: inv.id, clientId: input.clientId, details: { kind: input.kind, fromOffer: offerId, instalment: input.instalment ?? null } }, tx);
    return inv;
  });
}

export async function saveInvoiceDraft(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const d = readDraft(raw);
  const profile = await getBusinessProfile();
  if (d.taxMode !== "NONE" && !taxReady(profile)) throw new AppError("INVALID", "Record your GST registration in Settings before adding GST.", { taxMode: "Add your GSTIN and rate in Settings first." });
  price(d);
  await db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.version !== d.version) throw new AppError("CONFLICT", "Someone else changed this. Reload and try again.");
    if (inv.status !== "DRAFT") throw new AppError("CONFLICT", "This invoice is issued and cannot change. Issue a credit note or cancel it instead.");
    if (d.projectId && !(await tx.project.findFirst({ where: { id: d.projectId, clientId: inv.clientId }, select: { id: true } }))) throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });
    await tx.invoiceItem.deleteMany({ where: { invoiceId: id } });
    if (d.items.length) await tx.invoiceItem.createMany({ data: d.items.map((it, i) => ({ ...it, invoiceId: id, sortOrder: i })) });
    await tx.invoice.update({
      where: { id },
      data: {
        title: d.title, kind: d.kind, projectId: d.projectId ?? null, dueDate: d.dueDate, discountMinor: d.discountMinor, taxMode: d.taxMode, taxRateBps: d.taxRateBps,
        notes: d.notes ?? null, paymentTerms: d.paymentTerms ?? null, internalNotes: d.internalNotes ?? null,
        allowManual: d.allowManual, allowRazorpay: d.allowRazorpay, allowPartial: d.allowPartial, repeatMonthly: d.repeatMonthly, version: { increment: 1 },
      },
    });
    await audit(actor, { action: "invoice.draft.saved", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { items: d.items.length } }, tx);
  });
}

export async function deleteDraftInvoice(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.status !== "DRAFT") throw new AppError("CONFLICT", "Only a draft can be deleted. Cancel an issued invoice instead.");
    await tx.invoice.delete({ where: { id } });
    await audit(actor, { action: "invoice.draft.deleted", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { title: inv.title } }, tx);
  });
}

function draftLines(inv: LockedInvoice) {
  return inv.items.map((i) => ({ name: i.name, description: i.description, sacCode: i.sacCode, quantityMilli: i.quantityMilli, unitMinor: i.unitMinor, discountBps: i.discountBps }));
}

function buildSnapshot(inv: LockedInvoice, number: string, issueYmd: string, p: ReturnType<typeof price>, profile: Awaited<ReturnType<typeof getBusinessProfile>>, razorpayOn: boolean): InvoiceSnapshot {
  const c = inv.client;
  const address = [c.addressLine1, c.addressLine2, c.city, c.state, c.postalCode].filter(Boolean).join(", ") || null;
  const g = p.oneTime;
  return {
    number, kind: inv.kind, title: inv.title, issueDate: issueYmd, dueDate: ymd(inv.dueDate), currency: inv.currency,
    client: { companyName: c.companyName, reference: c.reference, contactName: c.contacts[0]?.name ?? null, gstin: c.gstin, state: c.state, address, email: c.email },
    project: inv.project ? { name: inv.project.name, reference: inv.project.reference } : null,
    quotation: inv.offer ? { reference: inv.offer.reference, title: inv.offer.title } : null,
    company: { name: company.name, legalName: profile.legalName, gstin: inv.taxMode !== "NONE" ? profile.gstin : null, state: profile.state, email: company.email, phone: company.phone, website: company.website },
    lines: p.lines.map((l, i) => ({ name: l.name, description: l.description ?? null, sacCode: inv.items[i]?.sacCode ?? null, quantityMilli: l.quantityMilli, unitMinor: String(l.unitMinor), discountBps: l.discountBps, amountMinor: String(l.amountMinor), discountMinor: String(l.discountMinor), totalMinor: String(l.totalMinor) })),
    totals: { subtotalMinor: String(g.subtotalMinor), discountMinor: String(g.discountMinor), taxableMinor: String(g.taxableMinor), tax: g.tax.map((x) => ({ label: x.label, rateBps: x.rateBps, amountMinor: String(x.amountMinor) })), taxMinor: String(g.taxMinor), totalMinor: String(g.totalMinor) },
    taxMode: inv.taxMode, taxRateBps: inv.taxRateBps, notes: inv.notes, paymentTerms: inv.paymentTerms,
    payment: {
      manual: inv.allowManual, razorpay: inv.allowRazorpay && razorpayOn, instructions: profile.paymentInstructions, upiId: profile.upiId,
      bank: profile.bankAccountNumber || profile.bankName ? { accountName: profile.bankAccountName, bankName: profile.bankName, accountNumber: profile.bankAccountNumber, ifsc: profile.bankIfsc } : null,
    },
  };
}

/** Razorpay can be offered only when keys are configured (test, or live after approval) and the owner turned it on. */
export async function razorpayAvailable() {
  const profile = await getBusinessProfile();
  return profile.razorpayEnabled && razorpayStatus().ok;
}

export async function previewInvoice(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const profile = await getBusinessProfile();
  const rzp = await razorpayAvailable();
  return db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    try {
      const p = price({ items: draftLines(inv), discountMinor: inv.discountMinor, taxMode: inv.taxMode, taxRateBps: inv.taxRateBps });
      return { ok: true as const, markup: invoiceMarkup(buildSnapshot(inv, "Draft", todayIST().ymd, p, profile, rzp)), totalMinor: p.oneTime.totalMinor };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Cannot price this draft." };
    }
  });
}

/* ─── Issue ───────────────────────────────────────────────────────────────── */

/**
 * Issues a draft: allocates the next number of this financial year (gap free: the counter row lock
 * serialises callers, and a rolled back issue gives its number back), freezes content and totals,
 * makes the PDF and tells the client.
 */
export async function issueInvoice(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const profile = await getBusinessProfile();
  const rzp = await razorpayAvailable();
  return db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.status !== "DRAFT") throw new AppError("CONFLICT", "This invoice is already issued.");
    if (inv.client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    if (!inv.items.length) throw new AppError("INVALID", "Add at least one line before issuing.");
    if (inv.items.some((i) => i.unitMinor === 0n)) throw new AppError("INVALID", "A line has no price. Enter a price or remove it.");
    if (inv.taxMode !== "NONE" && !taxReady(profile)) throw new AppError("CONFLICT", "GST is selected but your GST registration is not recorded in Settings.");
    if (inv.dueDate.getTime() < todayIST().date.getTime()) throw new AppError("INVALID", "The due date has passed. Choose today or later.", { dueDate: "Choose today or later." });
    if (!inv.allowManual && !(inv.allowRazorpay && rzp)) throw new AppError("CONFLICT", "Razorpay is not available, so allow manual payment before issuing.");
    const p = price({ items: draftLines(inv), discountMinor: inv.discountMinor, taxMode: inv.taxMode, taxRateBps: inv.taxRateBps });
    if (p.oneTime.totalMinor <= 0n) throw new AppError("INVALID", "The invoice total must be more than zero.");

    const today = todayIST();
    const fy = financialYear(today.ymd);
    const number = `WB/${fy}/${String(await nextNumber(tx, `invoice:${fy}`)).padStart(4, "0")}`;
    const snapshot = buildSnapshot(inv, number, today.ymd, p, profile, rzp);
    const hash = hashOf(snapshot);
    const doc = await appendSystemDocumentVersion(tx, {
      documentId: null, type: "INVOICE", title: inv.title, clientId: inv.clientId, projectId: inv.projectId, body: invoiceMarkup(snapshot),
      data: { ref: number, typeLabel: invoiceHeading(snapshot), issuedOn: `${today.ymd}T00:00:00Z`, contentHash: hash, meta: [["Invoice", number], ["Client", inv.client.companyName], ["Date", fmtDate(today.ymd)], ["Due", fmtDate(snapshot.dueDate)], ["Total", money(p.oneTime.totalMinor, inv.currency)]] } as Prisma.InputJsonValue,
      actorId: actor.userId,
    });
    await tx.invoice.update({
      where: { id },
      data: {
        status: "ISSUED", number, issueDate: today.date, snapshot: snapshot as unknown as Prisma.InputJsonValue, contentHash: hash,
        subtotalMinor: p.oneTime.subtotalMinor, discountMinor: p.oneTime.discountMinor, taxMinor: p.oneTime.taxMinor, totalMinor: p.oneTime.totalMinor,
        allowRazorpay: snapshot.payment.razorpay, documentId: doc.documentId, nextRepeatOn: inv.repeatMonthly ? addMonth(today.date) : null, version: { increment: 1 },
      },
    });
    for (const c of await billingContacts(tx, inv.clientId)) {
      const key = `invoice-issued:${id}:${c.id}`;
      if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "invoice.issued", title: `Invoice ${number}`, body: `${money(p.oneTime.totalMinor, inv.currency)} due ${longDate(inv.dueDate)}`, href: `/portal/invoices/${id}`, dedupeKey: key } });
      await queueEmail(tx, { template: "invoice.issued", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, number, title: inv.title, total: money(p.oneTime.totalMinor, inv.currency), due: longDate(inv.dueDate), url: `${env.PORTAL_URL}/portal/invoices/${id}` } });
    }
    await audit(actor, { action: "invoice.issued", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { number, totalMinor: p.oneTime.totalMinor.toString(), contentHash: hash } }, tx);
    return { number };
  });
}

/* ─── Corrections: cancel, credit note ────────────────────────────────────── */

export async function cancelInvoice(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { reason } = parse(z.object({ reason: z.string().trim().min(5, "Give the client a short reason.").max(500) }), raw);
  await db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.status === "DRAFT") throw new AppError("CONFLICT", "Delete a draft instead of cancelling it.");
    if (inv.status === "CANCELLED") return;
    if (inv.paidMinor > 0n || inv.creditedMinor > 0n) throw new AppError("CONFLICT", "Money has been paid or credited on this invoice. Issue a credit note for the rest instead of cancelling.");
    if (await tx.payment.count({ where: { invoiceId: id, status: "SUBMITTED" } })) throw new AppError("CONFLICT", "A payment is waiting for your review. Confirm or reject it first.");
    await tx.razorpayOrder.updateMany({ where: { invoiceId: id, status: "CREATED" }, data: { status: "EXPIRED" } });
    await tx.invoice.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason, nextRepeatOn: null, repeatMonthly: false, version: { increment: 1 } } });
    for (const c of await billingContacts(tx, inv.clientId)) {
      const key = `invoice-cancelled:${id}:${c.id}`;
      if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "invoice.cancelled", title: `Invoice ${inv.number} cancelled`, body: reason.slice(0, 140), href: `/portal/invoices/${id}`, dedupeKey: key } });
      await queueEmail(tx, { template: "invoice.cancelled", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, number: inv.number!, title: inv.title, reason } });
    }
    await audit(actor, { action: "invoice.cancelled", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { number: inv.number, reason } }, tx);
  });
}

/** Lowers the balance of an issued invoice. The tax share follows the invoice's own proportions. */
export async function issueCreditNote(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ amount: z.string().trim().min(1, "Enter the amount to credit.").max(20), reason: z.string().trim().min(5, "Explain the credit.").max(2000) }), raw);
  let parsed: bigint | null;
  try { parsed = parseMoney(v.amount); } catch (e) { throw new AppError("INVALID", (e as Error).message, { amount: (e as Error).message }); }
  const amount = parsed ?? 0n;
  if (amount <= 0n) throw new AppError("INVALID", "Enter an amount above zero.", { amount: "Enter an amount above zero." });
  const profile = await getBusinessProfile();
  return db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") throw new AppError("CONFLICT", "Credit notes can only lower an open balance.");
    const balance = balanceOf(inv);
    if (amount > balance) throw new AppError("INVALID", `At most ${money(balance, inv.currency)} is still owed. To return money already paid, refund the payment.`, { amount: `At most ${money(balance, inv.currency)}.` });
    const snap = inv.snapshot as unknown as InvoiceSnapshot;
    const taxable = inv.taxMinor > 0n ? mulDivRound(amount, BigInt(snap.totals.taxableMinor), inv.totalMinor) : amount;
    const tax = amount - taxable;
    const parts = snap.totals.tax.length === 2 ? [{ label: snap.totals.tax[0]!.label, rateBps: snap.totals.tax[0]!.rateBps, amountMinor: tax - tax / 2n }, { label: snap.totals.tax[1]!.label, rateBps: snap.totals.tax[1]!.rateBps, amountMinor: tax / 2n }] : snap.totals.tax.map((t) => ({ label: t.label, rateBps: t.rateBps, amountMinor: tax }));
    const today = todayIST();
    const fy = financialYear(today.ymd);
    const number = `CN/${fy}/${String(await nextNumber(tx, `credit-note:${fy}`)).padStart(4, "0")}`;
    const credited = inv.creditedMinor + amount;
    const after = balanceOf({ totalMinor: inv.totalMinor, paidMinor: inv.paidMinor, creditedMinor: credited });
    const doc = await appendSystemDocumentVersion(tx, {
      documentId: null, type: "CREDIT_NOTE", title: `Credit note ${number}`, clientId: inv.clientId, projectId: inv.projectId,
      body: creditNoteMarkup({ number, date: today.ymd, currency: inv.currency, companyName: inv.client.companyName, clientReference: inv.client.reference, clientGstin: inv.client.gstin, invoiceNumber: inv.number!, invoiceDate: snap.issueDate, taxableMinor: taxable, tax: tax > 0n ? parts : [], amountMinor: amount, reason: v.reason, balanceAfterMinor: after, legalName: profile.legalName, gstin: inv.taxMode !== "NONE" ? profile.gstin : null }),
      data: { ref: number, issuedOn: `${today.ymd}T00:00:00Z`, meta: [["Credit note", number], ["Client", inv.client.companyName], ["Invoice", inv.number!], ["Amount", money(amount, inv.currency)]] } as Prisma.InputJsonValue,
      actorId: actor.userId,
    });
    await tx.creditNote.create({ data: { number, invoiceId: id, amountMinor: amount, taxableMinor: taxable, taxMinor: tax, reason: v.reason, documentId: doc.documentId, createdById: actor.userId } });
    await tx.invoice.update({ where: { id }, data: { creditedMinor: credited, status: settledStatus({ totalMinor: inv.totalMinor, paidMinor: inv.paidMinor, creditedMinor: credited }), version: { increment: 1 } } });
    await tx.razorpayOrder.updateMany({ where: { invoiceId: id, status: "CREATED" }, data: { status: "EXPIRED" } });
    for (const c of await billingContacts(tx, inv.clientId)) {
      const key = `credit:${number}:${c.id}`;
      if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "credit.issued", title: `Credit note ${number}`, body: `${money(amount, inv.currency)} off ${inv.number}`, href: `/portal/invoices/${id}`, dedupeKey: key } });
      await queueEmail(tx, { template: "credit.issued", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, number, invoice: inv.number!, amount: money(amount, inv.currency), balance: money(after, inv.currency), url: `${env.PORTAL_URL}/portal/invoices/${id}` } });
    }
    await audit(actor, { action: "invoice.credited", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { creditNote: number, amountMinor: amount.toString(), reason: v.reason } }, tx);
    return { number };
  });
}

export async function updateInvoiceHousekeeping(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ internalNotes: optionalText(4000), allowManual: on, allowRazorpay: on, repeatMonthly: on }), raw);
  const rzp = await razorpayAvailable();
  await db.$transaction(async (tx) => {
    const inv = await lockInvoice(tx, id);
    if (inv.status === "DRAFT") throw new AppError("CONFLICT", "Save the draft instead.");
    if (!v.allowManual && !(v.allowRazorpay && rzp)) throw new AppError("INVALID", "Allow at least one way to pay.", { allowManual: "Allow at least one way to pay." });
    const repeating = v.repeatMonthly && inv.status !== "CANCELLED";
    await tx.invoice.update({ where: { id }, data: { internalNotes: v.internalNotes ?? null, allowManual: v.allowManual, allowRazorpay: v.allowRazorpay, repeatMonthly: repeating, nextRepeatOn: repeating ? (inv.nextRepeatOn ?? addMonth(inv.issueDate!)) : null, version: { increment: 1 } } });
    await audit(actor, { action: "invoice.settings.updated", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { allowManual: v.allowManual, allowRazorpay: v.allowRazorpay, repeatMonthly: repeating } }, tx);
  });
}

/* ─── Scheduled: reminders and monthly repeats ────────────────────────────── */

/** Reminds three days before the due date and every seven days once overdue. Run by the job tick. */
export async function remindInvoices() {
  const today = todayIST().date;
  const due = await db.invoice.findMany({
    where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, dueDate: { lte: addDays(today, 3) }, OR: [{ remindedAt: null }, { remindedAt: { lt: addDays(new Date(), -7) } }] },
    select: { id: true }, take: 50,
  });
  let sent = 0;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const inv = await lockInvoice(tx, id);
      if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") return;
      if (inv.remindedAt && inv.remindedAt.getTime() > Date.now() - 7 * 86_400_000) return;
      const balance = balanceOf(inv);
      if (balance <= 0n) return;
      const overdue = inv.dueDate.getTime() < today.getTime();
      if (!overdue && inv.remindedAt) return; // one reminder before the due date
      const stamp = ymd(today);
      for (const c of await billingContacts(tx, inv.clientId)) {
        const key = `invoice-reminder:${id}:${stamp}:${c.id}`;
        if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "invoice.reminder", title: overdue ? `Overdue: ${inv.number}` : `Due soon: ${inv.number}`, body: `${money(balance, inv.currency)} outstanding`, href: `/portal/invoices/${id}`, dedupeKey: key } });
        await queueEmail(tx, { template: "invoice.reminder", to: c.email, clientId: inv.clientId, dedupeKey: key, data: { name: c.name, number: inv.number!, title: inv.title, balance: money(balance, inv.currency), due: longDate(inv.dueDate), overdue, url: `${env.PORTAL_URL}/portal/invoices/${id}` } });
      }
      await tx.invoice.update({ where: { id }, data: { remindedAt: new Date() } });
      await audit(null, { action: overdue ? "invoice.reminder.overdue" : "invoice.reminder", entityType: "Invoice", entityId: id, clientId: inv.clientId, details: { balanceMinor: balance.toString() } }, tx);
      sent++;
    });
  }
  return sent;
}

/** Makes next month's draft of each repeating invoice, for the owner to check and issue. */
export async function repeatInvoices() {
  const today = todayIST().date;
  const due = await db.invoice.findMany({ where: { repeatMonthly: true, nextRepeatOn: { lte: today }, status: { notIn: ["DRAFT", "CANCELLED"] } }, select: { id: true }, take: 20 });
  let made = 0;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const src = await lockInvoice(tx, id);
      if (!src.repeatMonthly || !src.nextRepeatOn || src.nextRepeatOn.getTime() > today.getTime()) return;
      const profile = await getBusinessProfile();
      const copy = await tx.invoice.create({
        data: {
          kind: "RECURRING", clientId: src.clientId, projectId: src.projectId, offerId: src.offerId, title: src.title, currency: src.currency, dueDate: addDays(today, profile.invoiceDueDays),
          discountMinor: src.discountMinor,
          taxMode: src.taxMode, taxRateBps: src.taxRateBps, notes: src.notes, paymentTerms: src.paymentTerms, allowManual: src.allowManual, allowRazorpay: src.client.allowRazorpay, allowPartial: src.allowPartial,
          repeatMonthly: true, repeatedFromId: src.id, createdById: src.createdById,
          items: { create: src.items.map(({ name, description, sacCode, quantityMilli, unitMinor, discountBps, sortOrder }) => ({ name, description, sacCode, quantityMilli, unitMinor, discountBps, sortOrder })) },
        },
        select: { id: true },
      });
      // The new draft carries the repeat forward once it is issued; the source stops repeating.
      await tx.invoice.update({ where: { id }, data: { repeatMonthly: false, nextRepeatOn: null } });
      const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
      for (const a of admins) await tx.notification.create({ data: { userId: a.id, kind: "invoice.repeat", title: `Monthly invoice ready to check`, body: `${src.client.companyName}: ${src.title}`, href: `/admin/invoices/${copy.id}`, dedupeKey: `repeat:${id}:${ymd(today)}:${a.id}` } });
      await audit(null, { action: "invoice.repeated", entityType: "Invoice", entityId: copy.id, clientId: src.clientId, details: { from: src.number } }, tx);
      made++;
    });
  }
  return made;
}

/* ─── Lists and details (admin) ───────────────────────────────────────────── */

const views = ["DRAFT", "UNPAID", "OVERDUE", "PARTIAL", "PAID", "CANCELLED", "REVIEW"] as const;
const listSchema = z.object({ view: z.enum(views).optional(), q: z.string().trim().max(100).optional(), clientId: z.string().max(40).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) });

export async function listInvoices(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { view, q, clientId, page } = parse(listSchema, raw);
  const today = todayIST().date;
  const open = { status: { in: ["ISSUED", "PARTIALLY_PAID"] as ("ISSUED" | "PARTIALLY_PAID")[] } };
  const byView: Record<string, Prisma.InvoiceWhereInput> = {
    DRAFT: { status: "DRAFT" },
    UNPAID: { status: "ISSUED", dueDate: { gte: today } },
    OVERDUE: { ...open, dueDate: { lt: today } },
    PARTIAL: { status: "PARTIALLY_PAID", dueDate: { gte: today } },
    PAID: { status: "PAID" },
    CANCELLED: { status: { in: ["CANCELLED", "CREDITED"] } },
    REVIEW: { payments: { some: { status: "SUBMITTED" } } },
  };
  const where: Prisma.InvoiceWhereInput = {
    ...(view ? byView[view] : {}),
    ...(clientId ? { clientId } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { number: { contains: q, mode: "insensitive" } }, { client: { companyName: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, rows, outstanding, review] = await Promise.all([
    db.invoice.count({ where }),
    db.invoice.findMany({ where, orderBy: [{ updatedAt: "desc" }], skip: (page - 1) * 20, take: 20, select: { id: true, number: true, title: true, kind: true, status: true, dueDate: true, totalMinor: true, paidMinor: true, creditedMinor: true, currency: true, issueDate: true, client: { select: { companyName: true } }, _count: { select: { payments: { where: { status: "SUBMITTED" } } } } } }),
    db.invoice.aggregate({ where: open, _sum: { totalMinor: true, paidMinor: true, creditedMinor: true } }),
    db.payment.count({ where: { status: "SUBMITTED" } }),
  ]);
  const s = outstanding._sum;
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 20)), outstandingMinor: (s.totalMinor ?? 0n) - (s.paidMinor ?? 0n) - (s.creditedMinor ?? 0n), awaitingReview: review, today };
}

export async function getInvoiceForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const inv = await db.invoice.findUnique({
    where: { id },
    include: {
      items: { orderBy: { sortOrder: "asc" } },
      client: { select: { id: true, companyName: true, reference: true, state: true, allowManualPayment: true, allowRazorpay: true } },
      project: { select: { id: true, name: true, reference: true } },
      offer: { select: { id: true, reference: true, title: true } },
      document: { select: { id: true, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true } } } },
      payments: { orderBy: { createdAt: "desc" }, include: { receipt: { select: { id: true, number: true, document: { select: { versions: { take: 1, select: { id: true, pdfStatus: true } } } } } }, refunds: { orderBy: { createdAt: "desc" } } } },
      creditNotes: { orderBy: { createdAt: "desc" }, include: { document: { select: { versions: { take: 1, select: { id: true, pdfStatus: true } } } } } },
      orders: { orderBy: { createdAt: "desc" }, take: 10 },
      repeatedFrom: { select: { id: true, number: true } },
      repeats: { select: { id: true, number: true, status: true } },
    },
  });
  if (!inv) throw notFound("Invoice");
  const timeline = await db.auditLog.findMany({ where: { entityType: "Invoice", entityId: id }, orderBy: { at: "desc" }, take: 40, select: { id: true, at: true, action: true, details: true } });
  return { invoice: inv, timeline, today: todayIST().date };
}

export async function invoiceFormOptions(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const [projects, offers, profile] = await Promise.all([
    db.project.findMany({ where: { clientId, status: { notIn: ["CANCELLED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, reference: true } }),
    db.offer.findMany({ where: { clientId, status: "ACCEPTED" }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, title: true, acceptedVersion: { select: { snapshot: true } } } }),
    getBusinessProfile(),
  ]);
  return {
    projects,
    offers: offers.map((o) => {
      const s = o.acceptedVersion?.snapshot as unknown as OfferSnapshot | undefined;
      return { id: o.id, reference: o.reference, title: o.title, totalMinor: s?.oneTime.totalMinor ?? "0", schedule: (s?.schedule ?? []).map((x, i) => ({ index: i, label: x.label, percentBps: x.percentBps, amountMinor: x.amountMinor })) };
    }),
    taxReady: taxReady(profile),
    razorpay: await razorpayAvailable(),
  };
}

/* ─── Client portal ───────────────────────────────────────────────────────── */

const VISIBLE: Prisma.InvoiceWhereInput = { status: { not: "DRAFT" } };

export async function listOwnInvoices(actor: ClientActor) {
  const rows = await db.invoice.findMany({
    where: { clientId: actor.clientId, ...VISIBLE },
    orderBy: [{ issueDate: "desc" }, { createdAt: "desc" }],
    select: { id: true, number: true, title: true, status: true, issueDate: true, dueDate: true, totalMinor: true, paidMinor: true, creditedMinor: true, currency: true },
  });
  const open = rows.filter((r) => r.status === "ISSUED" || r.status === "PARTIALLY_PAID");
  return { rows, outstandingMinor: open.reduce((s, r) => s + balanceOf(r), 0n), today: todayIST().date };
}

/** Only issued content: drafts, internal notes and other clients' invoices are never selected. */
export async function getOwnInvoice(actor: ClientActor, id: string) {
  const inv = await db.invoice.findFirst({
    where: { id, clientId: actor.clientId, ...VISIBLE },
    select: {
      id: true, number: true, title: true, status: true, issueDate: true, dueDate: true, currency: true, totalMinor: true, paidMinor: true, creditedMinor: true,
      allowManual: true, allowRazorpay: true, allowPartial: true, snapshot: true, cancelReason: true,
      client: { select: { allowManualPayment: true, allowRazorpay: true } },
      document: { select: { versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true, fileId: true } } } },
      payments: {
        orderBy: { createdAt: "desc" },
        select: { id: true, method: true, status: true, amountMinor: true, refundedMinor: true, reference: true, paidOn: true, rejectReason: true, createdAt: true, receipt: { select: { number: true, document: { select: { versions: { take: 1, select: { id: true, pdfStatus: true, fileId: true } } } } } } },
      },
      creditNotes: { orderBy: { createdAt: "desc" }, select: { number: true, amountMinor: true, reason: true, createdAt: true, document: { select: { versions: { take: 1, select: { id: true, pdfStatus: true, fileId: true } } } } } },
    },
  });
  if (!inv) throw notFound("Invoice");
  const snapshot = inv.snapshot as unknown as InvoiceSnapshot;
  const open = inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID";
  const rzp = await razorpayAvailable();
  const profile = await getBusinessProfile();
  return {
    ...inv, snapshot, markup: invoiceMarkup(snapshot), balanceMinor: balanceOf(inv), today: todayIST().date,
    canPayOnline: open && inv.allowRazorpay && inv.client.allowRazorpay && rzp && balanceOf(inv) >= 100n,
    canPayManually: open && inv.allowManual && inv.client.allowManualPayment && balanceOf(inv) > 0n,
    manual: { instructions: profile.paymentInstructions, upiId: profile.upiId, hasQr: !!profile.upiQrFileId, bank: profile.bankAccountNumber || profile.bankName ? { accountName: profile.bankAccountName, bankName: profile.bankName, accountNumber: profile.bankAccountNumber, ifsc: profile.bankIfsc } : null },
  };
}

export { notifyAdminsOfPayment };

/** Accepted quotations and proposals that can be invoiced, with their payment schedules. */
export async function invoiceableOffers(actor: Actor | null) {
  assertAdmin(actor);
  const offers = await db.offer.findMany({ where: { status: "ACCEPTED" }, orderBy: { updatedAt: "desc" }, take: 200, select: { id: true, clientId: true, reference: true, title: true, acceptedVersion: { select: { snapshot: true } }, _count: { select: { invoices: true } } } });
  return offers.map((o) => {
    const s = o.acceptedVersion?.snapshot as unknown as OfferSnapshot | undefined;
    return { id: o.id, clientId: o.clientId, reference: o.reference, title: o.title, invoices: o._count.invoices, totalMinor: s?.oneTime.totalMinor ?? "0", schedule: (s?.schedule ?? []).map((x, i) => ({ index: i, label: x.label, percentBps: x.percentBps, amountMinor: x.amountMinor })) };
  });
}

/**
 * A one line draft invoice inside the caller's transaction, for accepted change requests and retainer
 * periods. Tax follows the GST setup (or the rate the client agreed to); nothing is issued here.
 */
export async function draftInvoiceWithLine(tx: Tx, actorId: string | null, d: { clientId: string; projectId: string | null; kind: "CUSTOM" | "RECURRING"; title: string; line: { name: string; description: string | null; unitMinor: bigint }; taxMode?: "NONE" | "GST_INTRA" | "GST_INTER"; taxRateBps?: number; notes?: string | null }) {
  const profile = await getBusinessProfile();
  const client = await tx.client.findUniqueOrThrow({ where: { id: d.clientId }, select: { state: true, allowManualPayment: true, allowRazorpay: true } });
  const ready = taxReady(profile);
  const sameState = !!client.state && !!profile.state && client.state.trim().toLowerCase() === profile.state.trim().toLowerCase();
  const taxMode = !ready ? "NONE" : d.taxMode ?? (sameState ? "GST_INTRA" : "GST_INTER");
  const taxRateBps = taxMode === "NONE" ? 0 : d.taxRateBps ?? profile.defaultTaxRateBps!;
  return tx.invoice.create({
    data: {
      kind: d.kind, clientId: d.clientId, projectId: d.projectId, title: d.title.slice(0, 200), taxMode, taxRateBps, discountMinor: 0n, notes: d.notes ?? null,
      dueDate: addDays(todayIST().date, profile.invoiceDueDays), paymentTerms: profile.defaultPaymentTerms,
      allowManual: client.allowManualPayment, allowRazorpay: client.allowRazorpay, createdById: actorId,
      items: { create: [{ name: d.line.name.slice(0, 200), description: d.line.description, sacCode: null, quantityMilli: 1000, unitMinor: d.line.unitMinor, discountBps: 0, sortOrder: 0 }] },
    },
    select: { id: true },
  });
}

/** The GST that would apply to a client today, for showing prices before an invoice exists. */
export async function taxFor(clientId: string) {
  const profile = await getBusinessProfile();
  const client = await db.client.findUniqueOrThrow({ where: { id: clientId }, select: { state: true } });
  if (!taxReady(profile)) return { taxMode: "NONE" as const, taxRateBps: 0 };
  const same = !!client.state && !!profile.state && client.state.trim().toLowerCase() === profile.state.trim().toLowerCase();
  return { taxMode: same ? ("GST_INTRA" as const) : ("GST_INTER" as const), taxRateBps: profile.defaultTaxRateBps! };
}
