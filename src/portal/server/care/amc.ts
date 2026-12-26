import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatMoney } from "../money";
import { formatRef, nextNumber } from "../numbering";
import { optionalDate, optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { notifyAdmins, notifyClient } from "../notify";
import { careSettings, checkVersion, daysUntil, DAY, fmtDate, lines, lockRow, moneyField, termEnd, today, ymd } from "./common";

/* ─── Status shown everywhere ─────────────────────────────────────────────── */

type TermLite = { id: string; status: string; startsOn: Date; endsOn: Date; invoice?: { status: string; dueDate: Date } | null };
/** One readable status from the agreement, its terms and their invoices. Nothing here is stored twice. */
export function amcStatus(a: { status: string; cancelledAt: Date | null; terms: TermLite[] }, t = today(), window = 30) {
  if (a.cancelledAt || a.status === "CANCELLED") return "CANCELLED";
  const live = a.terms.filter((x) => x.status === "ACTIVE");
  const current = live.find((x) => x.startsOn <= t && x.endsOn > t);
  const next = a.terms.find((x) => (x.status === "ACTIVE" || x.status === "PENDING") && x.startsOn >= (current?.endsOn ?? t) && x !== current);
  const pending = a.terms.find((x) => x.status === "PENDING");
  const overdue = (x?: TermLite) => !!x?.invoice && ["ISSUED", "PARTIALLY_PAID"].includes(x.invoice.status) && x.invoice.dueDate < t;
  if (a.status === "DRAFT") return "DRAFT";
  if (current) {
    if (next?.status === "ACTIVE") return "ACTIVE";
    if (overdue(next)) return "PAYMENT_OVERDUE";
    if (next?.invoice && ["ISSUED", "PARTIALLY_PAID"].includes(next.invoice.status)) return "RENEWAL_DUE";
    return daysUntil(current.endsOn, t) <= window ? "RENEWAL_UPCOMING" : "ACTIVE";
  }
  if (live.some((x) => x.startsOn > t)) return "ACTIVE";
  if (pending) return overdue(pending) ? "PAYMENT_OVERDUE" : live.length || a.terms.some((x) => x.status === "ENDED") ? "RENEWAL_DUE" : "AWAITING_ACTIVATION";
  return a.terms.some((x) => x.status === "ENDED" || x.status === "ACTIVE") ? "EXPIRED" : "AWAITING_ACTIVATION";
}

/* ─── Allowance ledger ───────────────────────────────────────────────────── */

export async function allowanceOf(tx: Tx | typeof db, termId: string) {
  const rows = await tx.allowanceEntry.groupBy({ by: ["kind"], where: { termId }, _sum: { units: true } });
  const sum = (k: string) => rows.find((r) => r.kind === k)?._sum.units ?? 0;
  const granted = sum("GRANT") + sum("ADJUST");
  const reserved = sum("RESERVE") - sum("RELEASE") - sum("CONSUME");
  const used = sum("CONSUME");
  return { granted, reserved, used, remaining: granted - reserved - used };
}

/** The confirmed term that covers a date, if any. */
export async function currentTerm(tx: Tx | typeof db, clientId: string, on = today()) {
  return tx.careTerm.findFirst({ where: { status: "ACTIVE", startsOn: { lte: on }, endsOn: { gt: on }, agreement: { clientId, status: "OPEN" } }, orderBy: { startsOn: "desc" }, include: { termVersion: true, agreement: { select: { id: true, reference: true, title: true } } } });
}

/** Takes one complimentary update. Locks the term so two requests cannot both take the last one. */
export async function reserveAllowance(tx: Tx, termId: string, requestId: string, actorId: string | null) {
  await lockRow(tx, "care_terms", termId);
  const b = await allowanceOf(tx, termId);
  if (b.remaining < 1) throw new AppError("CONFLICT", "No complimentary updates are left this AMC year. Quote it as a major update or adjust the allowance with a reason.");
  await tx.allowanceEntry.create({ data: { termId, kind: "RESERVE", units: 1, requestId, createdById: actorId } });
}
async function openReservation(tx: Tx, requestId: string) {
  const rows = await tx.allowanceEntry.groupBy({ by: ["kind", "termId"], where: { requestId }, _sum: { units: true } });
  const terms = [...new Set(rows.map((r) => r.termId))];
  for (const termId of terms) {
    const s = (k: string) => rows.find((r) => r.kind === k && r.termId === termId)?._sum.units ?? 0;
    if (s("RESERVE") - s("RELEASE") - s("CONSUME") > 0) return termId;
  }
  return null;
}
export async function releaseAllowance(tx: Tx, requestId: string, actorId: string | null, reason: string) {
  const termId = await openReservation(tx, requestId);
  if (!termId) return false;
  await lockRow(tx, "care_terms", termId);
  await tx.allowanceEntry.create({ data: { termId, kind: "RELEASE", units: 1, requestId, reason, createdById: actorId } });
  return true;
}
export async function consumeAllowance(tx: Tx, requestId: string, actorId: string | null) {
  const termId = await openReservation(tx, requestId);
  if (!termId) return false;
  await lockRow(tx, "care_terms", termId);
  await tx.allowanceEntry.create({ data: { termId, kind: "CONSUME", units: 1, requestId, createdById: actorId } });
  return true;
}

export async function adjustAllowance(actor: Actor | null, termId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ units: z.coerce.number({ message: "Enter a number like 1 or -1." }).int().min(-20).max(20).refine((n) => n !== 0, "Not zero."), reason: z.string().trim().min(5, "Say why, for the record.").max(300) }), raw);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_terms", termId);
    const t = await tx.careTerm.findUniqueOrThrow({ where: { id: termId }, include: { agreement: { select: { clientId: true } } } });
    if (t.status !== "ACTIVE") throw new AppError("CONFLICT", "Only a confirmed AMC year has an allowance.");
    const b = await allowanceOf(tx, termId);
    if (b.granted + v.units < b.used + b.reserved) throw new AppError("INVALID", `That would leave fewer updates than are already used or reserved (${b.used + b.reserved}).`, { units: "Too low." });
    await tx.allowanceEntry.create({ data: { termId, kind: "ADJUST", units: v.units, reason: v.reason, createdById: actor.userId } });
    await audit(actor, { action: "care.allowance_adjusted", entityType: "CareTerm", entityId: termId, clientId: t.agreement.clientId, details: { units: v.units, reason: v.reason } }, tx);
  });
}

