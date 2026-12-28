import "server-only";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { db } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { AppError, forbidden, notFound } from "../errors";
import { parse } from "../validation";
import { principal, type Actor } from "../auth/policy";
import { sha256 } from "../storage";
import { deleteObject, downloadUrl, inspectObject, r2Target, uploadUrl } from "../storage/r2";
import { enqueueJob } from "../jobs/queue";
import { detectType, type Detected } from "./detect";

/**
 * Direct uploads, checked before anyone else can see them.
 *
 * 1. requestUpload: the server checks who may upload what, where, and how big, then reserves a row
 *    (UPLOADING) with an unguessable key and hands back a URL for that one object for 15 minutes.
 * 2. The browser PUTs the bytes straight to R2, or, without R2, to this app (small files only).
 * 3. completeUpload / verifyFile: the server reads the bytes back, checks the size, detects the type
 *    from the content, refuses executables and mismatched names, fingerprints it, and only then marks
 *    it READY. Rejected uploads are deleted. Unfinished and unused uploads are cleaned up by the tick.
 */

const MB = 1024 * 1024;
/** Without R2 the bytes travel through this app; serverless hosts cap request bodies near 4.5 MB. */
export const DB_UPLOAD_LIMIT = 4 * MB;
const PURPOSE_LIMIT = { deliverable: 500 * MB, support: 25 * MB, onboarding: 50 * MB, care: 25 * MB } as const;
const CLIENT_QUOTA = (Number(process.env.STORAGE_CLIENT_QUOTA_MB) || 5120) * MB;
const INLINE_VERIFY_LIMIT = 50 * MB;

type Purpose = keyof typeof PURPOSE_LIMIT;
const ALLOWED: Record<Purpose, (d: Detected) => boolean> = {
  deliverable: () => true,
  // Brand files come in many design formats; programs and unknown formats are still refused.
  onboarding: () => true,
  care: (d) => ALLOWED.support(d),
  support: (d) => ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "text/plain", "text/csv", "video/mp4", "video/webm", "video/quicktime", "application/zip"].includes(d.type) || d.type.startsWith("application/vnd.openxmlformats"),
};

export const storageMode = () => (r2Target() ? "r2" : "db") as "r2" | "db";
export const uploadLimit = (purpose: Purpose) => (storageMode() === "r2" ? PURPOSE_LIMIT[purpose] : Math.min(PURPOSE_LIMIT[purpose], DB_UPLOAD_LIMIT));

