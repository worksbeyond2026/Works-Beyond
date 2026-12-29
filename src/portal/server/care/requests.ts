import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatRef, nextNumber } from "../numbering";
import { optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { notifyAdmins, notifyClient } from "../notify";
import { ownUnattachedFiles } from "../files/service";
import { limit } from "../rate-limit";
import { createOffer } from "../offers/service";
import { httpUrl, lockRow, refuseSecrets, today, checkVersion } from "./common";
import { allowanceOf, consumeAllowance, currentTerm, releaseAllowance, reserveAllowance } from "./amc";
import { OPEN_REQUEST, classLabel } from "./types";

/**
 * Website update requests. A complimentary update is reserved when the owner accepts it (so parallel
 * requests cannot overspend the allowance), used when it is completed, and given back if it is
 * cancelled or rejected before work. Classifying is always the owner's decision.
 */

const submitSchema = z.object({
  assetId: optionalText(40),
  title: z.string().trim().min(3, "Give the request a short title.").max(160),
  description: z.string().trim().min(10, "Describe what should change.").max(6000),
  pageUrl: httpUrl(),
  currentContent: optionalText(6000),
  newContent: optionalText(6000),
  instructions: optionalText(3000),
  priority: z.enum(["LOW", "NORMAL", "HIGH"]).default("NORMAL"),
  fileIds: z.array(z.string().max(40)).max(10).default([]),
});

async function event(tx: Tx, requestId: string, e: { status?: string | null; note?: string | null; internal?: boolean; role: string; id: string | null; name: string; via?: "WHATSAPP" }) {
  await tx.updateRequestEvent.create({ data: { requestId, status: (e.status ?? null) as never, note: e.note ?? null, internal: !!e.internal, authorRole: e.role, authorId: e.id, authorName: e.name, via: e.via ?? null } });
}
const contactName = async (tx: Tx, actor: ClientActor) => (await tx.clientContact.findFirst({ where: { id: actor.contactId, clientId: actor.clientId }, select: { name: true } }))?.name ?? "Client";
const adminName = async (tx: Tx, userId: string) => (await tx.user.findUnique({ where: { id: userId }, select: { name: true } }))?.name ?? "Works Beyond";

export async function submitRequest(actor: ClientActor, raw: unknown) {
  const v = parse(submitSchema, raw);
  refuseSecrets({ description: v.description, currentContent: v.currentContent, newContent: v.newContent, instructions: v.instructions });
  if (!(await limit(`care-request:${actor.clientId}`, 15, 3600))) throw new AppError("RATE_LIMITED", "That is a lot of requests in an hour. Put related changes in one request, or try again later.");
  const files = await ownUnattachedFiles(actor, v.fileIds, "care");
  if (files.some((f) => f.clientId !== actor.clientId)) throw new AppError("INVALID", "One of the files does not belong to your account.");
  return db.$transaction(async (tx) => {
    if (v.assetId && !(await tx.digitalAsset.findFirst({ where: { id: v.assetId, clientId: actor.clientId, archivedAt: null }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of your websites.", { assetId: "Choose a website." });
    const name = await contactName(tx, actor);
    const term = await currentTerm(tx, actor.clientId);
    const reference = formatRef("WB-UR", await nextNumber(tx, "update-request"));
    const r = await tx.updateRequest.create({ data: { reference, clientId: actor.clientId, assetId: v.assetId ?? null, termId: term?.id ?? null, title: v.title, description: v.description, pageUrl: v.pageUrl ?? null, currentContent: v.currentContent ?? null, newContent: v.newContent ?? null, instructions: v.instructions ?? null, priority: v.priority, submittedById: actor.userId, submittedByName: name }, select: { id: true } });
    for (const f of files) await tx.updateRequestFile.create({ data: { requestId: r.id, fileId: f.id } });
    await event(tx, r.id, { status: "SUBMITTED", role: "CLIENT", id: actor.userId, name });
    const company = (await tx.client.findUniqueOrThrow({ where: { id: actor.clientId }, select: { companyName: true } })).companyName;
    await notifyAdmins(tx, { kind: "care.request", title: `Website update request: ${v.title}`, body: `${company} · ${reference}${v.priority === "HIGH" ? " · high priority" : ""}`, href: `/admin/care/requests/${r.id}`, key: `ur:${r.id}:new`, clientId: actor.clientId, email: { subject: `New website update request from ${company}`, heading: "A client asked for a website change", intro: `${name} sent ${reference}: ${v.title}.${term ? " They have an active AMC." : " They have no active AMC."}`, quote: v.description.slice(0, 600) } });
    await notifyClient(tx, actor.clientId, { key: `ur:${r.id}:received`, email: { subject: `We received your request ${reference}`, heading: "We received your request", intro: `Thank you. Your website update request "${v.title}" is in. We will review it and tell you whether it is a complimentary minor update or needs a separate quote.`, cta: "See the request" } });
    await audit(actor, { action: "care.request_submitted", entityType: "UpdateRequest", entityId: r.id, clientId: actor.clientId, details: { reference, files: files.length } }, tx);
    return { id: r.id, reference };
  });
}

async function lockOwn(tx: Tx, actor: ClientActor, id: string) {
  await lockRow(tx, "update_requests", id);
  const r = await tx.updateRequest.findUnique({ where: { id } });
  if (!r || r.clientId !== actor.clientId) throw notFound("Request");
  return r;
}

const replySchema = z.object({ note: z.string().trim().min(2, "Write a reply.").max(4000), fileIds: z.array(z.string().max(40)).max(10).default([]) });
export async function clientReply(actor: ClientActor, id: string, raw: unknown) {
  const v = parse(replySchema, raw);
  refuseSecrets({ note: v.note });
  const files = await ownUnattachedFiles(actor, v.fileIds, "care");
  await db.$transaction(async (tx) => {
    const r = await lockOwn(tx, actor, id);
    if (!(OPEN_REQUEST as readonly string[]).includes(r.status)) throw new AppError("CONFLICT", "This request is closed. Send a new one.");
    const name = await contactName(tx, actor);
    for (const f of files) await tx.updateRequestFile.create({ data: { requestId: id, fileId: f.id } });
    const status = r.status === "NEEDS_INFO" ? "UNDER_REVIEW" : null;
    if (status) await tx.updateRequest.update({ where: { id }, data: { status, version: { increment: 1 } } });
    await event(tx, id, { status, note: v.note, role: "CLIENT", id: actor.userId, name });
    await notifyAdmins(tx, { kind: "care.request", title: `Reply on ${r.reference}`, body: v.note.slice(0, 120), href: `/admin/care/requests/${id}`, key: `ur:${id}:reply:${Date.now()}`, clientId: r.clientId });
    await audit(actor, { action: "care.request_reply", entityType: "UpdateRequest", entityId: id, clientId: r.clientId }, tx);
  });
}

export async function clientCancel(actor: ClientActor, id: string) {
  await db.$transaction(async (tx) => {
    const r = await lockOwn(tx, actor, id);
    if (!["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO", "ACCEPTED", "AWAITING_QUOTE_APPROVAL", "AWAITING_PAYMENT"].includes(r.status)) throw new AppError("CONFLICT", "Work has started or the request is closed, so it cannot be cancelled here. Reply to us instead.");
    const released = await releaseAllowance(tx, id, actor.userId, "Cancelled by the client before work started");
    await tx.updateRequest.update({ where: { id }, data: { status: "CANCELLED", complimentary: false, version: { increment: 1 } } });
    await event(tx, id, { status: "CANCELLED", note: released ? "The complimentary update was given back." : null, role: "CLIENT", id: actor.userId, name: await contactName(tx, actor) });
    await notifyAdmins(tx, { kind: "care.request", title: `Cancelled by the client: ${r.reference}`, href: `/admin/care/requests/${id}`, key: `ur:${id}:cancelled`, clientId: r.clientId });
    await audit(actor, { action: "care.request_cancelled", entityType: "UpdateRequest", entityId: id, clientId: r.clientId, details: { released } }, tx);
  });
}

/** The client confirms the finished work (or asks for a correction). Confirming completes the request. */
export async function clientReview(actor: ClientActor, id: string, approve: boolean, raw: unknown) {
  const v = parse(z.object({ note: optionalText(3000) }), raw);
  if (!approve && !v.note) throw new AppError("INVALID", "Say what still needs to change.", { note: "What still needs to change?" });
  await db.$transaction(async (tx) => {
    const r = await lockOwn(tx, actor, id);
    if (r.status !== "READY_FOR_REVIEW") throw new AppError("CONFLICT", "This request is not waiting for your review.");
    const name = await contactName(tx, actor);
    if (!approve) {
      await tx.updateRequest.update({ where: { id }, data: { status: "IN_PROGRESS", version: { increment: 1 } } });
      await event(tx, id, { status: "IN_PROGRESS", note: v.note, role: "CLIENT", id: actor.userId, name });
      await notifyAdmins(tx, { kind: "care.request", title: `Changes asked on ${r.reference}`, body: v.note!.slice(0, 120), href: `/admin/care/requests/${id}`, key: `ur:${id}:changes:${Date.now()}`, clientId: r.clientId });
      return;
    }
    await finish(tx, r, { role: "CLIENT", id: actor.userId, name }, v.note ?? "Confirmed by the client.");
    await tx.updateRequest.update({ where: { id }, data: { confirmedAt: new Date() } });
  });
  await audit(actor, { action: approve ? "care.request_confirmed" : "care.request_changes", entityType: "UpdateRequest", entityId: id, clientId: actor.clientId });
}

async function finish(tx: Tx, r: { id: string; clientId: string; reference: string; title: string; assetId: string | null; termId: string | null; complimentary: boolean; classification: string | null }, by: { role: string; id: string | null; name: string }, note: string) {
  const consumed = r.complimentary ? await consumeAllowance(tx, r.id, by.id) : false;
  await tx.updateRequest.update({ where: { id: r.id }, data: { status: "COMPLETED", completedAt: new Date(), version: { increment: 1 } } });
  await event(tx, r.id, { status: "COMPLETED", note: consumed ? `${note} One complimentary update used.` : note, role: by.role, id: by.id, name: by.name });
  // The real work becomes part of the maintenance history the client sees.
  const reserved = consumed ? await tx.allowanceEntry.findFirst({ where: { requestId: r.id, kind: "CONSUME" }, select: { termId: true } }) : null;
  await tx.maintenanceActivity.create({ data: { clientId: r.clientId, assetId: r.assetId, termId: reserved?.termId ?? r.termId, requestId: r.id, performedOn: today(), category: "content", title: `Website update: ${r.title}`.slice(0, 200), action: note.slice(0, 2000), outcome: "Completed", status: "DONE", clientVisible: true, source: "request", createdById: by.role === "ADMIN" ? by.id : null, createdByName: by.name } });
  if (r.assetId) await tx.digitalAsset.update({ where: { id: r.assetId }, data: { lastUpdateOn: today() } });
  await notifyClient(tx, r.clientId, { key: `ur:${r.id}:completed`, email: { subject: `Your website update is complete: ${r.reference}`, heading: "Your website update is complete", intro: `"${r.title}" is done.${consumed ? " It used one of your complimentary minor updates for this year." : ""}`, cta: "See the request" } });
}

/* ─── Owner actions ──────────────────────────────────────────────────────── */

async function lockAdmin(tx: Tx, id: string, version?: unknown) {
  await lockRow(tx, "update_requests", id);
  const r = await tx.updateRequest.findUniqueOrThrow({ where: { id } });
  checkVersion(r.version, version);
  return r;
}

const noteSchema = z.object({ note: optionalText(4000), version: z.coerce.number().int().optional() });

/** Moves a request along. Each step checks where the request is, records who did it and tells the client. */
export async function requestStep(actor: Actor | null, id: string, op: "review" | "ask" | "start" | "ready" | "complete" | "reject" | "note", raw: unknown) {
  assertAdmin(actor);
  const v = parse(noteSchema.extend({ internal: z.enum(["on"]).optional() }), raw);
  if (v.note) refuseSecrets({ note: v.note });
  if (["ask", "reject", "ready", "complete", "note"].includes(op) && !v.note) throw new AppError("INVALID", op === "ask" ? "Say what information you need." : op === "reject" ? "Say why, so the client understands." : "Write a short note for the record.", { note: "Required." });
  await db.$transaction(async (tx) => {
    const r = await lockAdmin(tx, id, v.version);
    const by = { role: "ADMIN", id: actor.userId, name: await adminName(tx, actor.userId) };
    const tell = async (title: string, intro: string) => notifyClient(tx, r.clientId, { key: `ur:${id}:${op}:${r.version}`, email: { subject: `${title}`, heading: title, intro, quote: v.note ?? null, cta: "See the request" } });
    const allowed: Record<string, string[]> = {
      review: ["SUBMITTED"], ask: ["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "IN_PROGRESS"], start: ["ACCEPTED", "AWAITING_PAYMENT"],
      ready: ["IN_PROGRESS"], complete: ["IN_PROGRESS", "READY_FOR_REVIEW"], reject: ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO", "ACCEPTED", "AWAITING_QUOTE_APPROVAL", "AWAITING_PAYMENT"], note: [...OPEN_REQUEST, "COMPLETED", "REJECTED", "CANCELLED"],
    };
    if (!allowed[op]!.includes(r.status)) throw new AppError("CONFLICT", "The request has moved on. Reload the page.");
    if (op === "note") { await event(tx, id, { note: v.note, internal: v.internal === "on", role: "ADMIN", id: actor.userId, name: by.name }); if (v.internal !== "on") await tell(`New message on ${r.reference}`, "Works Beyond replied on your website update request."); return; }
    if (op === "complete") { await finish(tx, r, by, v.note!); await audit(actor, { action: "care.request_completed", entityType: "UpdateRequest", entityId: id, clientId: r.clientId }, tx); return; }
    if (op === "start" && r.status === "AWAITING_PAYMENT" && !v.note) throw new AppError("INVALID", "Starting before payment: note why, for the record.", { note: "For example: paying on delivery, agreed by phone." });
    const next = { review: "UNDER_REVIEW", ask: "NEEDS_INFO", start: "IN_PROGRESS", ready: "READY_FOR_REVIEW", reject: "REJECTED" }[op] as "UNDER_REVIEW";
    let released = false;
    if (op === "reject") released = await releaseAllowance(tx, id, actor.userId, "Rejected before work started");
    await tx.updateRequest.update({ where: { id }, data: { status: next, ...(op === "reject" ? { complimentary: false } : {}), version: { increment: 1 } } });
    await event(tx, id, { status: next, note: released ? `${v.note} The complimentary update was given back.` : v.note, role: "ADMIN", id: actor.userId, name: by.name });
    if (op === "ask") await tell(`We need a little more information: ${r.reference}`, "Before we can make this change, we need a few details from you. Reply on WhatsApp or to this email.");
    if (op === "start") await tell(`Work has started: ${r.reference}`, `We have started on "${r.title}".`);
    if (op === "ready") await tell(`Ready for your review: ${r.reference}`, `"${r.title}" is done. Please check it and confirm, or tell us what still needs to change.`);
    if (op === "reject") await tell(`About your request ${r.reference}`, "We are not able to take this request on as it stands. Our note explains why.");
    await audit(actor, { action: `care.request_${op}`, entityType: "UpdateRequest", entityId: id, clientId: r.clientId, details: { status: next, released } }, tx);
  });
}

const classifySchema = z.object({ classification: z.enum(["MINOR", "MAJOR", "INCLUDED"], { message: "Choose how to treat it." }), note: optionalText(2000), version: z.coerce.number().int().optional() });
/**
 * The owner decides: a minor update uses the yearly allowance (reserved now), included work is never
 * counted or charged, a major one gets a separate quotation the client must approve.
 */
export async function classifyRequest(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(classifySchema, raw);
  if (v.classification === "INCLUDED" && !v.note) throw new AppError("INVALID", "Say what makes it included work, for example the warranty on the original project.", { note: "Required for included work." });
  let offerId: string | null = null;
  if (v.classification === "MAJOR") {
    const r0 = await db.updateRequest.findUniqueOrThrow({ where: { id }, select: { clientId: true, title: true, reference: true, offerId: true, status: true } });
    if (!["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO"].includes(r0.status)) throw new AppError("CONFLICT", "The request has moved on. Reload the page.");
    offerId = r0.offerId ?? (await createOffer(actor, { kind: "QUOTATION", clientId: r0.clientId, title: `${r0.title} (${r0.reference})`.slice(0, 200) })).id;
  }
  await db.$transaction(async (tx) => {
    const r = await lockAdmin(tx, id, v.version);
    if (!["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO"].includes(r.status)) throw new AppError("CONFLICT", "The request has moved on. Reload the page.");
    const by = await adminName(tx, actor.userId);
    let note = v.note ?? null;
    let status: "ACCEPTED" | "AWAITING_QUOTE_APPROVAL" = "ACCEPTED";
    let complimentary = false;
    let termId = r.termId;
    if (v.classification === "MINOR") {
      const term = await currentTerm(tx, r.clientId);
      if (!term) throw new AppError("CONFLICT", "This client has no active AMC year, so there is no complimentary allowance. Quote it as a major update or treat it as included work.");
      await reserveAllowance(tx, term.id, id, actor.userId);
      termId = term.id;
      complimentary = true;
      const b = await allowanceOf(tx, term.id);
      note = `${note ? `${note} ` : ""}Complimentary minor update (${b.remaining} left this year after this one).`;
    } else if (v.classification === "MAJOR") {
      status = "AWAITING_QUOTE_APPROVAL";
      note = `${note ? `${note} ` : ""}This is a major update. We will send a separate quotation for you to approve.`;
    }
    await tx.updateRequest.update({ where: { id }, data: { classification: v.classification, complimentary, termId, status, offerId: offerId ?? r.offerId, version: { increment: 1 } } });
    await tx.updateRequestEvent.create({ data: { requestId: id, status, note, authorRole: "ADMIN", authorId: actor.userId, authorName: by } });
    const intro = v.classification === "MINOR" ? `We will make "${r.title}" as one of your complimentary minor updates.` : v.classification === "INCLUDED" ? `We will make "${r.title}" at no charge; it is covered by work we already owe you.` : `"${r.title}" goes beyond a minor update. We will send you a quotation to approve before any work or charge.`;
    await notifyClient(tx, r.clientId, { key: `ur:${id}:classified:${r.version}`, email: { subject: `About your request ${r.reference}`, heading: "We reviewed your request", intro, cta: "See the request" } });
    await audit(actor, { action: "care.request_classified", entityType: "UpdateRequest", entityId: id, clientId: r.clientId, details: { classification: v.classification, complimentary, offerId } }, tx);
  });
  return { offerId };
}

/** Correcting a decision: gives back a reserved update and returns the request to review, with a reason. */
export async function reopenClassification(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ note: z.string().trim().min(5, "Say why, for the record.").max(1000) }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockAdmin(tx, id);
    if (!["ACCEPTED", "AWAITING_QUOTE_APPROVAL"].includes(r.status)) throw new AppError("CONFLICT", "Only an accepted request that has not started can be reconsidered.");
    if (r.status === "AWAITING_QUOTE_APPROVAL" && r.offerId) {
      const o = await tx.offer.findUnique({ where: { id: r.offerId }, select: { status: true } });
      if (o && !["DRAFT", "WITHDRAWN", "REJECTED", "EXPIRED"].includes(o.status)) throw new AppError("CONFLICT", "The quotation was sent. Withdraw it first.");
    }
    const released = await releaseAllowance(tx, id, actor.userId, `Correction: ${v.note}`);
    await tx.updateRequest.update({ where: { id }, data: { status: "UNDER_REVIEW", classification: null, complimentary: false, offerId: null, version: { increment: 1 } } });
    await tx.updateRequestEvent.create({ data: { requestId: id, status: "UNDER_REVIEW", note: `Decision corrected: ${v.note}${released ? " The reserved update was given back." : ""}`, internal: true, authorRole: "ADMIN", authorId: actor.userId, authorName: await adminName(tx, actor.userId) } });
    await audit(actor, { action: "care.request_reconsidered", entityType: "UpdateRequest", entityId: id, clientId: r.clientId, details: { reason: v.note, released } }, tx);
  });
}

/* ─── Reads ──────────────────────────────────────────────────────────────── */

export async function listRequests(actor: Actor | null, f: { view?: string; clientId?: string }) {
  assertAdmin(actor);
  const status = f.view === "closed" ? { in: ["COMPLETED", "REJECTED", "CANCELLED"] as never[] } : f.view === "all" ? undefined : { in: [...OPEN_REQUEST] as never[] };
  return db.updateRequest.findMany({ where: { ...(status ? { status } : {}), ...(f.clientId ? { clientId: f.clientId } : {}) }, orderBy: [{ priority: "desc" }, { updatedAt: "desc" }], take: 200, include: { client: { select: { companyName: true } }, asset: { select: { name: true } } } });
}

export async function getRequestForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.updateRequest.findUnique({ where: { id }, include: { client: { select: { id: true, companyName: true, reference: true } }, asset: { select: { id: true, name: true, url: true } }, events: { orderBy: { createdAt: "asc" } }, files: { include: { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } } } }, offer: { select: { id: true, reference: true, status: true, invoices: { select: { id: true, number: true, status: true } } } }, term: { select: { id: true, number: true, agreement: { select: { reference: true } } } }, allowance: { orderBy: { createdAt: "asc" } } } });
  if (!r) throw notFound("Request");
  const term = await currentTerm(db, r.clientId);
  return { ...r, currentTerm: term, balance: term ? await allowanceOf(db, term.id) : null };
}

