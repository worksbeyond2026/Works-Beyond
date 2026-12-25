import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatRef, nextNumber } from "../numbering";
import { optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { appendSystemDocumentVersion } from "../documents/service";
import { notifyAdmins, notifyClient } from "../notify";
import { deleteObject, r2Target } from "../storage/r2";
import { deliverableKindLabel, formatBytes } from "./types";

/**
 * Deliverables are reviewed version by version. A submitted version is frozen (database triggers), and
 * the client approves one exact version: the version id and its content fingerprint must both match
 * what they are looking at, so approving an old screen never approves newer work.
 */

const kinds = ["DOCUMENT", "DESIGN", "IMAGE", "VIDEO", "PREVIEW_LINK", "ASSET", "FINAL_FILES", "SOURCE"] as const;
const on = z.enum(["on"]).optional().transform((v) => v === "on");
const httpsUrl = z.string().trim().max(500).optional().transform((v) => v || undefined).refine((v) => !v || /^https:\/\/[^\s<>"]+$/.test(v), "Enter a full https:// link.");

const metaSchema = z.object({
  title: z.string().trim().min(2, "Give it a title.").max(200),
  description: optionalText(4000),
  kind: z.enum(kinds).default("DOCUMENT"),
  milestoneId: optionalText(40),
  includedRevisions: z.string().trim().max(3).optional().transform((v, ctx) => {
    if (!v) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 50) { ctx.addIssue({ code: "custom", message: "A whole number from 0 to 50." }); return z.NEVER; }
    return n;
  }),
  completeMilestone: on,
  internalNotes: optionalText(4000),
});

const ist = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit" }).format(d);
const mdCell = (s: string) => s.replace(/\|/g, "/").replace(/\r?\n/g, " ");

async function lockDeliverable(tx: Tx, id: string, clientId?: string) {
  const rows = clientId
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM deliverables WHERE id = ${id} AND client_id = ${clientId} FOR UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM deliverables WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Deliverable");
  return tx.deliverable.findUniqueOrThrow({
    where: { id },
    include: {
      project: { select: { id: true, name: true, reference: true } },
      client: { select: { companyName: true, reference: true } },
      milestone: { select: { id: true, title: true, status: true } },
      versions: { orderBy: { version: "desc" }, include: { files: { orderBy: { sortOrder: "asc" }, include: { file: { select: { id: true, filename: true, sizeBytes: true, sha256: true, contentType: true } } } } } },
    },
  });
}

/* ─── Owner ───────────────────────────────────────────────────────────────── */

export async function createDeliverable(actor: Actor | null, projectId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(metaSchema, raw);
  return db.$transaction(async (tx) => {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, clientId: true, status: true } });
    if (!p) throw notFound("Project");
    if (p.status === "CANCELLED") throw new AppError("CONFLICT", "This project is cancelled.");
    if (v.milestoneId && !(await tx.milestone.findFirst({ where: { id: v.milestoneId, projectId }, select: { id: true } }))) throw new AppError("INVALID", "Choose a milestone of this project.", { milestoneId: "Not a milestone of this project." });
    const reference = formatRef("WB-DL", await nextNumber(tx, "deliverable"));
    const d = await tx.deliverable.create({
      data: { reference, clientId: p.clientId, projectId, title: v.title, description: v.description ?? null, kind: v.kind, milestoneId: v.milestoneId ?? null, includedRevisions: v.includedRevisions, completeMilestone: v.completeMilestone && !!v.milestoneId, internalNotes: v.internalNotes ?? null, createdById: actor.userId, versions: { create: { version: 1 } } },
      select: { id: true, reference: true },
    });
    await audit(actor, { action: "deliverable.created", entityType: "Deliverable", entityId: d.id, clientId: p.clientId, details: { reference } }, tx);
    return d;
  });
}

