import "server-only";
import { queueStartCheck } from "../projects/automation";
import { createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { nextNumber, formatRef } from "../numbering";
import { queueEmail } from "../email/send";
import { enqueueJob } from "../jobs/queue";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type AdminActor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { putFile } from "../storage";
import { documentTypeLabel, type DocumentTypeValue } from "../documents/types";
import { checkSignaturePng } from "./image";
import { CONSENT_VERSION, TYPED_NAME, consentText, normaliseStrokes, typedStyle } from "./shared";

const CODE_MINUTES = 10;
const CODE_ATTEMPTS = 5;
const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const fmt = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(d);
/** Unambiguous base32 (no 0/O/1/I), 20 characters: about 100 bits. */
function verificationCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const b = randomBytes(20);
  return Array.from(b, (x) => alphabet[x % 32]).join("");
}
export const maskEmail = (e: string) => e.replace(/^(.)(.*)(.@.*)$/, (_, a: string, mid: string, b: string) => a + "•".repeat(Math.min(6, mid.length)) + b);
const label = (type: string) => documentTypeLabel[type as DocumentTypeValue]?.toLowerCase() ?? "document";

/* ─── Admin: create, cancel, read ─────────────────────────────────────────── */

const createSchema = z.object({
  documentId: z.string().min(1).max(40),
  contactIds: z.array(z.string().max(40)).max(10).default([]),
  includeWorksBeyond: z.boolean().default(false),
  requireEmailCode: z.boolean().default(true),
  askEffectiveDate: z.boolean().default(false),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")).transform((v) => (v ? new Date(`${v}T00:00:00Z`) : undefined)),
  message: optionalText(2000),
});