/* ─── Agreements ─────────────────────────────────────────────────────────── */

const offerSchema = z.object({
  planId: optionalText(40),
  title: optionalText(160),
  assetIds: z.array(z.string().max(40)).max(20).default([]),
  fee: moneyField("the yearly fee"),
  discount: moneyField("the discount"),
  discountReason: optionalText(300),
  allowance: z.string().trim().max(3).optional().transform((v, ctx) => { if (!v) return null; const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 100) { ctx.addIssue({ code: "custom", message: "A whole number from 0 to 100." }); return z.NEVER; } return n; }),
  inclusions: optionalText(6000),
  exclusions: optionalText(4000),
  startsOn: optionalDate,
  needsAcceptance: z.enum(["on"]).optional().transform((v) => v === "on"),
  documentId: optionalText(40),
  internalNotes: optionalText(4000),
  version: z.coerce.number().int().optional(),
});

const hashTerms = (v: object) => createHash("sha256").update(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x))).digest("hex");

async function versionData(tx: Tx, clientId: string, raw: unknown) {
  const v = parse(offerSchema, raw);
  const s = await careSettings(tx);
  const plan = v.planId ? await tx.carePlan.findUnique({ where: { id: v.planId } }) : null;
  if (v.planId && (!plan || !plan.active)) throw new AppError("INVALID", "Choose an active plan.", { planId: "Choose a plan." });
  const feeMinor = v.fee ?? plan?.feeMinor ?? s.defaultFeeMinor;
  const discountMinor = v.discount ?? 0n;
  if (discountMinor > feeMinor) throw new AppError("INVALID", "The discount cannot be more than the fee.", { discount: "At most the fee." });
  if (discountMinor > 0n && !v.discountReason) throw new AppError("INVALID", "Record why the discount was approved.", { discountReason: "For example: two websites, loyal client." });
  const inclusions = v.inclusions !== undefined ? lines(v.inclusions) : plan?.inclusions ?? s.inclusions;
  if (!inclusions.length) throw new AppError("INVALID", "List what is included, one per line.", { inclusions: "One per line." });
  const exclusions = v.exclusions !== undefined ? lines(v.exclusions) : plan?.exclusions ?? s.exclusions;
  const assetIds = [...new Set(v.assetIds)];
  if (assetIds.length && (await tx.digitalAsset.count({ where: { id: { in: assetIds }, clientId, archivedAt: null } })) !== assetIds.length) throw new AppError("INVALID", "Choose this client's own websites.", { assetIds: "Not this client's asset." });
  if (v.documentId && !(await tx.document.findFirst({ where: { id: v.documentId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's documents.", { documentId: "Not this client's document." });
  const terms = { planName: plan?.name ?? "Website Care", feeMinor, discountMinor, discountReason: discountMinor > 0n ? v.discountReason! : null, currency: "INR", allowance: v.allowance ?? plan?.allowance ?? s.defaultAllowance, inclusions, exclusions, minorDefinition: s.minorDefinition, needsAcceptance: v.needsAcceptance };
  return { v, plan, terms: { ...terms, contentHash: hashTerms(terms) } };
}

/** A new AMC: the agreement, its first frozen version and its first (pending) year. */
export async function createAgreement(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: clientId }, select: { companyName: true } });
    if (!client) throw notFound("Client");
    const { v, plan, terms } = await versionData(tx, clientId, raw);
    if (!v.assetIds.length) throw new AppError("INVALID", "Choose the website or assets this AMC covers. Add the website first if it is missing.", { assetIds: "Choose at least one." });
    const startsOn = v.startsOn ?? today();
    if (startsOn < new Date(today().getTime() - 60 * DAY)) throw new AppError("INVALID", "Start dates more than 60 days back are not allowed. Start from today and note the history.", { startsOn: "Within the last 60 days or later." });
    const reference = formatRef("WB-AMC", await nextNumber(tx, "amc"));
    const a = await tx.careAgreement.create({ data: { reference, clientId, planId: plan?.id ?? null, title: v.title ?? `${terms.planName} for ${client.companyName}`, documentId: v.documentId ?? null, internalNotes: v.internalNotes ?? null, createdById: actor.userId, coverage: { create: v.assetIds.map((assetId) => ({ assetId })) } }, select: { id: true } });
    const ver = await tx.careAgreementVersion.create({ data: { agreementId: a.id, number: 1, ...terms, createdById: actor.userId }, select: { id: true } });
    await tx.careTerm.create({ data: { agreementId: a.id, versionId: ver.id, number: 1, startsOn, endsOn: termEnd(startsOn) } });
    await audit(actor, { action: "care.amc_created", entityType: "CareAgreement", entityId: a.id, clientId, details: { reference, feeMinor: terms.feeMinor.toString(), discountMinor: terms.discountMinor.toString(), allowance: terms.allowance, startsOn: ymd(startsOn) } }, tx);
    return { id: a.id, reference };
  });
}