export async function updateDeliverable(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(metaSchema.extend({ version: z.coerce.number().int().min(1) }), raw);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    if (d.version !== v.version) throw new AppError("STALE", "Someone else changed this. Reload and try again.");
    if (v.milestoneId && !(await tx.milestone.findFirst({ where: { id: v.milestoneId, projectId: d.projectId }, select: { id: true } }))) throw new AppError("INVALID", "Choose a milestone of this project.", { milestoneId: "Not a milestone of this project." });
    await tx.deliverable.update({ where: { id }, data: { title: v.title, description: v.description ?? null, kind: v.kind, milestoneId: v.milestoneId ?? null, includedRevisions: v.includedRevisions, completeMilestone: v.completeMilestone && !!v.milestoneId, internalNotes: v.internalNotes ?? null, version: { increment: 1 } } });
    await audit(actor, { action: "deliverable.updated", entityType: "Deliverable", entityId: id, clientId: d.clientId }, tx);
  });
}

export async function saveDraftVersion(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ note: optionalText(4000), previewUrl: httpsUrl }), raw);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    const draft = d.versions[0];
    if (!draft || draft.status !== "DRAFT") throw new AppError("CONFLICT", "There is no draft version. Start a new version first.");
    await tx.deliverableVersion.update({ where: { id: draft.id }, data: { note: v.note ?? null, previewUrl: v.previewUrl ?? null } });
  });
}

export async function removeDraftFile(actor: Actor | null, id: string, fileId: string) {
  assertAdmin(actor);
  const key = await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    const draft = d.versions[0];
    const link = draft?.status === "DRAFT" ? draft.files.find((f) => f.fileId === fileId) : undefined;
    if (!link) throw new AppError("CONFLICT", "Only files of the draft version can be removed.");
    await tx.deliverableFile.delete({ where: { id: link.id } });
    const f = await tx.storedFile.delete({ where: { id: fileId }, select: { driver: true, key: true } });
    return f.driver === "r2" ? f.key : null;
  });
  const t = r2Target();
  if (key && t) await deleteObject(t, key).catch(() => {});
}

const fingerprint = (v: { version: number; note: string | null; previewUrl: string | null; files: { file: { filename: string; sizeBytes: number; sha256: string | null } }[] }) =>
  createHash("sha256").update(JSON.stringify({ version: v.version, note: v.note, previewUrl: v.previewUrl, files: v.files.map((f) => [f.file.filename, f.file.sizeBytes, f.file.sha256]) })).digest("hex");

/** Sends the draft version to the client. Earlier open versions are marked as replaced. */
export async function submitVersion(actor: Actor | null, id: string) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    const draft = d.versions[0];
    if (!draft || draft.status !== "DRAFT") throw new AppError("CONFLICT", "There is no draft version to send.");
    if (!draft.files.length && !draft.previewUrl) throw new AppError("INVALID", "Add at least one file or a preview link before sending.");
    const pending = await tx.storedFile.count({ where: { purpose: `deliverable:${draft.id}`, status: { in: ["UPLOADING", "VERIFYING"] } } });
    if (pending) throw new AppError("CONFLICT", "A file is still uploading or being checked. Wait for it to finish.");
    const hash = fingerprint(draft);
    // A version still in review is replaced; one the client already answered keeps its decision.
    for (const old of d.versions.slice(1)) if (old.status === "IN_REVIEW") await tx.deliverableVersion.update({ where: { id: old.id }, data: { status: "SUPERSEDED" } });
    await tx.deliverableVersion.update({ where: { id: draft.id }, data: { status: "IN_REVIEW", contentHash: hash, submittedAt: new Date() } });
    await tx.deliverable.update({ where: { id }, data: { status: "IN_REVIEW", remindedAt: null, reminderCount: 0, version: { increment: 1 } } });
    const again = draft.version > 1;
    await notifyClient(tx, d.clientId, {
      kind: "deliverable.submitted", title: `${again ? "New version" : "Ready for review"}: ${d.title}`, body: `${d.reference} · version ${draft.version}`, href: `/portal/deliverables/${id}`, key: `deliverable:${draft.id}:submitted`,
      email: { subject: `${again ? `Version ${draft.version} of` : "Ready for your review:"} ${d.title}`, heading: again ? "A new version is ready" : "Ready for your review", intro: `${d.title} for ${d.project.name} is ready for you to review. You can approve it, ask for changes or leave comments in your client portal.`, rows: [["Deliverable", `${d.reference}, version ${draft.version}`], ["Type", deliverableKindLabel[d.kind] ?? d.kind], ["Files", String(draft.files.length)]], quote: draft.note, cta: "Review it" },
    });
    await audit(actor, { action: "deliverable.submitted", entityType: "Deliverable", entityId: id, clientId: d.clientId, details: { version: draft.version, contentHash: hash } }, tx);
    return { version: draft.version };
  });
}