export async function createSignatureRequest(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(createSchema, raw);
  if (!input.contactIds.length) throw new AppError("INVALID", "Choose at least one person to sign for the client.", { contactIds: "Choose at least one signer." });
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM documents WHERE id = ${input.documentId} FOR UPDATE`;
    const d = await tx.document.findUnique({
      where: { id: input.documentId },
      select: { id: true, reference: true, title: true, type: true, status: true, clientId: true, sharedVersion: true, offer: { select: { id: true } }, client: { select: { status: true, companyName: true } } },
    });
    if (!d) throw notFound("Document");
    if (d.offer) throw new AppError("CONFLICT", "Proposals and quotations are accepted in the portal, not signed here.");
    if (d.client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    if (d.status !== "ISSUED" || !d.sharedVersion) throw new AppError("CONFLICT", "Share the document with the client before asking them to sign it.");
    const latest = await tx.documentVersion.findFirstOrThrow({ where: { documentId: d.id }, orderBy: { version: "desc" }, select: { id: true, version: true, pdfStatus: true, file: { select: { sha256: true } } } });
    if (latest.version !== d.sharedVersion) throw new AppError("CONFLICT", "The latest version is not shared yet. Share it, or remove the unshared draft, before requesting signatures.");
    if (latest.pdfStatus !== "READY" || !latest.file || !latest.file.sha256) throw new AppError("CONFLICT", "The PDF is still being made. Try again in a moment.");
    const open = await tx.signatureRequest.findFirst({ where: { documentId: d.id, status: { in: ["PENDING", "COMPLETED"] } }, select: { reference: true, status: true } });
    if (open) throw new AppError("CONFLICT", open.status === "PENDING" ? `${open.reference} is already waiting for signatures on this document.` : `This document is already signed (${open.reference}). Create a new version for changes.`);

    const contacts = await tx.clientContact.findMany({ where: { id: { in: input.contactIds }, clientId: d.clientId, status: { not: "DISABLED" } }, select: { id: true, userId: true, name: true, email: true, designation: true } });
    if (contacts.length !== new Set(input.contactIds).size) throw new AppError("INVALID", "Every signer must be a contact of this client who is not turned off.", { contactIds: "Choose this client's contacts." });
    const me = await tx.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { name: true, email: true } });

    const reference = formatRef("WB-S", await nextNumber(tx, "signature"));
    const req = await tx.signatureRequest.create({
      data: {
        reference, documentId: d.id, documentVersionId: latest.id, documentSha256: latest.file.sha256, clientId: d.clientId,
        message: input.message, requireEmailCode: input.requireEmailCode, askEffectiveDate: input.askEffectiveDate, dueDate: input.dueDate,
        verificationCode: verificationCode(), createdById: actor.userId,
        signatories: {
          create: [
            ...contacts.map((c, i) => ({ sortOrder: i, kind: "CLIENT" as const, contactId: c.id, userId: c.userId, name: c.name, email: c.email, designation: c.designation })),
            ...(input.includeWorksBeyond ? [{ sortOrder: 100, kind: "WORKS_BEYOND" as const, userId: actor.userId, name: me.name, email: me.email, designation: "Works Beyond" }] : []),
          ],
        },
      },
      select: { id: true, reference: true },
    });
    for (const c of contacts) {
      const key = `sign-request:${req.id}:${c.id}`;
      if (c.userId) await tx.notification.create({ data: { userId: c.userId, kind: "signature.request", title: `Please sign: ${d.title}`, body: `${reference} is waiting for your signature`, href: `/portal/signatures/${req.id}`, dedupeKey: key } });
      await queueEmail(tx, { template: "signature.request", to: c.email, clientId: d.clientId, dedupeKey: key, data: { name: c.name, title: d.title, kind: documentTypeLabel[d.type as DocumentTypeValue] ?? "Document", reference, message: input.message ?? null, due: input.dueDate ? fmt(input.dueDate) : null, url: `${env.PORTAL_URL}/portal/signatures/${req.id}` } });
    }
    await enqueueJob(tx, { type: "signature.remind", payload: { requestId: req.id }, runAt: new Date(Date.now() + 3 * 86_400_000), dedupeKey: `signature.remind:${req.id}` });
    await audit(actor, { action: "signature.requested", entityType: "SignatureRequest", entityId: req.id, clientId: d.clientId, details: { reference, document: d.reference, version: latest.version, sha256: latest.file.sha256, signers: contacts.length + (input.includeWorksBeyond ? 1 : 0) } }, tx);
    await audit(actor, { action: "document.signature.requested", entityType: "Document", entityId: d.id, clientId: d.clientId, details: { reference } }, tx);
    return req;
  });
}

export async function cancelSignatureRequest(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, "Say why, for the signers.").max(500) }), raw);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM signature_requests WHERE id = ${id} FOR UPDATE`;
    if (!rows[0]) throw notFound("Signature request");
    const r = await tx.signatureRequest.findUniqueOrThrow({ where: { id }, select: { status: true, reference: true, clientId: true, document: { select: { title: true } }, signatories: { where: { kind: "CLIENT" }, select: { id: true, userId: true, name: true, email: true } } } });
    if (r.status !== "PENDING") throw new AppError("CONFLICT", r.status === "COMPLETED" ? "A completed signature cannot be cancelled. Issue a new version instead." : "This request is already closed.");
    await tx.signatureRequest.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason } });
    for (const s of r.signatories) {
      if (s.userId) await tx.notification.create({ data: { userId: s.userId, kind: "signature.cancelled", title: `Signature no longer needed: ${r.document.title}`, body: reason.slice(0, 140), href: `/portal/signatures/${id}` } });
      await queueEmail(tx, { template: "signature.cancelled", to: s.email, clientId: r.clientId, dedupeKey: `sign-cancel:${id}:${s.id}`, data: { name: s.name, title: r.document.title, reference: r.reference, reason } });
    }
    await audit(actor, { action: "signature.cancelled", entityType: "SignatureRequest", entityId: id, clientId: r.clientId, details: { reason } }, tx);
  });
}

export async function listSignatureRequests(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { status, page } = parse(z.object({ status: z.enum(["PENDING", "COMPLETED", "DECLINED", "CANCELLED"]).optional(), page: z.coerce.number().int().min(1).max(10_000).default(1) }), raw);
  const where: Prisma.SignatureRequestWhereInput = status ? { status } : {};
  const [total, rows] = await Promise.all([
    db.signatureRequest.count({ where }),
    db.signatureRequest.findMany({
      where, orderBy: { createdAt: "desc" }, skip: (page - 1) * 20, take: 20,
      select: { id: true, reference: true, status: true, pdfStatus: true, createdAt: true, completedAt: true, dueDate: true, document: { select: { title: true, reference: true, type: true, client: { select: { companyName: true } } } }, signatories: { select: { status: true } } },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 20)) };
}

export async function getSignatureRequestForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.signatureRequest.findUnique({
    where: { id },
    include: {
      document: { select: { id: true, reference: true, title: true, type: true, client: { select: { id: true, companyName: true } } } },
      documentVersion: { select: { id: true, version: true } },
      signatories: { orderBy: { sortOrder: "asc" }, include: { record: { select: { id: true, method: true, legalName: true, designation: true, typedStyle: true, strokes: true, imageFileId: true, signedAt: true, effectiveDate: true, emailVerifiedAt: true, verifiedEmail: true, ip: true, consentVersion: true } } } },
    },
  });
  if (!r) throw notFound("Signature request");
  const timeline = await db.auditLog.findMany({ where: { entityType: "SignatureRequest", entityId: id }, orderBy: { at: "desc" }, take: 40, select: { id: true, at: true, action: true, details: true } });
  return { request: r, timeline };
}

