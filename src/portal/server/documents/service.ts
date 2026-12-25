import "server-only";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { company } from "../company";
import { nextNumber, formatRef } from "../numbering";
import { enqueueJob } from "../jobs/queue";
import { queueEmail } from "../email/send";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { readFile } from "../storage";
import { renderMarkup, resolveVariables, type Vars } from "./markup";
import { documentTypeLabel, documentTypes, type DocumentTypeValue } from "./types";
import { meetingVars } from "../meetings/vars";

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(d);
const MAX_BODY = 60_000;

/* ─── Variables ───────────────────────────────────────────────────────────── */

async function buildVars(tx: Tx, ctx: { clientId: string; projectId?: string | null; meetingId?: string | null; reference: string; date: Date }): Promise<Vars> {
  const client = await tx.client.findUniqueOrThrow({
    where: { id: ctx.clientId },
    select: { companyName: true, reference: true, servicesRequested: true, contacts: { where: { isPrimary: true }, select: { name: true }, take: 1 } },
  });
  const project = ctx.projectId
    ? await tx.project.findFirst({ where: { id: ctx.projectId, clientId: ctx.clientId }, select: { name: true, reference: true, startDate: true, dueDate: true, services: { select: { service: { select: { name: true } } } } } })
    : null;
  const serviceNames = project?.services.length
    ? project.services.map((s) => s.service.name)
    : (await tx.service.findMany({ where: { slug: { in: client.servicesRequested } }, orderBy: { sortOrder: "asc" }, select: { name: true } })).map((s) => s.name);
  const vars: Vars = {
    "client.name": client.contacts[0]?.name ?? client.companyName,
    "client.company": client.companyName,
    "client.reference": client.reference,
    "project.name": project?.name,
    "project.reference": project?.reference,
    "project.dates": project ? [project.startDate ? `Start ${fmtDate(project.startDate)}` : null, project.dueDate ? `Due ${fmtDate(project.dueDate)}` : null].filter(Boolean).join(", ") || undefined : undefined,
    services: serviceNames,
    "document.reference": ctx.reference,
    "document.date": fmtDate(ctx.date),
    "company.name": company.name,
    "company.email": company.email,
    "company.phone": company.phone,
    "company.website": company.website,
  };
  if (ctx.meetingId) Object.assign(vars, await meetingVars(tx, ctx.meetingId, ctx.clientId));
  return vars;
}

/* ─── Templates ───────────────────────────────────────────────────────────── */

const templateSchema = z.object({
  type: z.enum(documentTypes),
  name: z.string().trim().min(2, "Enter a template name.").max(120),
  description: optionalText(400),
  body: z.string().trim().min(10, "Write the template.").max(MAX_BODY),
});
const versionSchema = z.object({ body: z.string().trim().min(10, "Write the template.").max(MAX_BODY), changeNote: optionalText(300) });

export async function listTemplates(actor: Actor | null) {
  assertAdmin(actor);
  return db.documentTemplate.findMany({
    orderBy: [{ type: "asc" }, { name: "asc" }],
    include: { versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, createdAt: true } } },
  });
}

export async function getTemplate(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const t = await db.documentTemplate.findUnique({
    where: { id },
    include: { versions: { orderBy: { version: "desc" }, select: { id: true, version: true, body: true, changeNote: true, createdAt: true, _count: { select: { documents: true } } } } },
  });
  if (!t) throw notFound("Template");
  return t;
}

export async function createTemplate(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(templateSchema, raw);
  return db.$transaction(async (tx) => {
    const t = await tx.documentTemplate.create({
      data: { type: input.type, name: input.name, description: input.description, versions: { create: { version: 1, body: input.body, changeNote: "Initial version", createdById: actor.userId } } },
      select: { id: true },
    });
    await audit(actor, { action: "template.created", entityType: "DocumentTemplate", entityId: t.id }, tx);
    return t;
  });
}

