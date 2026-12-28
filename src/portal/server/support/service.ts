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
import { supportCategoryLabel } from "../deliverables/types";

/** Lightweight support: a request, a conversation that is never edited, and a simple status. */

const categories = ["QUESTION", "SUPPORT", "ISSUE", "CLARIFICATION", "OTHER"] as const;
const fileIds = z.union([z.string(), z.array(z.string())]).optional().transform((v) => (Array.isArray(v) ? v : v ? [v] : []).map((s) => s.trim()).filter(Boolean).slice(0, 6));

async function lockRequest(tx: Tx, id: string, clientId?: string) {
  const rows = clientId
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM support_requests WHERE id = ${id} AND client_id = ${clientId} FOR UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM support_requests WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Support request");
  return tx.supportRequest.findUniqueOrThrow({ where: { id }, include: { client: { select: { companyName: true } }, project: { select: { name: true } } } });
}

async function attach(tx: Tx, actor: Actor, messageId: string, ids: string[], clientId: string) {
  const files = await ownUnattachedFiles(actor, ids, "support");
  if (files.some((f) => f.clientId !== clientId)) throw new AppError("INVALID", "A file belongs to another client.");
  for (const f of files) await tx.supportAttachment.create({ data: { messageId, fileId: f.id } });
}

export async function openRequest(actor: ClientActor, raw: unknown) {
  const v = parse(z.object({ category: z.enum(categories).default("QUESTION"), projectId: optionalText(40), subject: z.string().trim().min(3, "Add a short subject.").max(160), body: z.string().trim().min(5, "Tell us a little more.").max(8000), fileIds }), raw);
  return db.$transaction(async (tx) => {
    if (v.projectId && !(await tx.project.findFirst({ where: { id: v.projectId, clientId: actor.clientId, status: { not: "DRAFT" } }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of your projects.", { projectId: "Choose one of your projects." });
    const reference = formatRef("WB-S", await nextNumber(tx, "support"));
    const r = await tx.supportRequest.create({ data: { reference, clientId: actor.clientId, projectId: v.projectId ?? null, category: v.category, subject: v.subject, createdById: actor.userId }, select: { id: true, reference: true } });
    const m = await tx.supportMessage.create({ data: { requestId: r.id, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, body: v.body }, select: { id: true } });
    await attach(tx, actor, m.id, v.fileIds, actor.clientId);
    const c = await tx.client.findUniqueOrThrow({ where: { id: actor.clientId }, select: { companyName: true } });
    await notifyAdmins(tx, { kind: "support.opened", title: `${supportCategoryLabel[v.category]}: ${v.subject}`, body: `${c.companyName} · ${reference}`, href: `/admin/support/${r.id}`, key: `support:${r.id}:opened`, clientId: actor.clientId, email: { subject: `${reference} from ${c.companyName}: ${v.subject}`, heading: "New support request", intro: `${actor.name} from ${c.companyName} wrote in.`, rows: [["Type", supportCategoryLabel[v.category]!], ["Request", reference]], quote: v.body } });
    await audit(actor, { action: "support.opened", entityType: "SupportRequest", entityId: r.id, clientId: actor.clientId, details: { reference } }, tx);
    return r;
  });
}

export async function clientReply(actor: ClientActor, id: string, raw: unknown) {
  const v = parse(z.object({ body: z.string().trim().min(1, "Write a reply.").max(8000), fileIds }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRequest(tx, id, actor.clientId);
    if (r.status === "CLOSED") throw new AppError("CONFLICT", "This request is closed. Open a new one and we will pick it up.");
    const m = await tx.supportMessage.create({ data: { requestId: id, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, body: v.body }, select: { id: true } });
    await attach(tx, actor, m.id, v.fileIds, actor.clientId);
    await tx.supportRequest.update({ where: { id }, data: { status: "OPEN", lastMessageAt: new Date(), resolvedAt: null } });
    await notifyAdmins(tx, { kind: "support.reply", title: `Reply on ${r.reference}: ${r.subject}`, body: `${actor.name}: ${v.body.slice(0, 120)}`, href: `/admin/support/${id}`, key: `support-msg:${m.id}`, clientId: r.clientId, email: { subject: `Re: ${r.reference} ${r.subject}`, heading: "New reply", intro: `${actor.name} from ${r.client.companyName} replied.`, quote: v.body } });
  });
}

export async function adminReply(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ body: z.string().trim().min(1, "Write a reply.").max(8000), status: z.enum(["OPEN", "WAITING_ON_CLIENT", "RESOLVED"]).default("WAITING_ON_CLIENT"), fileIds }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRequest(tx, id);
    if (r.status === "CLOSED") throw new AppError("CONFLICT", "This request is closed.");
    const m = await tx.supportMessage.create({ data: { requestId: id, authorId: actor.userId, authorRole: "ADMIN", authorName: "Works Beyond", body: v.body }, select: { id: true } });
    await attach(tx, actor, m.id, v.fileIds, r.clientId);
    await tx.supportRequest.update({ where: { id }, data: { status: v.status, lastMessageAt: new Date(), resolvedAt: v.status === "RESOLVED" ? new Date() : null } });
    await notifyClient(tx, r.clientId, { kind: "support.reply", title: `Reply on ${r.reference}: ${r.subject}`, body: v.body.slice(0, 140), href: `/portal/support/${id}`, key: `support-msg:${m.id}`, email: { subject: `Re: ${r.reference} ${r.subject}`, heading: v.status === "RESOLVED" ? "We have resolved your request" : "We replied to your request", intro: `there is a reply to your request ${r.reference}.${v.status === "RESOLVED" ? " If anything is still not right, reply and it opens again." : ""}`, quote: v.body, cta: "Read and reply" } });
    await audit(actor, { action: "support.replied", entityType: "SupportRequest", entityId: id, clientId: r.clientId, details: { status: v.status } }, tx);
  });
}

export async function setRequestStatus(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ status: z.enum(["OPEN", "WAITING_ON_CLIENT", "RESOLVED", "CLOSED"]), projectId: optionalText(40) }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRequest(tx, id);
    if (r.status === "CLOSED" && v.status !== "CLOSED") throw new AppError("CONFLICT", "A closed request stays closed. The client can open a new one.");
    if (v.projectId && !(await tx.project.findFirst({ where: { id: v.projectId, clientId: r.clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's projects.");
    await tx.supportRequest.update({ where: { id }, data: { status: v.status, projectId: v.projectId ?? r.projectId, resolvedAt: v.status === "RESOLVED" ? new Date() : v.status === "CLOSED" ? r.resolvedAt : null, closedAt: v.status === "CLOSED" ? new Date() : null } });
    if (v.status !== r.status && (v.status === "RESOLVED" || v.status === "CLOSED")) await notifyClient(tx, r.clientId, { kind: "support.status", title: `${v.status === "RESOLVED" ? "Resolved" : "Closed"}: ${r.subject}`, href: `/portal/support/${id}`, key: `support:${id}:${v.status}:${Date.now()}` });
    await audit(actor, { action: "support.status", entityType: "SupportRequest", entityId: id, clientId: r.clientId, details: { from: r.status, to: v.status } }, tx);
  });
}

const msgInclude = { orderBy: { createdAt: "asc" as const }, include: { attachments: { include: { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } } } } } };

export async function listRequests(actor: Actor | null, f: { view?: string; clientId?: string }) {
  assertAdmin(actor);
  const status = f.view === "closed" ? { in: ["RESOLVED" as const, "CLOSED" as const] } : f.view === "all" ? undefined : { in: ["OPEN" as const, "WAITING_ON_CLIENT" as const] };
  return db.supportRequest.findMany({ where: { ...(status ? { status } : {}), ...(f.clientId ? { clientId: f.clientId } : {}) }, orderBy: [{ lastMessageAt: "desc" }], take: 100, select: { id: true, reference: true, subject: true, category: true, status: true, lastMessageAt: true, client: { select: { companyName: true } }, project: { select: { name: true } }, _count: { select: { messages: true } } } });
}

export async function getRequestForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.supportRequest.findUnique({ where: { id }, include: { client: { select: { id: true, companyName: true, projects: { select: { id: true, name: true, reference: true } } } }, project: { select: { id: true, name: true } }, messages: msgInclude } });
  if (!r) throw notFound("Support request");
  return r;
}