/** Opens the next version, for a revision after changes were asked for (or to replace the one in review). */
export async function startNewVersion(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    const top = d.versions[0];
    if (!top) throw notFound("Version");
    if (top.status === "DRAFT") throw new AppError("CONFLICT", "A draft version is already open.");
    if (d.status === "APPROVED" || d.status === "DELIVERED") throw new AppError("CONFLICT", "This deliverable is approved. Create a new deliverable for further work.");
    await tx.deliverableVersion.create({ data: { deliverableId: id, version: top.version + 1, note: null, previewUrl: top.previewUrl } });
    await tx.deliverable.update({ where: { id }, data: { version: { increment: 1 } } });
    await audit(actor, { action: "deliverable.version.started", entityType: "Deliverable", entityId: id, clientId: d.clientId, details: { version: top.version + 1 } }, tx);
  });
}

export async function markDelivered(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    if (d.status !== "APPROVED") throw new AppError("CONFLICT", "Only an approved deliverable can be marked as delivered.");
    await tx.deliverable.update({ where: { id }, data: { status: "DELIVERED", deliveredAt: new Date(), version: { increment: 1 } } });
    await notifyClient(tx, d.clientId, {
      kind: "deliverable.delivered", title: `Final files: ${d.title}`, href: `/portal/deliverables/${id}`, key: `deliverable:${id}:delivered`,
      email: { subject: `Final files for ${d.title}`, heading: "Your final files are ready", intro: `the approved files for ${d.title} are ready to download in your client portal. Please confirm once you have them.`, rows: [["Deliverable", d.reference], ["Project", d.project.name]], cta: "Download the files" },
    });
    await audit(actor, { action: "deliverable.delivered", entityType: "Deliverable", entityId: id, clientId: d.clientId }, tx);
  });
}

export async function deleteDraftDeliverable(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const keys = await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    if (d.status !== "DRAFT" || d.versions.some((v) => v.status !== "DRAFT")) throw new AppError("CONFLICT", "Only a deliverable that was never sent can be deleted.");
    const files = d.versions.flatMap((v) => v.files);
    await tx.deliverableFile.deleteMany({ where: { id: { in: files.map((f) => f.id) } } });
    const stored = await tx.storedFile.findMany({ where: { id: { in: files.map((f) => f.fileId) } }, select: { driver: true, key: true } });
    await tx.storedFile.deleteMany({ where: { id: { in: files.map((f) => f.fileId) } } });
    await tx.deliverableVersion.deleteMany({ where: { deliverableId: id } });
    await tx.deliverable.delete({ where: { id } });
    await audit(actor, { action: "deliverable.deleted", entityType: "Deliverable", entityId: id, clientId: d.clientId, details: { reference: d.reference } }, tx);
    return stored.filter((s) => s.driver === "r2").map((s) => s.key);
  });
  const t = r2Target();
  if (t) for (const k of keys) await deleteObject(t, k).catch(() => {});
  return { projectId: null };
}