/** The document and its client's contacts, for the request form. */
export async function signingOptions(actor: Actor | null, documentId: string) {
  assertAdmin(actor);
  const d = await db.document.findUnique({
    where: { id: documentId },
    select: {
      id: true, reference: true, title: true, type: true, status: true, sharedVersion: true, clientId: true,
      offer: { select: { id: true } },
      client: { select: { companyName: true, contacts: { where: { status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }], select: { id: true, name: true, email: true, designation: true, status: true, userId: true, isPrimary: true } } } },
      versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, pdfStatus: true, templateVersion: { select: { template: { select: { legalReviewedAt: true } } } } } },
      signatureRequests: { where: { status: { in: ["PENDING", "COMPLETED"] } }, select: { id: true, reference: true, status: true } },
    },
  });
  if (!d) throw notFound("Document");
  return d;
}

/* ─── Signers (clients, and Works Beyond for countersigning) ─────────────── */

/** The signer's own row. A client must still be an active contact of the request's client. */
async function ownSignatory(tx: Tx | typeof db, actor: Actor, requestId: string) {
  const s = await tx.signatory.findFirst({
    where: actor.role === "CLIENT"
      ? { requestId, kind: "CLIENT", contactId: actor.contactId, request: { clientId: actor.clientId }, contact: { status: { not: "DISABLED" } } }
      : { requestId, userId: actor.userId, kind: "WORKS_BEYOND" },
    include: { request: { include: { document: { select: { id: true, reference: true, title: true, type: true } }, documentVersion: { select: { id: true, version: true, body: true, pageCount: true, fileId: true } } } }, record: { select: { method: true, legalName: true, signedAt: true, effectiveDate: true } } },
  });
  if (!s) throw notFound("Signature request");
  return s;
}

/** What a signer sees. Marks the request viewed the first time. */
export async function getSigningSession(actor: Actor | null, requestId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const s = await ownSignatory(db, actor, requestId);
  if (!s.viewedAt) {
    const r = await db.signatory.updateMany({ where: { id: s.id, viewedAt: null }, data: { viewedAt: new Date() } });
    if (r.count) await audit(actor, { action: "signature.viewed", entityType: "SignatureRequest", entityId: requestId, clientId: s.request.clientId, details: { signer: s.name } });
  }
  const others = await db.signatory.findMany({ where: { requestId }, orderBy: { sortOrder: "asc" }, select: { name: true, kind: true, status: true, designation: true } });
  return {
    signatory: { id: s.id, name: s.name, email: s.email, maskedEmail: maskEmail(s.email), designation: s.designation, status: s.status, kind: s.kind, record: s.record },
    request: { id: s.request.id, reference: s.request.reference, status: s.request.status, pdfStatus: s.request.pdfStatus, message: s.request.message, askEffectiveDate: s.request.askEffectiveDate && s.kind === "CLIENT", requireCode: s.request.requireEmailCode && s.kind === "CLIENT", dueDate: s.request.dueDate, documentSha256: s.request.documentSha256, cancelReason: s.request.cancelReason, signedFileId: s.request.signedFileId },
    document: { ...s.request.document, label: label(s.request.document.type), version: s.request.documentVersion.version, versionId: s.request.documentVersion.id, fileId: s.request.documentVersion.fileId, body: s.request.documentVersion.body, pageCount: s.request.documentVersion.pageCount },
    consent: { text: consentText(label(s.request.document.type)), version: CONSENT_VERSION },
    others,
  };
}