/** Saves edits as a new version. Earlier versions, and documents made from them, never change. */
export async function saveTemplateVersion(actor: Actor | null, templateId: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(versionSchema, raw);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM document_templates WHERE id = ${templateId} FOR UPDATE`;
    const latest = await tx.documentTemplateVersion.findFirst({ where: { templateId }, orderBy: { version: "desc" }, select: { version: true, body: true } });
    if (!latest) throw notFound("Template");
    if (latest.body === input.body) throw new AppError("INVALID", "Nothing changed since the current version.");
    await tx.documentTemplateVersion.create({ data: { templateId, version: latest.version + 1, body: input.body, changeNote: input.changeNote, createdById: actor.userId } });
    // Wording changed, so any earlier legal review no longer applies.
    await tx.documentTemplate.update({ where: { id: templateId }, data: { legalReviewedAt: null } });
    await audit(actor, { action: "template.version.created", entityType: "DocumentTemplate", entityId: templateId, details: { version: latest.version + 1 } }, tx);
  });
}

export async function setTemplateFlags(actor: Actor | null, templateId: string, flags: { active?: boolean; legalReviewed?: boolean }) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.documentTemplate.updateMany({
      where: { id: templateId },
      data: { ...(flags.active !== undefined ? { active: flags.active } : {}), ...(flags.legalReviewed !== undefined ? { legalReviewedAt: flags.legalReviewed ? new Date() : null } : {}) },
    });
    if (!r.count) throw notFound("Template");
    await audit(actor, { action: "template.updated", entityType: "DocumentTemplate", entityId: templateId, details: flags }, tx);
  });
}

/** Sample values for previewing a template without a real client. */
export function sampleVars(): Vars {
  return {
    "client.name": "Priya Sharma", "client.company": "Sample Company Pvt. Ltd.", "client.reference": "WB-C-0000",
    "project.name": "Website redesign", "project.reference": "WB-P-0000", "project.dates": "Start 1 February 2027, Due 15 March 2027",
    services: ["Websites", "Brand identity"], "document.reference": "WB-D-0000", "document.date": fmtDate(new Date()),
    "company.name": company.name, "company.email": company.email, "company.phone": company.phone, "company.website": company.website,
    "meeting.title": "Discovery call", "meeting.type": "discovery meeting", "meeting.date": fmtDate(new Date()), "meeting.time": "11:00 to 11:45 (Asia/Kolkata)",
    "meeting.attendees": "Priya Sharma, Works Beyond", "meeting.summary": "We discussed the goals for the new website and the launch timing.",
    "meeting.requirements": ["Five page website", "Online enquiry form"], "meeting.deliverables": ["Homepage design", "Responsive website"],
    "meeting.decisions": ["Launch before the end of March"], "meeting.timeline": "Design in February, build and launch in March.",
    "meeting.actions": { head: ["Action", "Owner", "Due"], rows: [["Share brand assets", "Client", "5 February 2027"], ["Send proposal", "Works Beyond", "7 February 2027"]] },
    "meeting.nextSteps": "We will send a proposal for review.",
  };
}

export function previewHtml(body: string, vars: Vars = sampleVars()) {
  const r = resolveVariables(body, vars);
  return { html: renderMarkup(r.text), missing: r.missing };
}

/* ─── Documents ───────────────────────────────────────────────────────────── */

const createDocSchema = z.object({
  templateId: z.string().min(1, "Choose a template.").max(40),
  clientId: z.string().min(1, "Choose a client.").max(40),
  projectId: z.string().max(40).optional().transform((v) => v || undefined),
  meetingId: z.string().max(40).optional().transform((v) => v || undefined),
  title: optionalText(160),
});

export async function createDocument(actor: Actor | null, raw: unknown, txIn?: Tx) {
  assertAdmin(actor);
  const input = parse(createDocSchema, raw);
  const run = async (tx: Tx) => {
    const tpl = await tx.documentTemplate.findUnique({ where: { id: input.templateId }, include: { versions: { orderBy: { version: "desc" }, take: 1 } } });
    const tv = tpl?.versions[0];
    if (!tpl || !tv || !tpl.active) throw new AppError("INVALID", "Choose an active template.", { templateId: "Choose an active template." });
    const client = await tx.client.findUnique({ where: { id: input.clientId }, select: { status: true, companyName: true } });
    if (!client) throw new AppError("INVALID", "Choose a client.", { clientId: "Choose a client." });
    if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    if (input.projectId && !(await tx.project.findFirst({ where: { id: input.projectId, clientId: input.clientId }, select: { id: true } }))) {
      throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });
    }
    if (input.meetingId && !(await tx.meeting.findFirst({ where: { id: input.meetingId, clientId: input.clientId }, select: { id: true } }))) {
      throw new AppError("INVALID", "That meeting belongs to another client.");
    }
    const n = await nextNumber(tx, "document");
    const reference = formatRef("WB-D", n);
    const now = new Date();
    const vars = await buildVars(tx, { clientId: input.clientId, projectId: input.projectId, meetingId: input.meetingId, reference, date: now });
    const resolved = resolveVariables(tv.body, vars);
    const title = input.title ?? `${documentTypeLabel[tpl.type]} for ${client.companyName}`;
    const doc = await tx.document.create({
      data: {
        reference, type: tpl.type, title, clientId: input.clientId, projectId: input.projectId, meetingId: input.meetingId, createdById: actor.userId,
        versions: { create: { version: 1, templateVersionId: tv.id, body: resolved.text, data: { vars, missing: resolved.missing, issuedOn: now.toISOString() } as unknown as Prisma.InputJsonValue, createdById: actor.userId } },
      },
      select: { id: true, reference: true, versions: { select: { id: true } } },
    });
    await enqueueJob(tx, { type: "document.render", payload: { versionId: doc.versions[0]!.id }, dedupeKey: `document.render:${doc.versions[0]!.id}` });
    await audit(actor, { action: "document.created", entityType: "Document", entityId: doc.id, clientId: input.clientId, details: { reference, templateVersion: tv.version } }, tx);
    return { id: doc.id, reference: doc.reference };
  };
  return txIn ? run(txIn) : db.$transaction(run);
}


/** Invoice numbers contain slashes (WB/2026-27/0001); file names use hyphens instead. */
const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-");

/** Proposals and quotations own their documents: their text comes from the frozen offer, never edited here. */
async function assertNotOfferDocument(tx: Tx, documentId: string) {
  const o = await tx.offer.findUnique({ where: { documentId }, select: { reference: true } });
  if (o) throw new AppError("CONFLICT", `This document belongs to ${o.reference}. Change it from the ${o.reference.startsWith("WB-Q") ? "quotation" : "proposal"} instead.`);
  const [inv, rcpt, cn] = await Promise.all([
    tx.invoice.findUnique({ where: { documentId }, select: { number: true } }),
    tx.receipt.findUnique({ where: { documentId }, select: { number: true } }),
    tx.creditNote.findUnique({ where: { documentId }, select: { number: true } }),
  ]);
  const owner = inv?.number ?? rcpt?.number ?? cn?.number;
  if (owner) throw new AppError("CONFLICT", `This document is the financial record ${owner} and cannot be edited, shared again or archived here.`);
  const [cr, doc] = await Promise.all([tx.changeRequest.findUnique({ where: { documentId }, select: { reference: true } }), tx.document.findUnique({ where: { id: documentId }, select: { type: true } })]);
  if (cr) throw new AppError("CONFLICT", `This document belongs to change request ${cr.reference} and cannot be edited here.`);
  if (doc?.type === "DELIVERABLE_APPROVAL") throw new AppError("CONFLICT", "This is a client approval record and cannot be edited, shared again or archived.");
  const sig = await tx.signatureRequest.findFirst({ where: { documentId, status: { in: ["PENDING", "COMPLETED"] } }, select: { reference: true, status: true } });
  if (sig) throw new AppError("CONFLICT", sig.status === "PENDING" ? `This document is out for signature (${sig.reference}). Cancel that request before changing it.` : `This document is signed (${sig.reference}) and cannot change. Create a new document for changes.`);
}

/** Saves edited text as a new version (the old one stays, with its PDF). */
export async function saveDocumentVersion(actor: Actor | null, documentId: string, raw: unknown) {
  assertAdmin(actor);
  const { body } = parse(z.object({ body: z.string().trim().min(10, "The document is empty.").max(MAX_BODY) }), raw);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; client_id: string }[]>`SELECT status, client_id FROM documents WHERE id = ${documentId} FOR UPDATE`;
    const d = rows[0];
    if (!d) throw notFound("Document");
    if (d.status === "ARCHIVED") throw new AppError("CONFLICT", "This document is archived.");
    await assertNotOfferDocument(tx, documentId);
    const latest = await tx.documentVersion.findFirstOrThrow({ where: { documentId }, orderBy: { version: "desc" }, select: { version: true, body: true, data: true, templateVersionId: true } });
    if (latest.body === body) throw new AppError("INVALID", "Nothing changed since the current version.");
    const v = await tx.documentVersion.create({
      data: { documentId, version: latest.version + 1, body, data: latest.data as Prisma.InputJsonValue, templateVersionId: latest.templateVersionId, createdById: actor.userId },
      select: { id: true },
    });
    await enqueueJob(tx, { type: "document.render", payload: { versionId: v.id }, dedupeKey: `document.render:${v.id}` });
    await audit(actor, { action: "document.version.created", entityType: "Document", entityId: documentId, clientId: d.client_id, details: { version: latest.version + 1 } }, tx);
  });
}

/** Shares the latest rendered version with the client: visible in the portal, emailed to active contacts. */
export async function shareDocument(actor: Actor | null, documentId: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM documents WHERE id = ${documentId} FOR UPDATE`;
    if (!rows[0]) throw notFound("Document");
    await assertNotOfferDocument(tx, documentId);
    const d = await tx.document.findUniqueOrThrow({ where: { id: documentId }, select: { id: true, reference: true, title: true, status: true, clientId: true, sharedVersion: true } });
    if (d.status === "ARCHIVED") throw new AppError("CONFLICT", "This document is archived.");
    const latest = await tx.documentVersion.findFirstOrThrow({ where: { documentId }, orderBy: { version: "desc" }, select: { version: true, pdfStatus: true } });
    if (latest.pdfStatus !== "READY") throw new AppError("CONFLICT", "The PDF for the latest version is not ready yet. Refresh in a few seconds.");
    if (d.sharedVersion === latest.version) throw new AppError("CONFLICT", "This version is already shared.");
    await tx.document.update({ where: { id: documentId }, data: { status: "ISSUED", sharedAt: new Date(), sharedVersion: latest.version } });
    await audit(actor, { action: "document.shared", entityType: "Document", entityId: documentId, clientId: d.clientId, details: { version: latest.version } }, tx);
    const contacts = await tx.clientContact.findMany({ where: { clientId: d.clientId, status: "ACTIVE", userId: { not: null } }, select: { id: true, name: true, email: true, userId: true } });
    for (const c of contacts) {
      const key = `document-shared:${d.id}:${latest.version}:${c.id}`;
      await tx.notification.create({ data: { userId: c.userId!, kind: "document.shared", title: d.title, body: `${d.reference} is ready to view`, href: "/portal/documents", dedupeKey: key } });
      await queueEmail(tx, { template: "document.shared", to: c.email, clientId: d.clientId, dedupeKey: key, data: { name: c.name, title: d.title, reference: d.reference, url: `${env.PORTAL_URL}/portal/documents` } });
    }
  });
}