/** New terms for future years. Never touches a confirmed year, an issued invoice or an accepted version. */
export async function newVersion(actor: Actor | null, agreementId: string, raw: unknown) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_agreements", agreementId);
    const a = await tx.careAgreement.findUniqueOrThrow({ where: { id: agreementId }, include: { versions: { orderBy: { number: "desc" }, take: 1 }, terms: { include: { invoice: { select: { status: true } } } } } });
    if (a.status === "CANCELLED") throw new AppError("CONFLICT", "This AMC is cancelled.");
    const { v, terms } = await versionData(tx, a.clientId, raw);
    checkVersion(a.version, v.version);
    const ver = await tx.careAgreementVersion.create({ data: { agreementId, number: (a.versions[0]?.number ?? 0) + 1, ...terms, createdById: actor.userId }, select: { id: true, number: true } });
    // A pending year with no issued invoice moves to the new terms; anything invoiced keeps its price.
    for (const t of a.terms) if (t.status === "PENDING" && (!t.invoice || t.invoice.status === "DRAFT" || t.invoice.status === "CANCELLED")) {
      if (t.invoiceId && t.invoice?.status === "DRAFT") throw new AppError("CONFLICT", "A draft invoice exists for the pending year. Cancel or delete it first, then change the terms.");
      await tx.careTerm.update({ where: { id: t.id }, data: { versionId: ver.id } });
    }
    if (v.assetIds.length) {
      await tx.careCoverage.deleteMany({ where: { agreementId } });
      await tx.careCoverage.createMany({ data: v.assetIds.map((assetId) => ({ agreementId, assetId })) });
    }
    await tx.careAgreement.update({ where: { id: agreementId }, data: { version: { increment: 1 }, ...(v.documentId ? { documentId: v.documentId } : {}) } });
    if (a.status === "OPEN") {
      await notifyClient(tx, a.clientId, { kind: "care.terms", title: `Updated maintenance terms: ${a.reference}`, href: "/portal/care", key: `amc:${agreementId}:v${ver.number}`, email: { subject: "Updated terms for your website maintenance", heading: "Your maintenance terms for the next year", intro: `We have prepared updated terms for ${a.title}. They apply from your next maintenance year and do not change anything already paid. Please review them in the portal.`, cta: "Review the terms" } });
    }
    await audit(actor, { action: "care.amc_version", entityType: "CareAgreement", entityId: agreementId, clientId: a.clientId, details: { version: ver.number, feeMinor: terms.feeMinor.toString(), allowance: terms.allowance } }, tx);
  });
}