export async function addAdminComment(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { body } = parse(z.object({ body: z.string().trim().min(1, "Write a comment.").max(4000) }), raw);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id);
    if (d.status === "DRAFT") throw new AppError("CONFLICT", "Send the deliverable before commenting, so the client can see it.");
    const current = d.versions.find((v) => v.status !== "DRAFT");
    await tx.deliverableComment.create({ data: { deliverableId: id, versionId: current?.id ?? null, authorId: actor.userId, authorRole: "ADMIN", authorName: "Works Beyond", body } });
    await notifyClient(tx, d.clientId, { kind: "deliverable.comment", title: `New comment on ${d.title}`, body: body.slice(0, 140), href: `/portal/deliverables/${id}`, key: `deliverable:${id}:comment:${Date.now()}`, email: { subject: `New comment on ${d.title}`, heading: "We replied", intro: `there is a new comment on ${d.title}.`, quote: body, cta: "Open the conversation" } });
  });
}

/* ─── Client ──────────────────────────────────────────────────────────────── */

const decisionSchema = z.object({
  versionId: z.string().trim().min(1).max(40),
  contentHash: z.string().regex(/^[0-9a-f]{64}$/),
  note: optionalText(4000),
  confirm: on,
});

async function openVersion(tx: Tx, actor: ClientActor, id: string, v: { versionId: string; contentHash: string }) {
  const d = await lockDeliverable(tx, id, actor.clientId);
  const current = d.versions.find((x) => x.status !== "DRAFT");
  const target = d.versions.find((x) => x.id === v.versionId);
  if (!target || target.status === "DRAFT") throw notFound("Version");
  if (target.id !== current?.id || target.status !== "IN_REVIEW") throw new AppError("CONFLICT", target.status === "SUPERSEDED" ? "A newer version has been sent. Review the latest version." : "This version is not waiting for a decision any more.");
  if (target.contentHash !== v.contentHash) throw new AppError("CONFLICT", "This version changed since you opened it. Reload to see the latest.");
  return { d, target };
}

export async function approveVersion(actor: ClientActor, id: string, raw: unknown) {
  const v = parse(decisionSchema, raw);
  if (!v.confirm) throw new AppError("INVALID", "Confirm that you approve this version.", { confirm: "Tick to confirm." });
  return db.$transaction(async (tx) => {
    const { d, target } = await openVersion(tx, actor, id, v);
    const now = new Date();
    await tx.deliverableVersion.update({ where: { id: target.id }, data: { status: "APPROVED", decidedAt: now, decidedById: actor.userId, decidedByName: actor.name, decisionNote: v.note ?? null } });
    await tx.deliverable.update({ where: { id }, data: { status: "APPROVED", approvedVersionId: target.id, approvedAt: now, version: { increment: 1 } } });
    await tx.deliverableComment.create({ data: { deliverableId: id, versionId: target.id, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, kind: "approved", body: v.note ?? `Approved version ${target.version}.` } });
    let milestoneDone = false;
    if (d.completeMilestone && d.milestone && d.milestone.status !== "DONE") {
      await tx.milestone.update({ where: { id: d.milestone.id }, data: { status: "DONE", completedAt: now } });
      milestoneDone = true;
    }
    // A short approval record, as a PDF in the client's documents.
    const files = target.files.map((f) => `| ${mdCell(f.file.filename)} | ${formatBytes(f.file.sizeBytes)} | ${f.file.sha256?.slice(0, 16) ?? ""} |`);
    const body = [
      `**${actor.name}** approved version ${target.version} of **${mdCell(d.title)}** for ${mdCell(d.client.companyName)} on ${ist(now)} (India time).`, "",
      "## Approval", "", "| Item | Detail |", "| --- | --- |",
      `| Deliverable | ${d.reference}, ${mdCell(d.title)} |`, `| Project | ${mdCell(d.project.name)} (${d.project.reference}) |`, `| Version | ${target.version}, sent ${target.submittedAt ? ist(target.submittedAt) : ""} |`,
      `| Approved by | ${mdCell(actor.name)} (${mdCell(actor.email)}) |`, `| Approved on | ${ist(now)} |`, `| Content fingerprint | ${target.contentHash} |`,
      ...(target.previewUrl ? [`| Preview link | ${mdCell(target.previewUrl)} |`] : []), "",
      ...(files.length ? ["## Files approved", "", "| File | Size | Fingerprint |", "| --- | --- | --- |", ...files, ""] : []),
      ...(v.note ? ["## Comment", "", v.note, ""] : []),
      "Approval covers this version only. Later versions need their own approval.",
    ].join("\n");
    await appendSystemDocumentVersion(tx, {
      documentId: null, type: "DELIVERABLE_APPROVAL", title: `Approval of ${d.title}, version ${target.version}`.slice(0, 200), clientId: d.clientId, projectId: d.projectId, body,
      data: { ref: `${d.reference}-v${target.version}`, meta: [["Deliverable", d.reference], ["Version", String(target.version)], ["Approved", ist(now)]] } as Prisma.InputJsonValue, actorId: null,
    });
    await notifyAdmins(tx, {
      kind: "deliverable.approved", title: `Approved: ${d.title}`, body: `${d.client.companyName} · version ${target.version}`, href: `/admin/deliverables/${id}`, key: `deliverable:${target.id}:approved`, clientId: d.clientId,
      email: { subject: `${d.client.companyName} approved ${d.reference}`, heading: "Deliverable approved", intro: `${actor.name} approved version ${target.version} of ${d.title}.${milestoneDone ? ` The milestone "${d.milestone!.title}" is now marked done.` : ""}`, rows: [["Client", d.client.companyName], ["Project", d.project.name]], quote: v.note },
    });
    await audit(actor, { action: "deliverable.approved", entityType: "Deliverable", entityId: id, clientId: d.clientId, details: { version: target.version, contentHash: target.contentHash, milestoneDone } }, tx);
    return { version: target.version };
  });
}