export async function archiveDocument(actor: Actor | null, documentId: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const d = await tx.document.findUnique({ where: { id: documentId }, select: { clientId: true, status: true } });
    if (!d) throw notFound("Document");
    if (d.status === "ARCHIVED") return;
    await assertNotOfferDocument(tx, documentId);
    await tx.document.update({ where: { id: documentId }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    await audit(actor, { action: "document.archived", entityType: "Document", entityId: documentId, clientId: d.clientId }, tx);
  });
}

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  type: z.enum(documentTypes).optional(),
  status: z.enum(["DRAFT", "ISSUED", "ARCHIVED"]).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export async function listDocuments(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { q, type, status, page } = parse(listSchema, raw);
  const where: Prisma.DocumentWhereInput = {
    ...(status ? { status } : { status: { not: "ARCHIVED" } }),
    ...(type ? { type } : {}),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { reference: { contains: q, mode: "insensitive" } }, { client: { companyName: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.document.count({ where }),
    db.document.findMany({
      where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * 20, take: 20,
      select: { id: true, reference: true, title: true, type: true, status: true, sharedVersion: true, updatedAt: true, client: { select: { companyName: true } }, versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, pdfStatus: true } } },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 20)) };
}

export async function getDocumentForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const d = await db.document.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true } },
      project: { select: { id: true, name: true, reference: true } },
      meeting: { select: { id: true, title: true, reference: true } },
      versions: { orderBy: { version: "desc" }, select: { id: true, version: true, body: true, data: true, pdfStatus: true, pdfError: true, pageCount: true, createdAt: true, file: { select: { sizeBytes: true, sha256: true } }, templateVersion: { select: { version: true, template: { select: { name: true } } } } } },
      offer: { select: { id: true, reference: true } },
      signatureRequests: { orderBy: { createdAt: "desc" }, select: { id: true, reference: true, status: true } },
    },
  });
  if (!d) throw notFound("Document");
  const timeline = await db.auditLog.findMany({ where: { entityType: "Document", entityId: id }, orderBy: { at: "desc" }, take: 20, select: { id: true, at: true, action: true, details: true } });
  return { document: d, timeline };
}

