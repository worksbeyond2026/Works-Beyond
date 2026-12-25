import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatMoney, parseMoney } from "../money";
import { formatRef, nextNumber } from "../numbering";
import { optionalDate, optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { draftInvoiceWithLine } from "../billing/service";
import { notifyAdmins, notifyClient } from "../notify";
import { frequencyLabel, frequencyMonths, retainerServiceLabel } from "../deliverables/types";

/**
 * Retainers bill ordinary invoices each period. A billing period row is unique per retainer and start
 * date, so a tick that runs twice (or two ticks at once) drafts one invoice. Nothing is charged
 * automatically: invoices are drafted for the owner to check and issue, then paid as usual.
 */

const DAY = 86_400_000;
const todayDate = () => new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())}T00:00:00Z`);
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const fmt = (d: Date) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);

/** Calendar months, clamped to the month's end (31 January plus one month is 28 or 29 February). */
export function addMonths(d: Date, n: number) {
  const y = d.getUTCFullYear(), m = d.getUTCMonth() + n, day = d.getUTCDate();
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, m, Math.min(day, last)));
}

const services = ["video-editing", "website-maintenance", "branding", "graphic-design", "digital-marketing", "software-maintenance", "other"] as const;
const schema = z.object({
  title: z.string().trim().min(3, "Give it a title.").max(200),
  service: z.enum(services, { message: "Choose the service." }),
  projectId: optionalText(40),
  scope: optionalText(6000),
  unitsIncluded: z.string().trim().max(4).optional().transform((v, ctx) => { if (!v) return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 1000) { ctx.addIssue({ code: "custom", message: "A whole number from 1 to 1000." }); return z.NEVER; } return n; }),
  unitLabel: optionalText(40),
  amount: z.string().trim().min(1, "Enter the agreed amount.").max(20),
  frequency: z.enum(["MONTHLY", "QUARTERLY", "YEARLY"]).default("MONTHLY"),
  startDate: optionalDate,
  endDate: optionalDate,
  agreementDocumentId: optionalText(40),
  internalNotes: optionalText(4000),
});

function read(raw: unknown) {
  const v = parse(schema, raw);
  let amountMinor: bigint | null;
  try { amountMinor = parseMoney(v.amount); } catch (e) { throw new AppError("INVALID", (e as Error).message, { amount: (e as Error).message }); }
  if (!amountMinor || amountMinor < 100n) throw new AppError("INVALID", "Enter the agreed amount before tax.", { amount: "At least ₹1." });
  if (!v.startDate) throw new AppError("INVALID", "Choose the start date.", { startDate: "Choose the start date." });
  if (v.endDate && v.endDate <= v.startDate) throw new AppError("INVALID", "The end date must be after the start date.", { endDate: "After the start date." });
  if (v.unitsIncluded && !v.unitLabel) throw new AppError("INVALID", "Say what the included units are, such as videos or hours.", { unitLabel: "For example: videos" });
  return { ...v, amountMinor, startDate: v.startDate };
}

async function checkLinks(tx: Tx, clientId: string, v: { projectId?: string; agreementDocumentId?: string }) {
  if (v.projectId && !(await tx.project.findFirst({ where: { id: v.projectId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's projects.", { projectId: "Not this client's project." });
  if (v.agreementDocumentId && !(await tx.document.findFirst({ where: { id: v.agreementDocumentId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's documents.", { agreementDocumentId: "Not this client's document." });
}

async function lockRetainer(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM retainers WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Retainer");
  return tx.retainer.findUniqueOrThrow({ where: { id }, include: { client: { select: { companyName: true } } } });
}

export async function createRetainer(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  const v = read(raw);
  return db.$transaction(async (tx) => {
    const c = await tx.client.findUnique({ where: { id: clientId }, select: { status: true } });
    if (!c) throw notFound("Client");
    if (c.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    await checkLinks(tx, clientId, v);
    const reference = formatRef("WB-RT", await nextNumber(tx, "retainer"));
    const r = await tx.retainer.create({ data: { reference, clientId, projectId: v.projectId ?? null, service: v.service, title: v.title, scope: v.scope ?? null, unitsIncluded: v.unitsIncluded, unitLabel: v.unitLabel ?? null, amountMinor: v.amountMinor, frequency: v.frequency, startDate: v.startDate, endDate: v.endDate ?? null, agreementDocumentId: v.agreementDocumentId ?? null, internalNotes: v.internalNotes ?? null, createdById: actor.userId }, select: { id: true, reference: true } });
    await audit(actor, { action: "retainer.created", entityType: "Retainer", entityId: r.id, clientId, details: { reference } }, tx);
    return r;
  });
}

export async function updateRetainer(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = read(raw);
  const version = Number((raw as { version?: string }).version);
  await db.$transaction(async (tx) => {
    const r = await lockRetainer(tx, id);
    if (r.version !== version) throw new AppError("STALE", "Someone else changed this. Reload and try again.");
    if (r.status === "CANCELLED" || r.status === "EXPIRED") throw new AppError("CONFLICT", "This retainer has ended.");
    await checkLinks(tx, r.clientId, v);
    const started = r.status !== "DRAFT";
    if (started && (v.startDate.getTime() !== r.startDate.getTime() || v.frequency !== r.frequency)) throw new AppError("CONFLICT", "The start date and billing frequency are fixed once a retainer starts. Cancel it and create a new one to change them.");
    await tx.retainer.update({ where: { id }, data: { title: v.title, service: v.service, projectId: v.projectId ?? null, scope: v.scope ?? null, unitsIncluded: v.unitsIncluded, unitLabel: v.unitLabel ?? null, amountMinor: v.amountMinor, frequency: v.frequency, startDate: v.startDate, endDate: v.endDate ?? null, agreementDocumentId: v.agreementDocumentId ?? null, internalNotes: v.internalNotes ?? null, renewalNoticeFor: v.endDate?.getTime() === r.endDate?.getTime() ? r.renewalNoticeFor : null, version: { increment: 1 } } });
    await audit(actor, { action: "retainer.updated", entityType: "Retainer", entityId: id, clientId: r.clientId, details: { amountMinor: String(v.amountMinor) } }, tx);
  });
}

export async function setRetainerState(actor: Actor | null, id: string, op: "activate" | "pause" | "resume" | "cancel" | "delete", raw: unknown = {}) {
  assertAdmin(actor);
  const { reason } = parse(z.object({ reason: optionalText(500) }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRetainer(tx, id);
    const today = todayDate();
    if (op === "delete") {
      if (r.status !== "DRAFT") throw new AppError("CONFLICT", "Only a draft can be deleted. Cancel a started retainer instead.");
      await tx.retainer.delete({ where: { id } });
    } else if (op === "activate") {
      if (r.status !== "DRAFT") throw new AppError("CONFLICT", "This retainer has already started.");
      if (r.endDate && r.endDate <= today) throw new AppError("CONFLICT", "The end date has passed.");
      await tx.retainer.update({ where: { id }, data: { status: "ACTIVE", nextBillingOn: r.startDate, version: { increment: 1 } } });
      await notifyClient(tx, r.clientId, { kind: "retainer.started", title: `Started: ${r.title}`, href: `/portal/retainers/${id}`, key: `retainer:${id}:started`, email: { subject: `Your ${retainerServiceLabel[r.service]?.toLowerCase() ?? "service"} has started`, heading: "Your ongoing service has started", intro: `${r.title} is now active. You can see what is included and how much has been used each period in your client portal.`, rows: [["Reference", r.reference], ["Amount", `${formatMoney(r.amountMinor, r.currency)} ${frequencyLabel[r.frequency]!.toLowerCase()}, plus any GST`], ["Starts", fmt(r.startDate)]], cta: "See the details" } });
    } else if (op === "pause") {
      if (r.status !== "ACTIVE") throw new AppError("CONFLICT", "Only an active retainer can be paused.");
      await tx.retainer.update({ where: { id }, data: { status: "PAUSED", version: { increment: 1 } } });
    } else if (op === "resume") {
      if (r.status !== "PAUSED") throw new AppError("CONFLICT", "This retainer is not paused.");
      // Periods that passed while paused are not billed: start again from the next period on or after today.
      let next = r.nextBillingOn ?? r.startDate;
      while (next < today) next = addMonths(next, frequencyMonths[r.frequency]!);
      await tx.retainer.update({ where: { id }, data: { status: "ACTIVE", nextBillingOn: next, version: { increment: 1 } } });
    } else {
      if (r.status !== "ACTIVE" && r.status !== "PAUSED" && r.status !== "DRAFT") throw new AppError("CONFLICT", "This retainer has already ended.");
      if (!reason) throw new AppError("INVALID", "Give a reason for the record.", { reason: "Why is it ending?" });
      await tx.retainer.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason, nextBillingOn: null, version: { increment: 1 } } });
      if (r.status !== "DRAFT") await notifyClient(tx, r.clientId, { kind: "retainer.cancelled", title: `Ended: ${r.title}`, href: `/portal/retainers/${id}`, key: `retainer:${id}:cancelled`, email: { subject: `${r.title} has ended`, heading: "Your ongoing service has ended", intro: `${r.title} (${r.reference}) has been cancelled and will not be billed again. Invoices already issued stay payable.`, quote: reason, cta: "See the history" } });
    }
    await audit(actor, { action: `retainer.${op}`, entityType: "Retainer", entityId: id, clientId: r.clientId, details: reason ? { reason } : undefined }, tx);
  });
}

export async function renewRetainer(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { endDate } = parse(z.object({ endDate: optionalDate }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRetainer(tx, id);
    if (r.status !== "ACTIVE" && r.status !== "PAUSED") throw new AppError("CONFLICT", "Only a running retainer can be renewed. Create a new one for a client whose service ended.");
    if (endDate && (endDate <= todayDate() || (r.endDate && endDate <= r.endDate))) throw new AppError("INVALID", "Choose a later end date.", { endDate: "Later than the current end date." });
    await tx.retainer.update({ where: { id }, data: { endDate: endDate ?? null, renewalNoticeFor: null, version: { increment: 1 } } });
    await notifyClient(tx, r.clientId, { kind: "retainer.renewed", title: `Renewed: ${r.title}`, href: `/portal/retainers/${id}`, key: `retainer:${id}:renewed:${endDate ? ymd(endDate) : "open"}`, email: { subject: `${r.title} is renewed`, heading: "Your ongoing service is renewed", intro: `${r.title} continues ${endDate ? `until ${fmt(endDate)}` : "with no end date"}.`, cta: "See the details" } });
    await audit(actor, { action: "retainer.renewed", entityType: "Retainer", entityId: id, clientId: r.clientId, details: { endDate: endDate ? ymd(endDate) : null } }, tx);
  });
}

export async function recordUsage(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ usedOn: optionalDate, description: z.string().trim().min(2, "Describe what was delivered.").max(300), units: z.coerce.number({ message: "Enter a number." }).int("A whole number.").min(-1000).max(1000).refine((n) => n !== 0, "Not zero.") }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRetainer(tx, id);
    if (r.status === "DRAFT") throw new AppError("CONFLICT", "Start the retainer before recording work.");
    const on = v.usedOn ?? todayDate();
    if (on < r.startDate || on > todayDate()) throw new AppError("INVALID", "Choose a date from the start of the retainer to today.", { usedOn: "Within the retainer, not in the future." });
    const period = await tx.retainerPeriod.findFirst({ where: { retainerId: id, periodStart: { lte: on }, periodEnd: { gt: on } }, select: { id: true } });
    await tx.retainerUsage.create({ data: { retainerId: id, periodId: period?.id ?? null, usedOn: on, description: v.description, units: v.units, createdById: actor.userId } });
    await audit(actor, { action: "retainer.usage", entityType: "Retainer", entityId: id, clientId: r.clientId, details: { units: v.units } }, tx);
  });
}

/** Drafts the invoice for every period that has started. Safe to run any number of times. */
export async function billRetainers() {
  const today = todayDate();
  const due = await db.retainer.findMany({ where: { status: "ACTIVE", nextBillingOn: { lte: today } }, select: { id: true }, take: 50 });
  let drafted = 0;
  for (const { id } of due) {
    for (let i = 0; i < 3; i++) {
      const made = await db.$transaction(async (tx) => {
        const r = await lockRetainer(tx, id);
        if (r.status !== "ACTIVE" || !r.nextBillingOn || r.nextBillingOn > today) return false;
        const start = r.nextBillingOn;
        if (r.endDate && start >= r.endDate) {
          await tx.retainer.update({ where: { id }, data: { status: "EXPIRED", nextBillingOn: null, version: { increment: 1 } } });
          await audit(null, { action: "retainer.expired", entityType: "Retainer", entityId: id, clientId: r.clientId }, tx);
          return false;
        }
        let end = addMonths(start, frequencyMonths[r.frequency]!);
        if (r.endDate && end > r.endDate) end = r.endDate;
        const exists = await tx.retainerPeriod.findUnique({ where: { retainerId_periodStart: { retainerId: id, periodStart: start } }, select: { id: true } });
        if (!exists) {
          const label = `${fmt(start)} to ${fmt(new Date(end.getTime() - DAY))}`;
          const inv = await draftInvoiceWithLine(tx, null, { clientId: r.clientId, projectId: r.projectId, kind: "RECURRING", title: `${r.title}, ${label}`, line: { name: `${r.title} (${r.reference})`, description: `${retainerServiceLabel[r.service] ?? r.service}, ${label}${r.unitsIncluded ? `. Includes ${r.unitsIncluded} ${r.unitLabel}.` : "."}`, unitMinor: r.amountMinor } });
          await tx.retainerPeriod.create({ data: { retainerId: id, periodStart: start, periodEnd: end, invoiceId: inv.id } });
          await notifyAdmins(tx, { kind: "retainer.billed", title: `Invoice drafted: ${r.title}`, body: `${r.client.companyName} · ${label}`, href: `/admin/invoices/${inv.id}`, key: `retainer:${id}:${ymd(start)}`, clientId: r.clientId, email: { subject: `Retainer invoice to check: ${r.client.companyName}`, heading: "A retainer invoice is ready to check", intro: `The invoice for ${r.title} (${label}) is drafted. Check it and issue it to the client.`, rows: [["Client", r.client.companyName], ["Amount before tax", formatMoney(r.amountMinor, r.currency)!]] } });
          await audit(null, { action: "retainer.billed", entityType: "Retainer", entityId: id, clientId: r.clientId, details: { periodStart: ymd(start), invoiceId: inv.id } }, tx);
        }
        await tx.retainer.update({ where: { id }, data: { nextBillingOn: end, version: { increment: 1 } } });
        return !exists;
      });
      if (!made) break;
      drafted++;
    }
  }
  return drafted;
}

/** Renewal notices 14 days before the end, and ending retainers whose last period is over. */
export async function retainerHousekeeping() {
  const today = todayDate();
  const soon = new Date(today.getTime() + 14 * DAY);
  let notices = 0;
  const ending = await db.retainer.findMany({ where: { status: { in: ["ACTIVE", "PAUSED"] }, endDate: { lte: soon } }, select: { id: true }, take: 50 });
  for (const { id } of ending) {
    await db.$transaction(async (tx) => {
      const r = await lockRetainer(tx, id);
      if (!r.endDate || (r.status !== "ACTIVE" && r.status !== "PAUSED")) return;
      if (r.endDate <= today && (!r.nextBillingOn || r.nextBillingOn >= r.endDate || r.status === "PAUSED")) {
        await tx.retainer.update({ where: { id }, data: { status: "EXPIRED", nextBillingOn: null, version: { increment: 1 } } });
        await notifyClient(tx, r.clientId, { kind: "retainer.expired", title: `Ended: ${r.title}`, href: `/portal/retainers/${id}`, key: `retainer:${id}:expired` });
        await audit(null, { action: "retainer.expired", entityType: "Retainer", entityId: id, clientId: r.clientId }, tx);
        return;
      }
      if (r.endDate > today && r.renewalNoticeFor?.getTime() !== r.endDate.getTime()) {
        await tx.retainer.update({ where: { id }, data: { renewalNoticeFor: r.endDate } });
        const key = `retainer:${id}:renewal:${ymd(r.endDate)}`;
        await notifyClient(tx, r.clientId, { kind: "retainer.renewal", title: `Ending soon: ${r.title}`, href: `/portal/retainers/${id}`, key, email: { subject: `${r.title} ends on ${fmt(r.endDate)}`, heading: "Your ongoing service ends soon", intro: `${r.title} is set to end on ${fmt(r.endDate)}. If you would like it to continue, reply to this email or tell us in the portal.`, cta: "See the details" } });
        await notifyAdmins(tx, { kind: "retainer.renewal", title: `Ends ${fmt(r.endDate)}: ${r.title}`, body: r.client.companyName, href: `/admin/retainers/${id}`, key, clientId: r.clientId, email: { subject: `Renewal due: ${r.client.companyName}, ${r.title}`, heading: "A retainer ends soon", intro: `${r.title} for ${r.client.companyName} ends on ${fmt(r.endDate)}. Renew it or let it end.` } });
        notices++;
      }
    });
  }
  return notices;
}

/* ─── Reads ───────────────────────────────────────────────────────────────── */

function currentPeriod<T extends { periodStart: Date; periodEnd: Date }>(periods: T[], today: Date) {
  return periods.find((p) => p.periodStart <= today && p.periodEnd > today) ?? null;
}

export async function listRetainers(actor: Actor | null, f: { view?: string; clientId?: string }) {
  assertAdmin(actor);
  const status = f.view === "ended" ? { in: ["CANCELLED" as const, "EXPIRED" as const] } : f.view === "all" ? undefined : { in: ["DRAFT" as const, "ACTIVE" as const, "PAUSED" as const] };
  return db.retainer.findMany({ where: { ...(status ? { status } : {}), ...(f.clientId ? { clientId: f.clientId } : {}) }, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, reference: true, title: true, service: true, status: true, amountMinor: true, currency: true, frequency: true, nextBillingOn: true, endDate: true, client: { select: { id: true, companyName: true } } } });
}

const detailInclude = {
  client: { select: { id: true, companyName: true } }, project: { select: { id: true, name: true } }, agreement: { select: { id: true, title: true, reference: true } },
  periods: { orderBy: { periodStart: "desc" as const }, include: { invoice: { select: { id: true, number: true, status: true, totalMinor: true, paidMinor: true, creditedMinor: true, dueDate: true } } } },
  usage: { orderBy: [{ usedOn: "desc" as const }, { createdAt: "desc" as const }], take: 200 },
};

export async function getRetainerForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.retainer.findUnique({ where: { id }, include: detailInclude });
  if (!r) throw notFound("Retainer");
  const today = todayDate();
  const period = currentPeriod(r.periods, today);
  const used = period ? r.usage.filter((u) => u.usedOn >= period.periodStart && u.usedOn < period.periodEnd).reduce((s, u) => s + u.units, 0) : 0;
  return { r, period, used, today };
}

export async function retainerFormOptions(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const [projects, documents] = await Promise.all([
    db.project.findMany({ where: { clientId }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, reference: true } }),
    db.document.findMany({ where: { clientId, type: { in: ["RETAINER_AGREEMENT", "MAINTENANCE_AGREEMENT", "SERVICE_AGREEMENT", "SLA"] } }, orderBy: { createdAt: "desc" }, select: { id: true, title: true, reference: true } }),
  ]);
  return { projects, documents };
}

/** Clients see their running and past retainers, never drafts or internal notes. */
export async function listOwnRetainers(actor: ClientActor) {
  return db.retainer.findMany({ where: { clientId: actor.clientId, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, select: { id: true, reference: true, title: true, service: true, status: true, amountMinor: true, currency: true, frequency: true, endDate: true } });
}

export async function getOwnRetainer(actor: ClientActor, id: string) {
  const r = await db.retainer.findFirst({
    where: { id, clientId: actor.clientId, status: { not: "DRAFT" } },
    select: {
      id: true, reference: true, title: true, service: true, scope: true, status: true, amountMinor: true, currency: true, frequency: true, startDate: true, endDate: true, nextBillingOn: true, unitsIncluded: true, unitLabel: true, cancelReason: true,
      agreement: { select: { id: true, title: true } },
      periods: { orderBy: { periodStart: "desc" }, select: { id: true, periodStart: true, periodEnd: true, invoice: { select: { id: true, number: true, status: true, totalMinor: true } } } },
      usage: { orderBy: [{ usedOn: "desc" }, { createdAt: "desc" }], take: 100, select: { id: true, usedOn: true, description: true, units: true } },
    },
  });
  if (!r) throw notFound("Retainer");
  const today = todayDate();
  const period = currentPeriod(r.periods, today);
  const used = period ? r.usage.filter((u) => u.usedOn >= period.periodStart && u.usedOn < period.periodEnd).reduce((s, u) => s + u.units, 0) : 0;
  return { ...r, period, used };
}

export async function retainerClients(actor: Actor | null) {
  assertAdmin(actor);
  return db.client.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { companyName: "asc" }, select: { id: true, companyName: true, reference: true } });
}