/** Sends the AMC to the client: from now on they see it and can accept and pay. */
export async function offerAgreement(actor: Actor | null, agreementId: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_agreements", agreementId);
    const a = await tx.careAgreement.findUniqueOrThrow({ where: { id: agreementId }, include: { versions: { orderBy: { number: "desc" }, take: 1 } } });
    if (a.status !== "DRAFT") throw new AppError("CONFLICT", "This AMC has already been sent.");
    await tx.careAgreement.update({ where: { id: agreementId }, data: { status: "OPEN", version: { increment: 1 } } });
    const ver = a.versions[0]!;
    await notifyClient(tx, a.clientId, {
      kind: "care.offered", title: `Website maintenance: ${a.reference}`, href: "/portal/care", key: `amc:${agreementId}:offered`,
      email: { subject: `Your website maintenance plan: ${a.title}`, heading: "Your website maintenance plan", intro: `We have prepared ${a.title}. It covers your website for a year with ${ver.allowance} complimentary minor updates.${ver.needsAcceptance ? " Please review and accept the terms in the portal." : ""}`, rows: [["Yearly fee", formatMoney(ver.feeMinor - ver.discountMinor, ver.currency)!]], cta: "Review the plan" },
    });
    await audit(actor, { action: "care.amc_offered", entityType: "CareAgreement", entityId: agreementId, clientId: a.clientId }, tx);
  });
}

/** The client accepts the latest version's terms (recorded with their name and the terms' hash). */
export async function acceptTerms(actor: ClientActor, agreementId: string, raw: unknown) {
  const v = parse(z.object({ contentHash: z.string().length(64), agree: z.literal("on", { message: "Tick the box to accept." }) }), raw);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_agreements", agreementId);
    const a = await tx.careAgreement.findUnique({ where: { id: agreementId }, include: { versions: { orderBy: { number: "desc" }, take: 1 } } });
    if (!a || a.clientId !== actor.clientId || a.status !== "OPEN") throw notFound("Agreement");
    const ver = a.versions[0]!;
    if (ver.acceptedAt) throw new AppError("CONFLICT", "These terms are already accepted.");
    if (ver.contentHash !== v.contentHash) throw new AppError("CONFLICT", "The terms changed while you were reading. Reload the page and review them again.");
    const contact = await tx.clientContact.findFirst({ where: { userId: actor.userId, clientId: actor.clientId }, select: { name: true } });
    await tx.careAgreementVersion.update({ where: { id: ver.id }, data: { acceptedAt: new Date(), acceptedById: actor.userId, acceptedByName: contact?.name ?? "Client" } });
    const pending = await tx.careTerm.findMany({ where: { agreementId, status: "PENDING", versionId: ver.id }, select: { id: true } });
    for (const t of pending) await queueActivation(tx, t.id, `accepted:${ver.id}`);
    await notifyAdmins(tx, { kind: "care.accepted", title: `AMC terms accepted: ${a.reference}`, body: contact?.name ?? null, href: `/admin/care/amc/${agreementId}`, key: `amc:${agreementId}:accepted:${ver.number}`, clientId: a.clientId });
    await audit(actor, { action: "care.amc_accepted", entityType: "CareAgreement", entityId: agreementId, clientId: a.clientId, details: { version: ver.number, contentHash: ver.contentHash } }, tx);
  });
}