/** Documents shared with the client. Drafts, archived documents and unshared versions never appear. */
export async function listOwnDocuments(actor: ClientActor) {
  const docs = await db.document.findMany({
    where: { clientId: actor.clientId, sharedVersion: { not: null }, status: "ISSUED" },
    orderBy: { sharedAt: "desc" },
    select: { id: true, reference: true, title: true, type: true, sharedAt: true, sharedVersion: true, versions: { select: { id: true, version: true, pageCount: true, file: { select: { sizeBytes: true } } } } },
  });
  return docs.map(({ versions, ...d }) => ({ ...d, shared: versions.find((v) => v.version === d.sharedVersion) ?? null }));
}

/**
 * Authorizes and returns a PDF. Admins may download any rendered version; a client only the
 * shared version of their own issued documents. Anything else is "not found".
 */
export async function getPdfForDownload(actor: Actor | null, versionId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const v = await db.documentVersion.findUnique({
    where: { id: versionId },
    select: { version: true, fileId: true, data: true, document: { select: { id: true, reference: true, clientId: true, status: true, sharedVersion: true } } },
  });
  if (!v || !v.fileId) throw notFound("Document");
  if (actor.role === "CLIENT") {
    const d = v.document;
    if (d.clientId !== actor.clientId || d.status !== "ISSUED" || d.sharedVersion !== v.version) throw notFound("Document");
  }
  const f = await readFile(v.fileId);
  if (!f) throw notFound("Document");
  await audit(actor, { action: "document.downloaded", entityType: "Document", entityId: v.document.id, clientId: v.document.clientId, details: { version: v.version } });
  const offer = (v.data ?? {}) as { offer?: string; version?: number; ref?: string };
  return { ...f, filename: offer.ref ? `${fileSafe(offer.ref)}.pdf` : offer.offer ? `${offer.offer}-v${offer.version ?? v.version}.pdf` : `${v.document.reference}-v${v.version}.pdf` };
}