export async function listOwnRequests(actor: ClientActor) {
  return db.updateRequest.findMany({ where: { clientId: actor.clientId }, orderBy: { createdAt: "desc" }, take: 100, select: { id: true, reference: true, title: true, status: true, classification: true, complimentary: true, createdAt: true, asset: { select: { name: true } } } });
}

export async function getOwnRequest(actor: ClientActor, id: string) {
  const r = await db.updateRequest.findUnique({ where: { id }, select: { id: true, clientId: true, reference: true, title: true, description: true, pageUrl: true, currentContent: true, newContent: true, instructions: true, priority: true, status: true, classification: true, complimentary: true, createdAt: true, completedAt: true, asset: { select: { name: true, url: true } }, events: { where: { internal: false }, orderBy: { createdAt: "asc" }, select: { id: true, status: true, note: true, authorRole: true, authorName: true, createdAt: true } }, files: { select: { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } } } }, offer: { select: { id: true, reference: true, status: true } } } });
  if (!r || r.clientId !== actor.clientId) throw notFound("Request");
  return r;
}

export async function ownAssets(actor: ClientActor) {
  return db.digitalAsset.findMany({ where: { clientId: actor.clientId, archivedAt: null, kind: { in: ["WEBSITE", "WEB_APP", "MOBILE_APP", "SOFTWARE"] } }, select: { id: true, name: true, url: true }, orderBy: { createdAt: "asc" } });
}