/** Keeps a readable name but drops paths, control characters and anything a header could choke on. */
export function safeFilename(name: string) {
  const base = name.split(/[\\/]/).pop() ?? "";
  const cleaned = base.normalize("NFC").replace(/[\u0000-\u001f\u007f"<>|:*?\u202a-\u202e\u2066-\u2069]/g, "").replace(/\s+/g, " ").trim().replace(/^\.+/, "");
  const m = cleaned.match(/^(.*?)(\.[A-Za-z0-9]{1,8})?$/);
  const stem = (m?.[1] ?? "").slice(0, 140) || "file";
  return `${stem}${(m?.[2] ?? "").toLowerCase()}`;
}

const requestSchema = z.object({
  purpose: z.enum(["deliverable", "support", "onboarding", "care"]),
  targetId: z.string().trim().max(40).optional(),
  filename: z.string().trim().min(1, "Choose a file.").max(300),
  size: z.coerce.number().int().positive("The file is empty.").max(2 * 1024 * MB),
  contentType: z.string().trim().max(120).optional(),
});

const sign = (fileId: string, userId: string, exp: number) => createHmac("sha256", env.BETTER_AUTH_SECRET).update(`upload|${fileId}|${userId}|${exp}`).digest("hex");

export async function requestUpload(actor: Actor | null, raw: unknown) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const v = parse(requestSchema, raw);
  const filename = safeFilename(v.filename);
  if (!/\.[a-z0-9]{1,8}$/.test(filename)) throw new AppError("INVALID", "The file needs an extension such as .pdf or .png.");
  const limit = uploadLimit(v.purpose);
  if (v.size > limit) throw new AppError("INVALID", `Files can be up to ${Math.round(limit / MB)} MB here.${storageMode() === "db" ? " Larger files need file storage to be set up." : ""}`);

  let clientId: string;
  let projectId: string | null = null;
  let purpose: string = v.purpose;
  if (v.purpose === "deliverable") {
    if (actor.role !== "ADMIN") throw forbidden();
    const ver = await db.deliverableVersion.findUnique({ where: { id: v.targetId ?? "" }, select: { id: true, status: true, deliverable: { select: { clientId: true, projectId: true } } } });
    if (!ver) throw notFound("Deliverable version");
    if (ver.status !== "DRAFT") throw new AppError("CONFLICT", "This version was already sent. Start a new version to add files.");
    clientId = ver.deliverable.clientId;
    projectId = ver.deliverable.projectId;
    purpose = `deliverable:${ver.id}`;
  } else if (v.purpose === "onboarding") {
    const form = await db.onboardingForm.findUnique({ where: { id: v.targetId ?? "" }, select: { id: true, clientId: true, status: true } });
    if (!form || (actor.role === "CLIENT" && form.clientId !== actor.clientId)) throw notFound("Onboarding form");
    if (form.status !== "PENDING") throw new AppError("CONFLICT", "This form was already sent in.");
    clientId = form.clientId;
    purpose = `onboarding:${form.id}`;
  } else if (actor.role === "CLIENT") {
    clientId = actor.clientId;
  } else if (v.purpose === "care") {
    // The owner attaches evidence or files to a client's care records: the target is the client.
    const c = await db.client.findUnique({ where: { id: v.targetId ?? "" }, select: { id: true } });
    if (!c) throw notFound("Client");
    clientId = c.id;
  } else {
    const req = await db.supportRequest.findUnique({ where: { id: v.targetId ?? "" }, select: { clientId: true, projectId: true } });
    if (!req) throw notFound("Support request");
    clientId = req.clientId;
    projectId = req.projectId;
  }
  const [ready, inFlight] = await Promise.all([
    db.storedFile.aggregate({ where: { clientId, status: "READY" }, _sum: { sizeBytes: true } }),
    db.storedFile.aggregate({ where: { clientId, status: { in: ["UPLOADING", "VERIFYING"] } }, _sum: { declaredSize: true } }),
  ]);
  if ((ready._sum.sizeBytes ?? 0) + (inFlight._sum.declaredSize ?? 0) + v.size > CLIENT_QUOTA) throw new AppError("CONFLICT", "This client's file storage is full. Remove old files or raise the limit.");
  const pending = await db.storedFile.count({ where: { uploadedById: principal(actor), status: "UPLOADING", createdAt: { gt: new Date(Date.now() - 3600_000) } } });
  if (pending >= 20) throw new AppError("RATE_LIMITED", "Too many unfinished uploads. Wait for them to finish and try again.");

  const driver = storageMode();
  const key = `clients/${clientId}/${v.purpose}/${randomBytes(18).toString("base64url")}`;
  const f = await db.storedFile.create({
    data: { driver, key, filename, contentType: "application/octet-stream", sizeBytes: 0, status: "UPLOADING", purpose, clientId, projectId, uploadedById: principal(actor), declaredSize: v.size, expiresAt: new Date(Date.now() + 15 * 60_000) },
    select: { id: true },
  });
  if (driver === "r2") return { fileId: f.id, url: uploadUrl(r2Target()!, key), maxBytes: limit };
  const exp = Math.floor(Date.now() / 1000) + 15 * 60;
  return { fileId: f.id, url: `/api/uploads/${f.id}?exp=${exp}&sig=${sign(f.id, principal(actor), exp)}`, maxBytes: limit };
}

/** Database storage: the bytes come through this app's own upload route. */
export async function receiveDbUpload(fileId: string, q: { exp: string | null; sig: string | null }, body: ReadableStream<Uint8Array> | null) {
  // The signed link is the permission: it names the file and the person it was issued to, and expires in 15 minutes.
  const exp = Number(q.exp);
  const f = await db.storedFile.findUnique({ where: { id: fileId }, select: { id: true, driver: true, status: true, declaredSize: true, uploadedById: true } });
  const expected = Buffer.from(sign(fileId, f?.uploadedById ?? "", exp));
  const given = Buffer.from(q.sig ?? "");
  if (!f || !f.uploadedById || !Number.isFinite(exp) || exp < Date.now() / 1000 || expected.length !== given.length || !timingSafeEqual(expected, given)) throw new AppError("FORBIDDEN", "This upload link has expired. Try again.");
  if (f.driver !== "db") throw notFound("Upload");
  if (f.status !== "UPLOADING") throw new AppError("CONFLICT", "This upload is already finished.");
  if (!body) throw new AppError("INVALID", "No file was received.");
  const cap = Math.min(f.declaredSize ?? 0, DB_UPLOAD_LIMIT);
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > cap) { await reader.cancel(); await reject(fileId, "The file is larger than announced."); throw new AppError("INVALID", "The file is larger than announced."); }
    chunks.push(value);
  }
  const bytes = Buffer.concat(chunks);
  const moved = await db.storedFile.updateMany({ where: { id: fileId, status: "UPLOADING" }, data: { status: "VERIFYING", sizeBytes: bytes.byteLength } });
  if (!moved.count) throw new AppError("CONFLICT", "This upload is already finished.");
  await db.fileBlob.create({ data: { fileId, bytes } });
  return verifyFile(fileId);
}