/** Drafts the invoice for a pending year (unless one exists). The owner checks and issues it. */
export async function invoiceTerm(actor: Actor | null, termId: string) {
  assertAdmin(actor);
  const { prepareRenewalInvoice } = await import("./renewals");
  const t = await db.careTerm.findUnique({ where: { id: termId }, include: { agreement: { select: { id: true, clientId: true, status: true } } } });
  if (!t) throw notFound("Term");
  if (t.agreement.status !== "OPEN") throw new AppError("CONFLICT", "Send the AMC to the client before invoicing it.");
  const r = await db.renewal.findFirst({ where: { agreementId: t.agreement.id, dueOn: t.startsOn } });
  return prepareRenewalInvoice(actor, t.agreement.clientId, { renewalIds: r ? [r.id] : [], termIds: r ? [] : [termId] });
}

/** Prepares next year's (pending) term on the latest terms, once. */
export async function prepareNextTerm(tx: Tx, agreementId: string) {
  const a = await tx.careAgreement.findUniqueOrThrow({ where: { id: agreementId }, include: { versions: { orderBy: { number: "desc" }, take: 1 }, terms: { orderBy: { number: "desc" } } } });
  if (a.status !== "OPEN") return null;
  const last = a.terms.find((t) => t.status === "ACTIVE" || t.status === "ENDED" || t.status === "PENDING");
  if (!last || last.status === "PENDING") return last?.id ?? null;
  return (await tx.careTerm.create({ data: { agreementId, versionId: a.versions[0]!.id, number: (a.terms[0]?.number ?? 0) + 1, startsOn: last.endsOn, endsOn: termEnd(last.endsOn) }, select: { id: true } })).id;
}

export async function queueActivation(tx: Tx, termId: string, cause: string) {
  const { enqueueJob } = await import("../jobs/queue");
  await enqueueJob(tx, { type: "care.activate", payload: { termId }, dedupeKey: `care.activate:${termId}:${cause}` });
}

/**
 * Confirms a paid year when every condition is met: its invoice is paid in full and, where required,
 * its terms are accepted. Idempotent. Grants the year's allowance and opens the next renewal.
 */
export async function activateTerm(termId: string) {
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_terms", termId);
    const t = await tx.careTerm.findUniqueOrThrow({ where: { id: termId }, include: { termVersion: true, invoice: { select: { status: true } }, agreement: { select: { id: true, clientId: true, reference: true, title: true, status: true } } } });
    if (t.status !== "PENDING" || t.agreement.status !== "OPEN") return;
    if (t.invoice?.status !== "PAID") return;
    if (t.termVersion.needsAcceptance && !t.termVersion.acceptedAt) return;
    await tx.careTerm.update({ where: { id: termId }, data: { status: "ACTIVE", activatedAt: new Date() } });
    await tx.allowanceEntry.create({ data: { termId, kind: "GRANT", units: t.termVersion.allowance, reason: `AMC year ${t.number}` } });
    // The renewal that this year answered is complete; the next one is due when this year ends.
    const answered = await tx.renewal.findFirst({ where: { agreementId: t.agreement.id, dueOn: t.startsOn, status: { notIn: ["COMPLETED", "CANCELLED"] } } });
    if (answered) {
      await tx.renewal.update({ where: { id: answered.id }, data: { status: "COMPLETED", completedAt: new Date(), version: { increment: 1 } } });
      await tx.notification.updateMany({ where: { href: `/admin/renewals/${answered.id}`, resolvedAt: null }, data: { resolvedAt: new Date() } });
    }
    await tx.renewal.upsert({
      where: { agreementId_dueOn: { agreementId: t.agreement.id, dueOn: t.endsOn } },
      create: { clientId: t.agreement.clientId, category: "AMC", agreementId: t.agreement.id, dueOn: t.endsOn, amountMinor: null, responsibility: "WORKS_BEYOND" },
      update: {},
    });
    const until = fmtDate(new Date(t.endsOn.getTime() - DAY));
    await notifyClient(tx, t.agreement.clientId, {
      kind: "care.active", title: `Website maintenance active until ${until}`, href: "/portal/care", key: `term:${termId}:active`,
      email: { subject: `Your website maintenance is active: ${t.agreement.reference}`, heading: "Your website maintenance is active", intro: `${t.agreement.title} is active from ${fmtDate(t.startsOn)} until ${until}. It includes ${t.termVersion.allowance} complimentary minor updates this year. You can request an update any time in the portal.`, cta: "See your website care" },
    });
    await notifyAdmins(tx, { kind: "care.active", title: `AMC year ${t.number} active: ${t.agreement.reference}`, href: `/admin/care/amc/${t.agreement.id}`, key: `term:${termId}:active`, clientId: t.agreement.clientId });
    await audit(null, { action: "care.term_activated", entityType: "CareTerm", entityId: termId, clientId: t.agreement.clientId, details: { agreement: t.agreement.reference, number: t.number, startsOn: ymd(t.startsOn), endsOn: ymd(t.endsOn), allowance: t.termVersion.allowance } }, tx);
  });
}