export async function requestChanges(actor: ClientActor, id: string, raw: unknown, decision: "changes" | "reject") {
  const v = parse(decisionSchema, raw);
  if (!v.note) throw new AppError("INVALID", decision === "changes" ? "Tell us what to change." : "Tell us why this does not work for you.", { note: "Please add a few words." });
  return db.$transaction(async (tx) => {
    const { d, target } = await openVersion(tx, actor, id, v);
    const now = new Date();
    await tx.deliverableVersion.update({ where: { id: target.id }, data: { status: decision === "changes" ? "CHANGES_REQUESTED" : "REJECTED", decidedAt: now, decidedById: actor.userId, decidedByName: actor.name, decisionNote: v.note } });
    const revisions = d.revisionCount + (decision === "changes" ? 1 : 0);
    await tx.deliverable.update({ where: { id }, data: { status: decision === "changes" ? "CHANGES_REQUESTED" : "REJECTED", revisionCount: revisions, version: { increment: 1 } } });
    await tx.deliverableComment.create({ data: { deliverableId: id, versionId: target.id, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, kind: decision, body: v.note! } });
    const over = d.includedRevisions !== null && revisions > d.includedRevisions;
    await notifyAdmins(tx, {
      kind: "deliverable.changes", title: `${decision === "changes" ? "Changes requested" : "Not accepted"}: ${d.title}`, body: `${d.client.companyName} · version ${target.version}${over ? " · beyond the included revisions" : ""}`, href: `/admin/deliverables/${id}`, key: `deliverable:${target.id}:${decision}`, clientId: d.clientId,
      email: { subject: `${d.client.companyName} ${decision === "changes" ? "asked for changes to" : "did not accept"} ${d.reference}`, heading: decision === "changes" ? "Changes requested" : "Deliverable not accepted", intro: `${actor.name} ${decision === "changes" ? "asked for changes to" : "did not accept"} version ${target.version} of ${d.title}.${over ? ` This is revision ${revisions} and the scope includes ${d.includedRevisions}. If the request is new work, send a change request.` : ""}`, rows: [["Client", d.client.companyName], ["Revisions so far", String(revisions)]], quote: v.note },
    });
    await audit(actor, { action: decision === "changes" ? "deliverable.changes.requested" : "deliverable.rejected", entityType: "Deliverable", entityId: id, clientId: d.clientId, details: { version: target.version, revisions } }, tx);
    return { revisions };
  });
}