/* ─── Rendering job ───────────────────────────────────────────────────────── */

export async function renderDocumentVersion(versionId: string) {
  const claimed = await db.documentVersion.updateMany({ where: { id: versionId, pdfStatus: { in: ["PENDING", "FAILED"] }, fileId: null }, data: { pdfStatus: "RENDERING", pdfError: null } });
  if (!claimed.count) return; // already rendered or rendering
  const v = await db.documentVersion.findUniqueOrThrow({
    where: { id: versionId },
    select: { version: true, body: true, data: true, document: { select: { id: true, reference: true, title: true, type: true, status: true, clientId: true, client: { select: { companyName: true } }, project: { select: { name: true } } } } },
  });
  const d = v.document;
  try {
    const { renderPdf } = await import("../pdf/render");
    const { documentHtml } = await import("../pdf/layout");
    const { putFile } = await import("../storage");
    const data = (v.data ?? {}) as { issuedOn?: string; offer?: string; version?: number; validUntil?: string; total?: string; ref?: string; typeLabel?: string; meta?: [string, string][] };
    const issued = data.issuedOn;
    // Proposals and quotations carry their own reference and version; invoices, receipts and credit
    // notes their own number and header details. Those are what the client knows them by.
    const ref = data.ref ?? data.offer ?? d.reference;
    const ver = data.offer && data.version ? data.version : v.version;
    const typeLabel = data.typeLabel ?? documentTypeLabel[d.type as DocumentTypeValue];
    const html = documentHtml({
      typeLabel,
      title: d.title,
      reference: ref,
      meta: data.meta
        ? data.meta
        : data.offer
        ? [["Reference", `${ref} · v${ver}`], ["Client", d.client.companyName], ["Date", fmtDate(issued ? new Date(issued) : new Date())], ["Valid until", data.validUntil ? fmtDate(new Date(data.validUntil)) : "As stated"], ...(data.total ? [["Total", data.total] as [string, string]] : [])]
        : [["Reference", `${ref} · v${ver}`], ["Client", d.client.companyName], ["Project", d.project?.name ?? "General"], ["Date", fmtDate(issued ? new Date(issued) : new Date())]],
      bodyHtml: renderMarkup(v.body),
    });
    const label = data.ref ? ref : `${ref} v${ver}`;
    const pdf = await renderPdf(html, { title: d.title, subject: `${typeLabel} ${ref}`, keywords: [ref, "Works Beyond"], footer: `Works Beyond · ${label} · Confidential` });
    await db.$transaction(async (tx) => {
      const f = await putFile(tx, { bytes: pdf.bytes, filename: `${fileSafe(label)}.pdf`, contentType: "application/pdf", clientId: d.clientId, prefix: `documents/${d.id}` });
      await tx.documentVersion.update({ where: { id: versionId }, data: { pdfStatus: "READY", fileId: f.id, pageCount: pdf.pages } });
    });
  } catch (err) {
    await db.documentVersion.update({ where: { id: versionId }, data: { pdfStatus: "FAILED", pdfError: (err instanceof Error ? err.message : "render failed").slice(0, 500) } });
    throw err; // the job retries with backoff
  }
}