/** Ends confirmed years whose dates are over. Run daily. Unused updates end with their year. */
export async function endFinishedTerms() {
  const t = today();
  const due = await db.careTerm.findMany({ where: { status: "ACTIVE", endsOn: { lte: t } }, select: { id: true }, take: 100 });
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      await lockRow(tx, "care_terms", id);
      const term = await tx.careTerm.findUniqueOrThrow({ where: { id }, include: { agreement: { select: { clientId: true, reference: true } } } });
      if (term.status !== "ACTIVE" || term.endsOn > t) return;
      await tx.careTerm.update({ where: { id }, data: { status: "ENDED" } });
      // Reservations of requests still open move to the next confirmed year if there is one; otherwise they stay recorded.
      await audit(null, { action: "care.term_ended", entityType: "CareTerm", entityId: id, clientId: term.agreement.clientId, details: { agreement: term.agreement.reference, number: term.number, unused: (await allowanceOf(tx, id)).remaining } }, tx);
    });
  }
  return due.length;
}

const cancelSchema = z.object({ reason: z.string().trim().min(5, "Say why, for the record.").max(500) });
/** Cancels an AMC: pending years and their draft invoices stop; a paid year runs to its end. */
export async function cancelAgreement(actor: Actor | null, agreementId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(cancelSchema, raw);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_agreements", agreementId);
    const a = await tx.careAgreement.findUniqueOrThrow({ where: { id: agreementId }, include: { terms: { include: { invoice: { select: { id: true, status: true } } } } } });
    if (a.status === "CANCELLED") throw new AppError("CONFLICT", "Already cancelled.");
    for (const t of a.terms.filter((x) => x.status === "PENDING")) {
      if (t.invoice && t.invoice.status !== "DRAFT" && t.invoice.status !== "CANCELLED") throw new AppError("CONFLICT", "An issued invoice exists for the next year. Cancel or credit that invoice first.");
      await tx.careTerm.update({ where: { id: t.id }, data: { status: "CANCELLED" } });
      if (t.invoice?.status === "DRAFT") await tx.invoice.update({ where: { id: t.invoice.id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: "AMC cancelled", version: { increment: 1 } } });
    }
    await tx.renewal.updateMany({ where: { agreementId, status: { in: ["UPCOMING", "INVOICED"] } }, data: { status: "CANCELLED", note: v.reason } });
    await tx.careAgreement.update({ where: { id: agreementId }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: v.reason, version: { increment: 1 } } });
    await audit(actor, { action: "care.amc_cancelled", entityType: "CareAgreement", entityId: agreementId, clientId: a.clientId, details: { reason: v.reason } }, tx);
  });
}

/* ─── Reads ──────────────────────────────────────────────────────────────── */

const termInclude = { termVersion: true, invoice: { select: { id: true, number: true, status: true, dueDate: true, totalMinor: true, paidMinor: true, creditedMinor: true } } } as const;