/* ─── Recorded from WhatsApp ───────────────────────────────────────────── */

const recordSchema = submitSchema.omit({ fileIds: true }).extend({ contactId: z.string().min(1, "Choose who asked.").max(40) });

/**
 * A website update the client asked for on WhatsApp, recorded by the owner. It then goes through the
 * same steps as any request (review, classify, allowance). Kept under the client's name, marked as
 * recorded from WhatsApp, and audited as the owner's action.
 */
export async function recordFromWhatsapp(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(recordSchema, raw);
  refuseSecrets({ description: v.description, currentContent: v.currentContent, newContent: v.newContent, instructions: v.instructions });
  return db.$transaction(async (tx) => {
    const c = await tx.clientContact.findUnique({ where: { id: v.contactId }, select: { id: true, name: true, clientId: true, status: true, client: { select: { archivedAt: true } } } });
    if (!c) throw new AppError("INVALID", "Choose who asked.", { contactId: "Choose a contact." });
    if (c.status === "DISABLED") throw new AppError("CONFLICT", "This contact is turned off. Choose another contact.", { contactId: "Turned off." });
    if (c.client.archivedAt) throw new AppError("CONFLICT", "This client is archived. Restore the client first.");
    if (v.assetId && !(await tx.digitalAsset.findFirst({ where: { id: v.assetId, clientId: c.clientId, archivedAt: null }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's websites.", { assetId: "Not this client's website." });
    const term = await currentTerm(tx, c.clientId);
    const reference = formatRef("WB-UR", await nextNumber(tx, "update-request"));
    const r = await tx.updateRequest.create({ data: { reference, clientId: c.clientId, assetId: v.assetId ?? null, termId: term?.id ?? null, title: v.title, description: v.description, pageUrl: v.pageUrl ?? null, currentContent: v.currentContent ?? null, newContent: v.newContent ?? null, instructions: v.instructions ?? null, priority: v.priority, submittedById: null, submittedByName: c.name, via: "WHATSAPP" }, select: { id: true, reference: true } });
    await event(tx, r.id, { status: "SUBMITTED", role: "CLIENT", id: null, name: c.name, via: "WHATSAPP" });
    await audit(actor, { action: "care.request_recorded", entityType: "UpdateRequest", entityId: r.id, clientId: c.clientId, details: { reference, via: "WHATSAPP", contactId: c.id } }, tx);
    return r;
  });
}

/**
 * What the client said on WhatsApp about a request. An answer to a question moves it back to review.
 * On work waiting for their review, the owner records their answer: approved completes it (using the
 * reserved update, as the client's own approval would), changes sends it back to work.
 */
export async function recordReplyFromWhatsapp(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({
    note: z.string().trim().min(2, "Paste or write what they said.").max(4000),
    outcome: z.enum(["message", "approved", "changes"]).optional(),
  }), raw);
  refuseSecrets({ note: v.note });
  const outcome = v.outcome ?? "message";
  await db.$transaction(async (tx) => {
    await lockRow(tx, "update_requests", id);
    const r = await tx.updateRequest.findUnique({ where: { id } });
    if (!r) throw notFound("Request");
    if (!(OPEN_REQUEST as readonly string[]).includes(r.status)) throw new AppError("CONFLICT", "This request is closed. Record a new request instead.");
    if (outcome !== "message" && r.status !== "READY_FOR_REVIEW") throw new AppError("CONFLICT", "This request is not waiting for the client's review. Record it as a message.", { outcome: "Not waiting for review." });
    const by = { role: "CLIENT", id: null, name: r.submittedByName ?? "Client" };
    if (outcome === "approved") {
      await finish(tx, r, by, `Approved on WhatsApp: ${v.note}`);
      await tx.updateRequest.update({ where: { id }, data: { confirmedAt: new Date() } });
    } else {
      const status = outcome === "changes" ? "IN_PROGRESS" : r.status === "NEEDS_INFO" ? "UNDER_REVIEW" : null;
      if (status) await tx.updateRequest.update({ where: { id }, data: { status, version: { increment: 1 } } });
      await event(tx, id, { status, note: v.note, role: "CLIENT", id: null, name: by.name, via: "WHATSAPP" });
    }
    await audit(actor, { action: "care.request_reply_recorded", entityType: "UpdateRequest", entityId: id, clientId: r.clientId, details: { via: "WHATSAPP", outcome } }, tx);
  });
}