/** The browser says the PUT finished. R2 uploads are checked now (small) or by a job (large). */
export async function completeUpload(actor: Actor | null, fileId: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const f = await db.storedFile.findUnique({ where: { id: fileId }, select: { id: true, driver: true, status: true, uploadedById: true, declaredSize: true } });
  if (!f || f.uploadedById !== principal(actor)) throw notFound("Upload");
  if (f.driver === "r2" && f.status === "UPLOADING") {
    await db.storedFile.updateMany({ where: { id: fileId, status: "UPLOADING" }, data: { status: "VERIFYING", expiresAt: new Date(Date.now() + 2 * 3600_000) } });
    if ((f.declaredSize ?? 0) <= INLINE_VERIFY_LIMIT) await verifyFile(fileId);
    else await db.$transaction((tx) => enqueueJob(tx, { type: "file.verify", payload: { fileId }, dedupeKey: `file.verify:${fileId}` }));
  }
  return uploadState(fileId);
}

export async function uploadState(fileId: string) {
  const f = await db.storedFile.findUniqueOrThrow({ where: { id: fileId }, select: { id: true, status: true, filename: true, sizeBytes: true, declaredSize: true, contentType: true, rejectReason: true } });
  return { id: f.id, status: f.status, filename: f.filename, size: f.sizeBytes || f.declaredSize || 0, contentType: f.contentType, rejectReason: f.rejectReason };
}

async function reject(fileId: string, reason: string) {
  const f = await db.storedFile.findUnique({ where: { id: fileId }, select: { driver: true, key: true } });
  if (!f) return;
  if (f.driver === "r2") { const t = r2Target(); if (t) await deleteObject(t, f.key).catch(() => {}); }
  await db.fileBlob.deleteMany({ where: { fileId } });
  await db.storedFile.updateMany({ where: { id: fileId, status: { in: ["UPLOADING", "VERIFYING"] } }, data: { status: "REJECTED", rejectReason: reason.slice(0, 200), sizeBytes: 0 } });
  await audit(null, { action: "file.rejected", entityType: "StoredFile", entityId: fileId, details: { reason } });
}