export async function addClientComment(actor: ClientActor, id: string, raw: unknown) {
  const { body } = parse(z.object({ body: z.string().trim().min(1, "Write a comment.").max(4000) }), raw);
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id, actor.clientId);
    if (d.status === "DRAFT") throw notFound("Deliverable");
    const current = d.versions.find((v) => v.status !== "DRAFT");
    const c = await tx.deliverableComment.create({ data: { deliverableId: id, versionId: current?.id ?? null, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, body }, select: { id: true } });
    await notifyAdmins(tx, { kind: "deliverable.comment", title: `Comment on ${d.title}`, body: `${actor.name}: ${body.slice(0, 120)}`, href: `/admin/deliverables/${id}`, key: `deliverable-comment:${c.id}`, clientId: d.clientId, email: { subject: `${d.client.companyName} commented on ${d.reference}`, heading: "New comment", intro: `${actor.name} commented on ${d.title}.`, quote: body } });
  });
}

export async function confirmReceived(actor: ClientActor, id: string) {
  await db.$transaction(async (tx) => {
    const d = await lockDeliverable(tx, id, actor.clientId);
    if (d.status !== "DELIVERED") throw new AppError("CONFLICT", "These files have not been delivered yet.");
    if (d.receivedAt) return;
    await tx.deliverable.update({ where: { id }, data: { receivedAt: new Date(), version: { increment: 1 } } });
    await tx.deliverableComment.create({ data: { deliverableId: id, versionId: d.approvedVersionId, authorId: actor.userId, authorRole: "CLIENT", authorName: actor.name, kind: "received", body: "Confirmed the final files were received." } });
    await notifyAdmins(tx, { kind: "deliverable.received", title: `Final files received: ${d.title}`, body: d.client.companyName, href: `/admin/deliverables/${id}`, key: `deliverable:${id}:received`, clientId: d.clientId });
    await audit(actor, { action: "deliverable.received", entityType: "Deliverable", entityId: id, clientId: d.clientId }, tx);
  });
}

/* ─── Reads ───────────────────────────────────────────────────────────────── */

const listSelect = { id: true, reference: true, title: true, kind: true, status: true, revisionCount: true, includedRevisions: true, updatedAt: true, project: { select: { id: true, name: true, reference: true } }, client: { select: { id: true, companyName: true } }, versions: { orderBy: { version: "desc" as const }, take: 1, select: { version: true, status: true, submittedAt: true } } } satisfies Prisma.DeliverableSelect;

export async function listDeliverables(actor: Actor | null, f: { view?: string; projectId?: string; clientId?: string }) {
  assertAdmin(actor);
  const status = f.view === "review" ? { in: ["IN_REVIEW" as const] } : f.view === "changes" ? { in: ["CHANGES_REQUESTED" as const, "REJECTED" as const] } : f.view === "approved" ? { in: ["APPROVED" as const, "DELIVERED" as const] } : f.view === "draft" ? { in: ["DRAFT" as const] } : undefined;
  return db.deliverable.findMany({ where: { ...(status ? { status } : {}), ...(f.projectId ? { projectId: f.projectId } : {}), ...(f.clientId ? { clientId: f.clientId } : {}) }, orderBy: { updatedAt: "desc" }, take: 100, select: listSelect });
}

const fileSelect = { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true, sha256: true, status: true } } } as const;