export async function listOwnSignatures(actor: Actor & { role: "CLIENT" }) {
  return db.signatory.findMany({
    where: { contactId: actor.contactId, kind: "CLIENT", request: { clientId: actor.clientId } },
    orderBy: { createdAt: "desc" },
    select: { id: true, status: true, request: { select: { id: true, reference: true, status: true, pdfStatus: true, dueDate: true, createdAt: true, completedAt: true, document: { select: { title: true, type: true } } } } },
  });
}

/**
 * Starts one signing attempt: a single use nonce, plus a 6 digit code emailed to the signer's verified
 * address when the request needs it. At most 5 attempts in 15 minutes.
 */
export async function startSigning(actor: Actor | null, requestId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  return db.$transaction(async (tx) => {
    const s = await ownSignatory(tx, actor, requestId);
    if (s.request.status !== "PENDING" || s.status !== "PENDING") throw new AppError("CONFLICT", "This request is no longer waiting for your signature.");
    const recent = await tx.signingChallenge.count({ where: { signatoryId: s.id, createdAt: { gt: new Date(Date.now() - 15 * 60_000) } } });
    if (recent >= 5) throw new AppError("RATE_LIMITED", "Too many codes requested. Please wait 15 minutes.");
    const needsCode = s.request.requireEmailCode && s.kind === "CLIENT";
    const code = needsCode ? String(randomInt(0, 1_000_000)).padStart(6, "0") : null;
    const ch = await tx.signingChallenge.create({ data: { signatoryId: s.id, codeHash: code ? sha256(`${s.id}:${code}`) : null, expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) }, select: { id: true } });
    if (code) {
      await queueEmail(tx, { template: "signature.code", to: s.email, clientId: s.request.clientId, dedupeKey: `sign-code:${ch.id}`, data: { name: s.name, code, title: s.request.document.title, minutes: CODE_MINUTES } });
      await audit(actor, { action: "signature.code.sent", entityType: "SignatureRequest", entityId: requestId, clientId: s.request.clientId, details: { signer: s.name } }, tx);
    }
    return { challengeId: ch.id, emailed: !!code, maskedEmail: maskEmail(s.email) };
  });
}

const signSchema = z.object({
  challengeId: z.string().min(1).max(40),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6 digit code from your email.").optional().or(z.literal("")),
  method: z.enum(["TYPED", "DRAWN", "UPLOADED"]),
  legalName: z.string().trim().min(2, "Enter your full legal name.").max(80, "Use at most 80 characters."),
  designation: optionalText(120),
  typedStyle: z.string().max(20).optional(),
  strokes: z.string().max(400_000).optional(),
  image: z.string().max(1_000_000).optional(),
  effectiveDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().or(z.literal("")),
  consent: z.literal("on", { message: "Tick the box to agree to sign electronically." }),
  consentVersion: z.string().max(40),
});