/** Reads the bytes back and decides. Idempotent: does nothing for files already decided. */
export async function verifyFile(fileId: string) {
  const f = await db.storedFile.findUnique({ where: { id: fileId }, include: { blob: true } });
  if (!f) return null;
  if (f.status !== "UPLOADING" && f.status !== "VERIFYING") return uploadState(fileId);
  const limit = f.declaredSize ?? 0;
  let obj: { size: number; sha256: string | null; head: Uint8Array } | null;
  if (f.driver === "db") {
    obj = f.blob ? { size: f.blob.bytes.byteLength, sha256: sha256(new Uint8Array(f.blob.bytes)), head: new Uint8Array(f.blob.bytes.subarray(0, 8192)) } : null;
  } else {
    const t = r2Target();
    if (!t) throw new Error("R2 is not configured, cannot verify an R2 upload");
    obj = await inspectObject(t, f.key, limit);
  }
  if (!obj) {
    if (f.expiresAt && f.expiresAt < new Date()) await reject(fileId, "The file never arrived.");
    return uploadState(fileId);
  }
  if (obj.size !== limit || !obj.sha256) { await reject(fileId, "The file size does not match what was announced."); return uploadState(fileId); }
  const detected = detectType(obj.head, f.filename);
  const base = (f.purpose ?? "").split(":")[0] as Purpose;
  const ext = f.filename.match(/\.([a-z0-9]{1,8})$/)?.[1] ?? "";
  if (!detected) { await reject(fileId, "This kind of file is not accepted. Programs and unknown formats are refused."); return uploadState(fileId); }
  if (!detected.exts.includes(ext)) { await reject(fileId, `The file content is a ${detected.label}, which does not match its name.`); return uploadState(fileId); }
  if (!(ALLOWED[base] ?? (() => false))(detected)) { await reject(fileId, `${detected.label} files are not accepted here.`); return uploadState(fileId); }

  await db.$transaction(async (tx) => {
    const done = await tx.storedFile.updateMany({ where: { id: fileId, status: { in: ["UPLOADING", "VERIFYING"] } }, data: { status: "READY", sha256: obj.sha256, sizeBytes: obj.size, contentType: detected.type, expiresAt: null } });
    if (!done.count) return;
    const target = f.purpose?.startsWith("deliverable:") ? f.purpose.slice(12) : null;
    if (target) {
      const ver = await tx.deliverableVersion.findUnique({ where: { id: target }, select: { status: true, _count: { select: { files: true } } } });
      if (ver?.status === "DRAFT") await tx.deliverableFile.create({ data: { versionId: target, fileId, sortOrder: ver._count.files } });
    }
    const form = f.purpose?.startsWith("onboarding:") ? f.purpose.slice(11) : null;
    if (form) {
      const o = await tx.onboardingForm.findUnique({ where: { id: form }, select: { status: true } });
      if (o?.status === "PENDING") await tx.onboardingFile.create({ data: { formId: form, fileId } });
    }
  });
  return uploadState(fileId);
}

/** Who may open a file: the owner always; a client only for files shared with them. */
export async function fileForDownload(actor: Actor | null, fileId: string, inline: boolean) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const f = await db.storedFile.findUnique({
    where: { id: fileId },
    include: {
      blob: true,
      deliverableFile: { select: { version: { select: { status: true, deliverable: { select: { clientId: true } } } } } },
      supportAttachment: { select: { message: { select: { request: { select: { clientId: true } } } } } },
      onboardingFile: { select: { form: { select: { clientId: true } } } },
      updateRequestFile: { select: { request: { select: { clientId: true } } } },
      activityEvidence: { select: { clientId: true, clientVisible: true, withdrawnAt: true } },
    },
  });
  if (!f || f.status !== "READY") throw notFound("File");
  if (actor.role === "CLIENT") {
    const shared =
      (f.deliverableFile && f.deliverableFile.version.status !== "DRAFT" && f.deliverableFile.version.deliverable.clientId === actor.clientId) ||
      (f.supportAttachment && f.supportAttachment.message.request.clientId === actor.clientId) ||
      (f.onboardingFile && f.onboardingFile.form.clientId === actor.clientId) ||
      (f.updateRequestFile && f.updateRequestFile.request.clientId === actor.clientId) ||
      (f.activityEvidence && f.activityEvidence.clientId === actor.clientId && f.activityEvidence.clientVisible && !f.activityEvidence.withdrawnAt) ||
      (f.uploadedById === principal(actor) && f.clientId === actor.clientId);
    if (!shared) throw notFound("File");
  }
  return deliverFile(f, inline);
}

/** Bytes or a short lived storage link for a file already authorized by the caller. */
async function deliverFile(f: { id: string; driver: string; key: string; filename: string; contentType: string; sha256: string | null; blob: { bytes: Uint8Array } | null }, inline: boolean) {
  const previewable = ["image/png", "image/jpeg", "image/gif", "image/webp", "application/pdf", "video/mp4", "video/webm", "video/quicktime", "audio/mpeg", "audio/wav", "audio/mp4"].includes(f.contentType);
  const asInline = inline && previewable;
  if (f.driver === "r2") {
    const t = r2Target();
    if (!t) throw new AppError("CONFLICT", "File storage is not configured on this server.");
    return { kind: "redirect" as const, url: downloadUrl(t, f.key, { filename: f.filename, contentType: f.contentType, inline: asInline }) };
  }
  if (!f.blob) throw notFound("File");
  const bytes = new Uint8Array(f.blob.bytes);
  if (sha256(bytes) !== f.sha256) throw new Error(`file ${f.id} failed its integrity check`);
  return { kind: "bytes" as const, bytes, filename: f.filename, contentType: f.contentType, inline: asInline };
}