export async function getDeliverableForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const d = await db.deliverable.findUnique({
    where: { id },
    include: {
      project: { select: { id: true, name: true, reference: true, milestones: { orderBy: { sortOrder: "asc" }, select: { id: true, title: true, status: true } } } },
      client: { select: { id: true, companyName: true } },
      milestone: { select: { id: true, title: true, status: true } },
      versions: { orderBy: { version: "desc" }, include: { files: { orderBy: { sortOrder: "asc" }, include: fileSelect } } },
      comments: { orderBy: { createdAt: "asc" } },
      changeRequests: { orderBy: { createdAt: "desc" }, select: { id: true, reference: true, title: true, status: true } },
    },
  });
  if (!d) throw notFound("Deliverable");
  const draft = d.versions[0]?.status === "DRAFT" ? d.versions[0] : null;
  const pending = draft ? await db.storedFile.findMany({ where: { purpose: `deliverable:${draft.id}`, status: { in: ["UPLOADING", "VERIFYING", "REJECTED"] } }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, filename: true, status: true, rejectReason: true } }) : [];
  return { d, draft, pending };
}

/** Clients see sent work only: never drafts, internal notes or unsent versions. */
export async function listOwnDeliverables(actor: ClientActor) {
  return db.deliverable.findMany({ where: { clientId: actor.clientId, status: { not: "DRAFT" } }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, title: true, kind: true, status: true, updatedAt: true, project: { select: { name: true } }, versions: { where: { status: { not: "DRAFT" } }, orderBy: { version: "desc" }, take: 1, select: { version: true, status: true, submittedAt: true } } } });
}

export async function getOwnDeliverable(actor: ClientActor, id: string) {
  const d = await db.deliverable.findFirst({
    where: { id, clientId: actor.clientId, status: { not: "DRAFT" } },
    select: {
      id: true, reference: true, title: true, description: true, kind: true, status: true, revisionCount: true, includedRevisions: true, approvedAt: true, deliveredAt: true, receivedAt: true, approvedVersionId: true,
      project: { select: { id: true, name: true } }, milestone: { select: { title: true } },
      versions: { where: { status: { not: "DRAFT" } }, orderBy: { version: "desc" }, select: { id: true, version: true, note: true, previewUrl: true, status: true, contentHash: true, submittedAt: true, decidedAt: true, decidedByName: true, decisionNote: true, files: { orderBy: { sortOrder: "asc" }, include: fileSelect } } },
      comments: { orderBy: { createdAt: "asc" }, select: { id: true, authorRole: true, authorName: true, kind: true, body: true, createdAt: true, versionId: true } },
      changeRequests: { where: { status: { in: ["SENT", "ACCEPTED", "DECLINED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, reference: true, title: true, status: true } },
    },
  });
  if (!d) throw notFound("Deliverable");
  return d;
}

/** Reminds clients about work waiting for review: after 3 days, then every 4 days, at most 3 times. */
export async function remindDeliverables() {
  const now = Date.now();
  const due = await db.deliverable.findMany({
    where: { status: "IN_REVIEW", reminderCount: { lt: 3 }, OR: [{ remindedAt: null }, { remindedAt: { lt: new Date(now - 4 * 86_400_000) } }], versions: { some: { status: "IN_REVIEW", submittedAt: { lt: new Date(now - 3 * 86_400_000) } } } },
    select: { id: true },
    take: 50,
  });
  let sent = 0;
  for (const { id } of due) {
    await db.$transaction(async (tx) => {
      const d = await lockDeliverable(tx, id);
      if (d.status !== "IN_REVIEW" || d.reminderCount >= 3) return;
      const v = d.versions.find((x) => x.status === "IN_REVIEW");
      if (!v) return;
      await tx.deliverable.update({ where: { id }, data: { remindedAt: new Date(), reminderCount: { increment: 1 } } });
      await notifyClient(tx, d.clientId, { kind: "deliverable.reminder", title: `Waiting for your review: ${d.title}`, href: `/portal/deliverables/${id}`, key: `deliverable:${v.id}:remind:${d.reminderCount + 1}`, email: { subject: `Reminder: ${d.title} is waiting for your review`, heading: "Waiting for your review", intro: `version ${v.version} of ${d.title} is waiting for your review. Approving it, or telling us what to change, keeps the project moving.`, rows: [["Deliverable", d.reference], ["Project", d.project.name]], cta: "Review it" } });
      sent++;
    });
  }
  return sent;
}