export async function signDocument(actor: Actor | null, requestId: string, raw: unknown, meta: { ip: string | null; userAgent: string | null }) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const input = parse(signSchema, raw);
  if (input.consentVersion !== CONSENT_VERSION) throw new AppError("CONFLICT", "The consent wording changed. Reload the page and review it again.");

  // Validate the signature itself before touching the code, so a typo does not burn an attempt.
  let typed: string | null = null;
  let strokes: ReturnType<typeof normaliseStrokes> | null = null;
  let png: Uint8Array | null = null;
  try {
    if (input.method === "TYPED") {
      if (!TYPED_NAME.test(input.legalName)) throw new Error("Typed signatures support Latin letters only. Draw or upload your signature instead.");
      const st = typedStyle(input.typedStyle ?? "");
      if (!st) throw new Error("Choose a signature style.");
      typed = st.key;
    } else if (input.method === "DRAWN") {
      strokes = normaliseStrokes(JSON.parse(input.strokes || "null"));
    } else {
      png = checkSignaturePng(input.image ?? "").bytes;
    }
  } catch (e) {
    throw new AppError("INVALID", e instanceof Error ? e.message : "Check your signature.", { signature: e instanceof Error ? e.message : "Check your signature." });
  }

  const s0 = await ownSignatory(db, actor, requestId);
  const needsCode = s0.request.requireEmailCode && s0.kind === "CLIENT";
  let effectiveDate: Date | null = null;
  // The effective date is the client's choice; Works Beyond countersigns without one.
  if (s0.request.askEffectiveDate && s0.kind === "CLIENT") {
    if (!input.effectiveDate) throw new AppError("INVALID", "Choose the effective date.", { effectiveDate: "Choose the effective date." });
    effectiveDate = new Date(`${input.effectiveDate}T00:00:00Z`);
    const days = (effectiveDate.getTime() - Date.now()) / 86_400_000;
    if (Number.isNaN(days) || days < -366 || days > 366) throw new AppError("INVALID", "Choose an effective date within a year of today.", { effectiveDate: "Choose a date within a year of today." });
  }

  // Check the code in its own statement, so a wrong guess is counted even though signing stops.
  const tried = await db.$queryRaw<{ code_hash: string | null; attempts: number }[]>`
    UPDATE signing_challenges SET attempts = attempts + 1
    WHERE id = ${input.challengeId} AND signatory_id = ${s0.id} AND used_at IS NULL AND expires_at > now() AND attempts < ${CODE_ATTEMPTS}
    RETURNING code_hash, attempts`;
  const ch = tried[0];
  if (!ch) throw new AppError("CONFLICT", needsCode ? "That code has expired or was used. Request a new one." : "This signing step expired. Start again.", needsCode ? { code: "Request a new code." } : undefined);
  if (needsCode) {
    if (!ch.code_hash || !input.code) throw new AppError("INVALID", "Enter the 6 digit code from your email.", { code: "Enter the code from your email." });
    const ok = timingSafeEqual(Buffer.from(sha256(`${s0.id}:${input.code}`)), Buffer.from(ch.code_hash));
    if (!ok) throw new AppError("INVALID", ch.attempts >= CODE_ATTEMPTS ? "Too many wrong codes. Request a new one." : "That code is not right. Check the latest email.", { code: "That code is not right." });
  }

  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM signature_requests WHERE id = ${requestId} FOR UPDATE`;
    const s = await ownSignatory(tx, actor, requestId);
    if (s.request.status !== "PENDING") throw new AppError("CONFLICT", "This request is no longer open.");
    if (s.status !== "PENDING") throw new AppError("CONFLICT", "You have already answered this request.");
    // The nonce is used exactly once: a replayed or duplicated submission stops here.
    const used = await tx.signingChallenge.updateMany({ where: { id: input.challengeId, signatoryId: s.id, usedAt: null }, data: { usedAt: new Date() } });
    if (!used.count) throw new AppError("CONFLICT", "This signing step was already used. Start again.");
    const file = await tx.documentVersion.findUniqueOrThrow({ where: { id: s.request.documentVersionId }, select: { file: { select: { sha256: true } } } });
    if (file.file?.sha256 !== s.request.documentSha256) throw new AppError("CONFLICT", "The document no longer matches what was sent for signature. Contact Works Beyond.");

    const image = png ? await putFile(tx, { bytes: png, filename: `signature-${s.id}.png`, contentType: "image/png", clientId: s.request.clientId, prefix: `signatures/${requestId}` }) : null;
    const now = new Date();
    await tx.signatureRecord.create({
      data: {
        signatoryId: s.id, method: input.method, legalName: input.legalName, designation: input.designation ?? null, typedStyle: typed,
        strokes: strokes ?? undefined, imageFileId: image?.id ?? null,
        consentText: consentText(label(s.request.document.type)), consentVersion: CONSENT_VERSION, effectiveDate,
        emailVerifiedAt: needsCode ? now : null, verifiedEmail: s.email, documentSha256: s.request.documentSha256,
        ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) ?? null,
      },
    });
    await tx.signatory.update({ where: { id: s.id }, data: { status: "SIGNED", respondedAt: now, designation: input.designation ?? s.designation } });
    const pending = await tx.signatory.count({ where: { requestId, status: { not: "SIGNED" } } });
    if (!pending) {
      await tx.signatureRequest.update({ where: { id: requestId }, data: { status: "COMPLETED", completedAt: now, pdfStatus: "RENDERING" } });
      await enqueueJob(tx, { type: "signature.finalize", payload: { requestId }, dedupeKey: `signature.finalize:${requestId}` });
      const d = await tx.signatureRequest.findUniqueOrThrow({ where: { id: requestId }, select: { document: { select: { projectId: true } } } });
      await queueStartCheck(tx, d.document.projectId, `signed:${requestId}`);
    }
    await audit(actor, { action: "signature.signed", entityType: "SignatureRequest", entityId: requestId, clientId: s.request.clientId, details: { signer: input.legalName, method: input.method, emailVerified: needsCode, sha256: s.request.documentSha256 } }, tx);
    if (!pending) await audit(actor, { action: "signature.completed", entityType: "SignatureRequest", entityId: requestId, clientId: s.request.clientId }, tx);
    if (s.kind === "CLIENT") await notifyAdmins(tx, { requestId, reference: s.request.reference, title: s.request.document.title, clientId: s.request.clientId, what: pending ? "signed" : "signed, and all signatures are in for", by: input.legalName, note: null });
    return { completed: !pending };
  });
}

export async function declineSigning(actor: Actor | null, requestId: string, raw: unknown) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const { reason } = parse(z.object({ reason: z.string().trim().min(3, "Tell us briefly why, so we can fix it.").max(2000) }), raw);
  await db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM signature_requests WHERE id = ${requestId} FOR UPDATE`;
    const s = await ownSignatory(tx, actor, requestId);
    if (s.request.status !== "PENDING" || s.status !== "PENDING") throw new AppError("CONFLICT", "This request is no longer waiting for you.");
    await tx.signatory.update({ where: { id: s.id }, data: { status: "DECLINED", declineReason: reason, respondedAt: new Date() } });
    await tx.signatureRequest.update({ where: { id: requestId }, data: { status: "DECLINED" } });
    await audit(actor, { action: "signature.declined", entityType: "SignatureRequest", entityId: requestId, clientId: s.request.clientId, details: { signer: s.name } }, tx);
    await notifyAdmins(tx, { requestId, reference: s.request.reference, title: s.request.document.title, clientId: s.request.clientId, what: "declined to sign", by: s.name, note: reason });
  });
}