export async function listOwnRequests(actor: ClientActor) {
  return db.supportRequest.findMany({ where: { clientId: actor.clientId }, orderBy: { lastMessageAt: "desc" }, select: { id: true, reference: true, subject: true, category: true, status: true, lastMessageAt: true, project: { select: { name: true } } } });
}

export async function getOwnRequest(actor: ClientActor, id: string) {
  const r = await db.supportRequest.findFirst({ where: { id, clientId: actor.clientId }, include: { project: { select: { id: true, name: true } }, messages: msgInclude } });
  if (!r) throw notFound("Support request");
  return r;
}

/* ─── Recorded from WhatsApp ───────────────────────────────────────────── */

/** The contact who wrote on WhatsApp. Their client is taken from the contact, never from the form. */
async function whatsappContact(tx: Tx, contactId: string) {
  const c = await tx.clientContact.findUnique({ where: { id: contactId }, select: { id: true, name: true, clientId: true, status: true, client: { select: { archivedAt: true } } } });
  if (!c) throw new AppError("INVALID", "Choose who wrote to you.", { contactId: "Choose a contact." });
  if (c.client.archivedAt) throw new AppError("CONFLICT", "This client is archived. Restore the client first.");
  if (c.status === "DISABLED") throw new AppError("CONFLICT", "This contact is turned off. Choose another contact.", { contactId: "Turned off." });
  return c;
}