/** Admin action: try a failed render again now. */
export async function retryRender(actor: Actor | null, versionId: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const v = await tx.documentVersion.findUnique({ where: { id: versionId }, select: { pdfStatus: true } });
    if (!v) throw notFound("Version");
    if (v.pdfStatus !== "FAILED") return;
    await enqueueJob(tx, { type: "document.render", payload: { versionId }, dedupeKey: `document.render:${versionId}:retry:${Date.now()}` });
  });
}

/**
 * For records that generate their own document (proposals, quotations): adds a version with the
 * given text, shares it with the client at once, and queues its PDF. Call inside the caller's transaction.
 */
export async function appendSystemDocumentVersion(
  tx: Tx,
  input: { documentId: string | null; type: DocumentTypeValue; title: string; clientId: string; projectId: string | null; body: string; data: Prisma.InputJsonValue; actorId: string | null },
) {
  let documentId = input.documentId;
  let version = 1;
  if (documentId) {
    await tx.$queryRaw`SELECT id FROM documents WHERE id = ${documentId} FOR UPDATE`;
    const latest = await tx.documentVersion.findFirst({ where: { documentId }, orderBy: { version: "desc" }, select: { version: true } });
    version = (latest?.version ?? 0) + 1;
  } else {
    const reference = formatRef("WB-D", await nextNumber(tx, "document"));
    documentId = (await tx.document.create({ data: { reference, type: input.type, title: input.title, clientId: input.clientId, projectId: input.projectId, createdById: input.actorId }, select: { id: true } })).id;
  }
  const v = await tx.documentVersion.create({ data: { documentId, version, body: input.body, data: input.data, createdById: input.actorId }, select: { id: true } });
  await tx.document.update({ where: { id: documentId }, data: { title: input.title, status: "ISSUED", sharedAt: new Date(), sharedVersion: version } });
  await enqueueJob(tx, { type: "document.render", payload: { versionId: v.id }, dedupeKey: `document.render:${v.id}` });
  return { documentId, documentVersionId: v.id };
}
