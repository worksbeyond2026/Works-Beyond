import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatMoney, parseMoney } from "../money";
import { formatRef, nextNumber } from "../numbering";
import { optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { appendSystemDocumentVersion } from "../documents/service";
import { priceOffer } from "../offers/pricing";
import { draftInvoiceWithLine, taxFor } from "../billing/service";
import { notifyAdmins, notifyClient } from "../notify";

/**
 * Change requests: work outside the accepted scope, with a price and a timeline, approved by the client.
 * A revision request on a deliverable is never treated as one: the owner decides to send one.
 */

export type ChangeSnapshot = {
  reference: string; title: string; description: string; reason: string | null; currency: string;
  amountMinor: string; tax: { label: string; amountMinor: string }[]; totalMinor: string; extraDays: number;
  project: { name: string; reference: string; dueDate: string | null; newDueDate: string | null };
  deliverable: { reference: string; title: string } | null; sentOn: string;
};

const money = (v: bigint | string, c = "INR") => formatMoney(BigInt(v), c)!;
const ymd = (d: Date) => d.toISOString().slice(0, 10);
const fmt = (s: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${s}T00:00:00Z`));
const md = (s: string) => s.replace(/\|/g, "/").replace(/\r?\n/g, " ");

const draftSchema = z.object({
  title: z.string().trim().min(3, "Give it a short title.").max(200),
  description: z.string().trim().min(10, "Describe the extra work.").max(6000),
  reason: optionalText(2000),
  amount: z.string().trim().max(20).optional(),
  extraDays: z.string().trim().max(4).optional(),
  deliverableId: optionalText(40),
});

function readDraft(raw: unknown) {
  const v = parse(draftSchema, raw);
  let amountMinor = 0n;
  try { amountMinor = parseMoney(v.amount) ?? 0n; } catch (e) { throw new AppError("INVALID", (e as Error).message, { amount: (e as Error).message }); }
  const extraDays = v.extraDays ? Number(v.extraDays) : 0;
  if (!Number.isInteger(extraDays) || extraDays < -365 || extraDays > 730) throw new AppError("INVALID", "Enter the extra days as a whole number.", { extraDays: "A whole number of days." });
  if (amountMinor === 0n && extraDays === 0) throw new AppError("INVALID", "A change request needs a price, a change to the timeline, or both.", { amount: "Add a price or extra days." });
  return { ...v, amountMinor, extraDays };
}

async function lockChange(tx: Tx, id: string, clientId?: string) {
  const rows = clientId
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM change_requests WHERE id = ${id} AND client_id = ${clientId} FOR UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM change_requests WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Change request");
  return tx.changeRequest.findUniqueOrThrow({ where: { id }, include: { project: { select: { id: true, name: true, reference: true, dueDate: true, budgetMinor: true } }, client: { select: { companyName: true } }, deliverable: { select: { id: true, reference: true, title: true } } } });
}

export async function createChangeRequest(actor: Actor | null, projectId: string, raw: unknown) {
  assertAdmin(actor);
  const v = readDraft(raw);
  return db.$transaction(async (tx) => {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { clientId: true, status: true } });
    if (!p) throw notFound("Project");
    if (v.deliverableId && !(await tx.deliverable.findFirst({ where: { id: v.deliverableId, projectId }, select: { id: true } }))) throw new AppError("INVALID", "Choose a deliverable of this project.");
    const reference = formatRef("WB-CR", await nextNumber(tx, "change-request"));
    const c = await tx.changeRequest.create({ data: { reference, clientId: p.clientId, projectId, deliverableId: v.deliverableId ?? null, title: v.title, description: v.description, reason: v.reason ?? null, amountMinor: v.amountMinor, extraDays: v.extraDays, createdById: actor.userId }, select: { id: true, reference: true } });
    await audit(actor, { action: "change.created", entityType: "ChangeRequest", entityId: c.id, clientId: p.clientId, details: { reference } }, tx);
    return c;
  });
}

export async function updateChangeRequest(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = readDraft(raw);
  const version = Number((raw as { version?: string }).version);
  await db.$transaction(async (tx) => {
    const c = await lockChange(tx, id);
    if (c.status !== "DRAFT") throw new AppError("CONFLICT", "A sent change request cannot be edited. Withdraw it and send a new one.");
    if (c.version !== version) throw new AppError("STALE", "Someone else changed this. Reload and try again.");
    await tx.changeRequest.update({ where: { id }, data: { title: v.title, description: v.description, reason: v.reason ?? null, amountMinor: v.amountMinor, extraDays: v.extraDays, deliverableId: v.deliverableId ?? null, version: { increment: 1 } } });
  });
}

export async function deleteDraftChange(actor: Actor | null, id: string) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const c = await lockChange(tx, id);
    if (c.status !== "DRAFT") throw new AppError("CONFLICT", "Only a draft can be deleted.");
    await tx.changeRequest.delete({ where: { id } });
    await audit(actor, { action: "change.deleted", entityType: "ChangeRequest", entityId: id, clientId: c.clientId, details: { reference: c.reference } }, tx);
    return { projectId: c.projectId };
  });
}

export function changeMarkup(s: ChangeSnapshot) {
  return [
    `A change to the agreed scope of **${md(s.project.name)}** (${s.project.reference}), sent on ${fmt(s.sentOn)}${s.deliverable ? ` about ${s.deliverable.reference}, ${md(s.deliverable.title)}` : ""}. Nothing changes until you approve it.`, "",
    "## What changes", "", s.description, "",
    ...(s.reason ? ["## Why", "", s.reason, ""] : []),
    "## Price and timeline", "", "| Item | Amount |", "| --- | --- |",
    `| Additional work | ${money(s.amountMinor, s.currency)} |`, ...s.tax.map((t) => `| ${t.label} | ${money(t.amountMinor, s.currency)} |`), `| **Total** | **${money(s.totalMinor, s.currency)}** |`,
    `| Timeline | ${s.extraDays === 0 ? "No change" : `${Math.abs(s.extraDays)} ${Math.abs(s.extraDays) === 1 ? "day" : "days"} ${s.extraDays > 0 ? "later" : "earlier"}`}${s.project.newDueDate ? `, new target date ${fmt(s.project.newDueDate)}` : ""} |`, "",
    "When you approve, the amount is billed with an invoice and the project plan is updated. If you decline, the project continues as agreed.",
  ].join("\n");
}

export async function sendChangeRequest(actor: Actor | null, id: string) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const c = await lockChange(tx, id);
    if (c.status !== "DRAFT") throw new AppError("CONFLICT", "This change request was already sent.");
    const tax = await taxFor(c.clientId);
    const priced = c.amountMinor > 0n
      ? priceOffer({ lines: [{ name: c.title, quantityMilli: 1000, unitMinor: c.amountMinor, discountBps: 0, billingType: "ONE_TIME", optional: false }], discountMinor: 0n, taxMode: tax.taxMode, taxRateBps: tax.taxRateBps, schedule: [] }).oneTime
      : { tax: [] as { label: string; amountMinor: bigint }[], totalMinor: 0n };
    const due = c.project.dueDate ? ymd(c.project.dueDate) : null;
    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
    const snapshot: ChangeSnapshot = {
      reference: c.reference, title: c.title, description: c.description, reason: c.reason, currency: c.currency,
      amountMinor: String(c.amountMinor), tax: priced.tax.map((t) => ({ label: t.label, amountMinor: String(t.amountMinor) })), totalMinor: String(priced.totalMinor), extraDays: c.extraDays,
      project: { name: c.project.name, reference: c.project.reference, dueDate: due, newDueDate: due && c.extraDays ? ymd(new Date(new Date(`${due}T00:00:00Z`).getTime() + c.extraDays * 86_400_000)) : null },
      deliverable: c.deliverable ? { reference: c.deliverable.reference, title: c.deliverable.title } : null, sentOn: today,
    };
    const hash = createHash("sha256").update(JSON.stringify(snapshot)).digest("hex");
    const doc = await appendSystemDocumentVersion(tx, {
      documentId: null, type: "SCOPE_CHANGE_REQUEST", title: c.title, clientId: c.clientId, projectId: c.projectId, body: changeMarkup(snapshot),
      data: { ref: c.reference, meta: [["Change request", c.reference], ["Project", c.project.name], ["Total", money(priced.totalMinor, c.currency)]] } as Prisma.InputJsonValue, actorId: actor.userId,
    });
    await tx.changeRequest.update({ where: { id }, data: { status: "SENT", sentAt: new Date(), snapshot: snapshot as unknown as Prisma.InputJsonValue, contentHash: hash, taxMode: tax.taxMode, taxRateBps: tax.taxRateBps, documentId: doc.documentId, version: { increment: 1 } } });
    await notifyClient(tx, c.clientId, {
      kind: "change.sent", title: `Change request for your approval: ${c.title}`, body: `${c.reference} · ${money(priced.totalMinor, c.currency)}`, href: `/portal/changes/${id}`, key: `change:${id}:sent`,
      email: { subject: `For your approval: ${c.title} (${c.reference})`, heading: "A change for your approval", intro: `we have prepared a change to the scope of ${c.project.name}. Please review it and approve or decline it in your client portal.`, rows: [["Change request", c.reference], ["Total", money(priced.totalMinor, c.currency)], ["Timeline", c.extraDays ? `${c.extraDays} days` : "No change"]], cta: "Review the change" },
    });
    await audit(actor, { action: "change.sent", entityType: "ChangeRequest", entityId: id, clientId: c.clientId, details: { contentHash: hash, totalMinor: String(priced.totalMinor) } }, tx);
  });
}

export async function withdrawChange(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const c = await lockChange(tx, id);
    if (c.status !== "SENT") throw new AppError("CONFLICT", "Only a change request waiting for the client can be withdrawn.");
    await tx.changeRequest.update({ where: { id }, data: { status: "WITHDRAWN", version: { increment: 1 } } });
    await notifyClient(tx, c.clientId, { kind: "change.withdrawn", title: `Withdrawn: ${c.title}`, href: `/portal/changes/${id}`, key: `change:${id}:withdrawn` });
    await audit(actor, { action: "change.withdrawn", entityType: "ChangeRequest", entityId: id, clientId: c.clientId }, tx);
  });
}

export async function decideChange(actor: ClientActor, id: string, raw: unknown) {
  const v = parse(z.object({ decision: z.enum(["accept", "decline"]), contentHash: z.string().regex(/^[0-9a-f]{64}$/), note: optionalText(2000), confirm: z.enum(["on"]).optional() }), raw);
  if (v.decision === "accept" && !v.confirm) throw new AppError("INVALID", "Confirm that you approve this change on behalf of your company.", { confirm: "Tick to confirm." });
  return db.$transaction(async (tx) => {
    const c = await lockChange(tx, id, actor.clientId);
    if (c.status !== "SENT") throw new AppError("CONFLICT", "This change request is not waiting for a decision.");
    if (c.contentHash !== v.contentHash) throw new AppError("CONFLICT", "This change request was updated. Reload to see the latest.");
    const snap = c.snapshot as unknown as ChangeSnapshot;
    const now = new Date();
    const accepted = v.decision === "accept";
    await tx.changeRequest.update({ where: { id }, data: { status: accepted ? "ACCEPTED" : "DECLINED", decidedAt: now, decidedById: actor.userId, decidedByName: actor.name, decisionNote: v.note ?? null, ...(accepted ? { appliedAt: now } : {}), version: { increment: 1 } } });
    if (accepted) {
      // The agreed budget and target date move with the approved change.
      const data: Prisma.ProjectUpdateInput = {};
      if (c.amountMinor > 0n && c.project.budgetMinor !== null) data.budgetMinor = c.project.budgetMinor + c.amountMinor;
      if (snap.project.newDueDate) data.dueDate = new Date(`${snap.project.newDueDate}T00:00:00Z`);
      if (Object.keys(data).length) await tx.project.update({ where: { id: c.projectId }, data: { ...data, version: { increment: 1 } } });
    }
    await notifyAdmins(tx, {
      kind: "change.decided", title: `${accepted ? "Approved" : "Declined"}: ${c.title}`, body: `${c.client.companyName} · ${c.reference}`, href: `/admin/changes/${id}`, key: `change:${id}:decided`, clientId: c.clientId,
      email: { subject: `${c.client.companyName} ${accepted ? "approved" : "declined"} ${c.reference}`, heading: accepted ? "Change request approved" : "Change request declined", intro: `${actor.name} ${accepted ? "approved" : "declined"} ${c.title}.${accepted && c.amountMinor > 0n ? " Create its invoice from the change request page." : ""}`, rows: [["Total", money(snap.totalMinor, c.currency)], ["Project", c.project.name]], quote: v.note },
    });
    await audit(actor, { action: accepted ? "change.accepted" : "change.declined", entityType: "ChangeRequest", entityId: id, clientId: c.clientId, details: { contentHash: c.contentHash } }, tx);
  });
}

/** Drafts the invoice for an approved change, once. */
export async function invoiceChange(actor: Actor | null, id: string) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const c = await lockChange(tx, id);
    if (c.status !== "ACCEPTED") throw new AppError("CONFLICT", "Only an approved change request can be invoiced.");
    if (c.invoiceId) return { invoiceId: c.invoiceId };
    if (c.amountMinor <= 0n) throw new AppError("CONFLICT", "This change has no price to invoice.");
    const inv = await draftInvoiceWithLine(tx, actor.userId, { clientId: c.clientId, projectId: c.projectId, kind: "CUSTOM", title: `${c.title} (${c.reference})`, line: { name: `${c.reference}: ${c.title}`, description: c.description.slice(0, 1000), unitMinor: c.amountMinor }, taxMode: c.taxMode, taxRateBps: c.taxRateBps, notes: `Approved change request ${c.reference}.` });
    await tx.changeRequest.update({ where: { id }, data: { invoiceId: inv.id, version: { increment: 1 } } });
    await audit(actor, { action: "change.invoiced", entityType: "ChangeRequest", entityId: id, clientId: c.clientId, details: { invoiceId: inv.id } }, tx);
    return { invoiceId: inv.id };
  });
}

export async function listChanges(actor: Actor | null, f: { projectId?: string }) {
  assertAdmin(actor);
  return db.changeRequest.findMany({ where: f.projectId ? { projectId: f.projectId } : {}, orderBy: { updatedAt: "desc" }, take: 100, select: { id: true, reference: true, title: true, status: true, amountMinor: true, extraDays: true, currency: true, updatedAt: true, client: { select: { companyName: true } }, project: { select: { name: true } } } });
}

export async function getChangeForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const c = await db.changeRequest.findUnique({ where: { id }, include: { project: { select: { id: true, name: true, reference: true, deliverables: { select: { id: true, reference: true, title: true } } } }, client: { select: { id: true, companyName: true } }, deliverable: { select: { id: true, reference: true, title: true } }, invoice: { select: { id: true, number: true, status: true } }, document: { select: { versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true } } } } } });
  if (!c) throw notFound("Change request");
  return c;
}

export async function listOwnChanges(actor: ClientActor) {
  return db.changeRequest.findMany({ where: { clientId: actor.clientId, status: { in: ["SENT", "ACCEPTED", "DECLINED", "WITHDRAWN"] } }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, title: true, status: true, snapshot: true, currency: true, project: { select: { name: true } } } });
}

export async function getOwnChange(actor: ClientActor, id: string) {
  const c = await db.changeRequest.findFirst({ where: { id, clientId: actor.clientId, status: { not: "DRAFT" } }, select: { id: true, reference: true, title: true, status: true, snapshot: true, contentHash: true, currency: true, decidedAt: true, decidedByName: true, decisionNote: true, project: { select: { id: true, name: true } }, document: { select: { versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true, fileId: true } } } } } });
  if (!c) throw notFound("Change request");
  return { ...c, snapshot: c.snapshot as unknown as ChangeSnapshot };
}