async function notifyAdmins(tx: Tx, n: { requestId: string; reference: string; title: string; clientId: string; what: string; by: string; note: string | null }) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  for (const a of admins) await tx.notification.create({ data: { userId: a.id, kind: "signature.response", title: `${n.by} ${n.what} ${n.reference}`, body: n.note?.slice(0, 140) ?? n.title, href: `/admin/signatures/${n.requestId}` } });
  if (env.ADMIN_NOTIFICATION_EMAIL) {
    await queueEmail(tx, { template: "admin.signature-response", to: env.ADMIN_NOTIFICATION_EMAIL, clientId: n.clientId, dedupeKey: `sign-admin:${n.requestId}:${n.by}:${n.what}`, data: { reference: n.reference, title: n.title, what: n.what, by: n.by, note: n.note, url: `${env.PORTAL_URL}/admin/signatures/${n.requestId}` } });
  }
}

/* ─── Jobs: reminder and the signed PDF ───────────────────────────────────── */

export async function remindSigners(requestId: string) {
  await db.$transaction(async (tx) => {
    const r = await tx.signatureRequest.findUnique({ where: { id: requestId }, select: { status: true, reference: true, clientId: true, document: { select: { title: true } }, signatories: { where: { status: "PENDING", kind: "CLIENT" }, select: { id: true, name: true, email: true, userId: true } } } });
    if (!r || r.status !== "PENDING") return;
    for (const s of r.signatories) {
      await queueEmail(tx, { template: "signature.reminder", to: s.email, clientId: r.clientId, dedupeKey: `sign-remind:${requestId}:${s.id}`, data: { name: s.name, title: r.document.title, reference: r.reference, url: `${env.PORTAL_URL}/portal/signatures/${requestId}` } });
    }
  });
}