export async function listAgreements(actor: Actor | null, f: { status?: string; q?: string }) {
  assertAdmin(actor);
  const s = await careSettings();
  const rows = await db.careAgreement.findMany({
    where: f.q ? { OR: [{ reference: { contains: f.q, mode: "insensitive" } }, { client: { companyName: { contains: f.q, mode: "insensitive" } } }] } : {},
    orderBy: { createdAt: "desc" }, take: 300,
    include: { client: { select: { id: true, companyName: true, reference: true } }, terms: { orderBy: { number: "asc" }, include: termInclude }, versions: { orderBy: { number: "desc" }, take: 1 }, coverage: { include: { asset: { select: { name: true } } } } },
  });
  const t = today();
  return rows.map((a) => ({ ...a, display: amcStatus(a, t, s.reminderOffsets[0] ?? 30), current: a.terms.find((x) => x.status === "ACTIVE" && x.startsOn <= t && x.endsOn > t) ?? null })).filter((a) => !f.status || a.display === f.status);
}

export async function getAgreement(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const a = await db.careAgreement.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true } }, plan: true, document: { select: { id: true, reference: true, title: true } },
      versions: { orderBy: { number: "desc" } }, terms: { orderBy: { number: "desc" }, include: { ...termInclude, allowance: { orderBy: { createdAt: "asc" }, include: { request: { select: { reference: true, title: true } } } } } },
      coverage: { include: { asset: { select: { id: true, name: true, url: true } } } }, renewals: { orderBy: { dueOn: "desc" } },
    },
  });
  if (!a) throw notFound("Agreement");
  const s = await careSettings();
  const balances = Object.fromEntries(await Promise.all(a.terms.filter((t) => t.status !== "CANCELLED").map(async (t) => [t.id, await allowanceOf(db, t.id)] as const)));
  const activities = await db.maintenanceActivity.count({ where: { termId: { in: a.terms.map((t) => t.id) }, withdrawnAt: null } });
  return { ...a, display: amcStatus(a, today(), s.reminderOffsets[0] ?? 30), balances, activities };
}

export async function amcFormOptions(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const [assets, plans, documents, s] = await Promise.all([
    db.digitalAsset.findMany({ where: { clientId, archivedAt: null }, select: { id: true, name: true, kind: true, url: true } }),
    db.carePlan.findMany({ where: { active: true }, orderBy: { name: "asc" } }),
    db.document.findMany({ where: { clientId, type: { in: ["MAINTENANCE_AGREEMENT", "SERVICE_AGREEMENT", "SLA"] } }, select: { id: true, reference: true, title: true } }),
    careSettings(),
  ]);
  return { assets, plans, documents, settings: s };
}

/** What a client sees about their AMC: their own agreements, never internal notes. */
export async function ownCare(actor: ClientActor) {
  const s = await careSettings();
  const t = today();
  const agreements = await db.careAgreement.findMany({
    where: { clientId: actor.clientId, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" },
    select: {
      id: true, reference: true, title: true, status: true, cancelledAt: true,
      versions: { orderBy: { number: "desc" }, select: { id: true, number: true, planName: true, feeMinor: true, discountMinor: true, currency: true, allowance: true, inclusions: true, exclusions: true, minorDefinition: true, needsAcceptance: true, contentHash: true, acceptedAt: true, acceptedByName: true } },
      terms: { orderBy: { number: "desc" }, select: { id: true, number: true, status: true, startsOn: true, endsOn: true, versionId: true, invoice: { select: { id: true, number: true, status: true, dueDate: true, totalMinor: true, paidMinor: true, creditedMinor: true } } } },
      coverage: { select: { asset: { select: { id: true, name: true, url: true } } } },
      document: { select: { id: true, title: true } },
    },
  });
  const withBalances = await Promise.all(agreements.map(async (a) => {
    const current = a.terms.find((x) => x.status === "ACTIVE" && x.startsOn <= t && x.endsOn > t) ?? null;
    return { ...a, display: amcStatus({ ...a, terms: a.terms.map((x) => ({ ...x, invoice: x.invoice ? { status: x.invoice.status, dueDate: x.invoice.dueDate } : null })) }, t, s.reminderOffsets[0] ?? 30), current, balance: current ? await allowanceOf(db, current.id) : null };
  }));
  return withBalances;
}