/**
 * Which client a file belongs to: its own clientId, or the record it is attached to.
 * Null for files of no client (business assets such as the UPI QR code).
 */
async function fileOwner(fileId: string) {
  const f = await db.storedFile.findUnique({
    where: { id: fileId },
    include: {
      blob: true,
      deliverableFile: { select: { version: { select: { deliverable: { select: { clientId: true } } } } } },
      supportAttachment: { select: { message: { select: { request: { select: { clientId: true } } } } } },
      onboardingFile: { select: { form: { select: { clientId: true } } } },
      updateRequestFile: { select: { request: { select: { clientId: true } } } },
      activityEvidence: { select: { clientId: true } },
      documentVersion: { select: { document: { select: { clientId: true } } } },
      signedRequest: { select: { clientId: true } },
    },
  });
  if (!f) return null;
  const clientId = f.clientId ?? f.deliverableFile?.version.deliverable.clientId ?? f.supportAttachment?.message.request.clientId ?? f.onboardingFile?.form.clientId
    ?? f.updateRequestFile?.request.clientId ?? f.activityEvidence?.clientId ?? f.documentVersion?.document.clientId ?? f.signedRequest?.clientId ?? null;
  return { file: f, clientId };
}

/** True when the file is ready and belongs to this client, so the admin may share it by link. */
export async function fileBelongsToClient(fileId: string, clientId: string) {
  const o = await fileOwner(fileId);
  return Boolean(o && o.file.status === "READY" && o.clientId === clientId);
}

/** A file opened through a client link: the link has been checked; the file must still belong to that client. */
export async function fileForLink(fileId: string, clientId: string, inline: boolean) {
  const o = await fileOwner(fileId);
  if (!o || o.file.status !== "READY" || o.clientId !== clientId) throw notFound("File");
  return deliverFile(o.file, inline);
}

/** Name and size of a shareable file, for the admin list and the link page. */
export async function fileSummary(fileId: string) {
  return db.storedFile.findUnique({ where: { id: fileId }, select: { id: true, filename: true, contentType: true, sizeBytes: true, status: true } });
}

/** Removes unfinished, rejected and never used uploads. Run by the job tick. */
export async function cleanupFiles() {
  const now = Date.now();
  const stale = await db.storedFile.findMany({
    where: {
      OR: [
        { status: { in: ["UPLOADING", "VERIFYING"] }, expiresAt: { lt: new Date(now - 3600_000) } },
        { status: "REJECTED", createdAt: { lt: new Date(now - 7 * 86_400_000) } },
        { status: "READY", purpose: { not: null }, deliverableFile: null, supportAttachment: null, onboardingFile: null, updateRequestFile: null, activityEvidence: null, createdAt: { lt: new Date(now - 24 * 3600_000) } },
      ],
    },
    select: { id: true, driver: true, key: true, status: true },
    take: 50,
  });
  const t = r2Target();
  let removed = 0;
  for (const f of stale) {
    try {
      if (f.driver === "r2" && t && f.status !== "REJECTED") await deleteObject(t, f.key);
      await db.storedFile.delete({ where: { id: f.id } });
      removed++;
    } catch {
      /* referenced or temporarily unreachable: tried again next tick */
    }
  }
  return removed;
}

export async function storageUsage(clientId: string) {
  const r = await db.storedFile.aggregate({ where: { clientId, status: "READY" }, _sum: { sizeBytes: true }, _count: true });
  return { bytes: r._sum.sizeBytes ?? 0, files: r._count, quota: CLIENT_QUOTA };
}

/** Files a signed in user has just uploaded and not yet attached, for attaching to a message. */
export async function ownUnattachedFiles(actor: Actor, ids: string[], purpose: "support" | "care") {
  if (!ids.length) return [];
  const files = await db.storedFile.findMany({ where: { id: { in: ids }, uploadedById: principal(actor), status: "READY", purpose, supportAttachment: null, updateRequestFile: null, activityEvidence: null }, select: { id: true, clientId: true } });
  if (files.length !== new Set(ids).size) throw new AppError("INVALID", "One of the files is not ready or was already attached. Upload it again.");
  return files;
}