/** Builds the signed PDF once all have signed: the original pages, each stamped, plus a signature certificate. */
export async function finalizeSignedPdf(requestId: string) {
  const { buildSignedPdf } = await import("./pdf");
  const r = await db.signatureRequest.findUniqueOrThrow({ where: { id: requestId }, select: { status: true, signedFileId: true } });
  if (r.status !== "COMPLETED" || r.signedFileId) return; // idempotent
  try {
    const out = await buildSignedPdf(requestId);
    await db.$transaction(async (tx) => {
      const req = await tx.signatureRequest.findUniqueOrThrow({ where: { id: requestId }, select: { signedFileId: true, reference: true, clientId: true, document: { select: { id: true, title: true } }, signatories: { select: { id: true, name: true, email: true, userId: true, kind: true } } } });
      if (req.signedFileId) return;
      const f = await putFile(tx, { bytes: out.bytes, filename: `${req.reference}-signed.pdf`, contentType: "application/pdf", clientId: req.clientId, prefix: `signed/${requestId}` });
      await tx.signatureRequest.update({ where: { id: requestId }, data: { signedFileId: f.id, signedSha256: f.sha256, pdfStatus: "READY", pdfError: null } });
      for (const s of req.signatories) {
        const href = s.kind === "CLIENT" ? `/portal/signatures/${requestId}` : `/admin/signatures/${requestId}`;
        if (s.userId) await tx.notification.create({ data: { userId: s.userId, kind: "signature.completed", title: `Signed: ${req.document.title}`, body: `${req.reference} is complete. Download the signed copy.`, href, dedupeKey: `sign-done:${requestId}:${s.id}` } });
        await queueEmail(tx, { template: "signature.completed", to: s.email, clientId: req.clientId, dedupeKey: `sign-done:${requestId}:${s.id}`, data: { name: s.name, title: req.document.title, reference: req.reference, url: `${env.PORTAL_URL}${href}` } });
      }
      await audit(null, { action: "signature.pdf.ready", entityType: "SignatureRequest", entityId: requestId, clientId: req.clientId, details: { sha256: f.sha256, pages: out.pages } }, tx);
    });
  } catch (err) {
    await db.signatureRequest.update({ where: { id: requestId }, data: { pdfStatus: "FAILED", pdfError: (err instanceof Error ? err.message : "failed").slice(0, 500) } });
    throw err;
  }
}

export async function retrySignedPdf(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.signatureRequest.findUnique({ where: { id }, select: { pdfStatus: true, status: true } });
    if (!r) throw notFound("Signature request");
    if (r.status !== "COMPLETED" || r.pdfStatus !== "FAILED") return;
    await tx.signatureRequest.update({ where: { id }, data: { pdfStatus: "RENDERING" } });
    await enqueueJob(tx, { type: "signature.finalize", payload: { requestId: id }, dedupeKey: `signature.finalize:${id}:retry:${Date.now()}` });
  });
}

/* ─── Downloads and verification ──────────────────────────────────────────── */

/** The signed PDF: admins, and active contacts of the client it belongs to. */
export async function getSignedPdf(actor: Actor | null, id: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const r = await db.signatureRequest.findUnique({ where: { id }, select: { id: true, reference: true, clientId: true, signedFileId: true } });
  if (!r || !r.signedFileId) throw notFound("Signed document");
  if (actor.role === "CLIENT" && actor.clientId !== r.clientId) throw notFound("Signed document");
  const { readFile } = await import("../storage");
  const f = await readFile(r.signedFileId);
  if (!f) throw notFound("Signed document");
  await audit(actor, { action: "signature.downloaded", entityType: "SignatureRequest", entityId: id, clientId: r.clientId });
  return { ...f, filename: `${r.reference}-signed.pdf` };
}

/** Stored signature images, for the evidence view (admins and the same client only). */
export async function getSignatureImage(actor: Actor | null, recordId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const rec = await db.signatureRecord.findUnique({ where: { id: recordId }, select: { imageFileId: true, signatory: { select: { request: { select: { clientId: true } } } } } });
  if (!rec?.imageFileId) throw notFound("Signature");
  if (actor.role === "CLIENT" && actor.clientId !== rec.signatory.request.clientId) throw notFound("Signature");
  const { readFile } = await import("../storage");
  const f = await readFile(rec.imageFileId);
  if (!f) throw notFound("Signature");
  return f;
}

/**
 * Public verification. Shows only that a signed record exists, its type, date, the number of signers and
 * the fingerprint of the signed file, so anyone holding the PDF can check it is genuine and unchanged.
 * No titles, names, emails or contents.
 */
export async function verifyByCode(code: string) {
  const clean = code.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!/^[A-Z2-9]{20}$/.test(clean)) return null;
  const r = await db.signatureRequest.findUnique({
    where: { verificationCode: clean },
    select: { reference: true, status: true, completedAt: true, signedSha256: true, documentSha256: true, document: { select: { type: true } }, _count: { select: { signatories: true } } },
  });
  if (!r) return null;
  return { reference: r.reference, status: r.status, completedAt: r.completedAt, signedSha256: r.signedSha256, originalSha256: r.documentSha256, documentType: documentTypeLabel[r.document.type as DocumentTypeValue] ?? "Document", signers: r._count.signatories };
}

export type { AdminActor };