const recordSchema = z.object({
  contactId: z.string().min(1, "Choose who wrote to you.").max(40),
  category: z.enum(categories).default("QUESTION"),
  subject: z.string().trim().min(3, "Add a short subject.").max(160),
  body: z.string().trim().min(2, "Paste or write what they said.").max(8000),
});

/**
 * A request the client sent on WhatsApp, recorded by the owner so it is tracked like any other.
 * Shown as recorded from WhatsApp, under the client's name, and audited as the owner's action.
 */
export async function recordFromWhatsapp(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(recordSchema, raw);
  return db.$transaction(async (tx) => {
    const c = await whatsappContact(tx, v.contactId);
    const reference = formatRef("WB-S", await nextNumber(tx, "support"));
    const r = await tx.supportRequest.create({ data: { reference, clientId: c.clientId, category: v.category, subject: v.subject, createdById: actor.userId }, select: { id: true, reference: true } });
    await tx.supportMessage.create({ data: { requestId: r.id, authorId: null, authorRole: "CLIENT", authorName: c.name, body: v.body, via: "WHATSAPP" } });
    await audit(actor, { action: "support.recorded", entityType: "SupportRequest", entityId: r.id, clientId: c.clientId, details: { reference, via: "WHATSAPP", contactId: c.id } }, tx);
    return r;
  });
}

/** A reply the client sent on WhatsApp, added to their request. Reopens it, as a reply here would. */
export async function recordReplyFromWhatsapp(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ body: z.string().trim().min(1, "Paste or write what they said.").max(8000) }), raw);
  await db.$transaction(async (tx) => {
    const r = await lockRequest(tx, id);
    if (r.status === "CLOSED") throw new AppError("CONFLICT", "This request is closed. Record a new request instead.");
    const contact = await tx.clientContact.findFirst({ where: { clientId: r.clientId, status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { name: true } });
    const first = await tx.supportMessage.findFirst({ where: { requestId: id, authorRole: "CLIENT" }, orderBy: { createdAt: "asc" }, select: { authorName: true } });
    await tx.supportMessage.create({ data: { requestId: id, authorId: null, authorRole: "CLIENT", authorName: first?.authorName ?? contact?.name ?? r.client.companyName, body: v.body, via: "WHATSAPP" } });
    await tx.supportRequest.update({ where: { id }, data: { status: "OPEN", lastMessageAt: new Date(), resolvedAt: null } });
    await audit(actor, { action: "support.reply_recorded", entityType: "SupportRequest", entityId: id, clientId: r.clientId, details: { via: "WHATSAPP" } }, tx);
  });
}

/** Contacts to choose from when recording a WhatsApp message: everyone not turned off, at clients not archived. */
export async function whatsappContacts(actor: Actor | null, clientId?: string) {
  assertAdmin(actor);
  return db.clientContact.findMany({
    where: { status: { not: "DISABLED" }, client: { archivedAt: null, ...(clientId ? { id: clientId } : {}) } },
    orderBy: [{ client: { companyName: "asc" } }, { isPrimary: "desc" }, { name: "asc" }],
    take: 500, select: { id: true, name: true, client: { select: { id: true, companyName: true } } },
  });
}
