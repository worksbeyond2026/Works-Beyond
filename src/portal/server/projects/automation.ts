import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { parse } from "../validation";
import { assertAdmin, principal, type Actor, type ClientActor } from "../auth/policy";
import { enqueueJob } from "../jobs/queue";
import { notifyAdmins, notifyClient } from "../notify";

/**
 * Project automation:
 * - Start rules: a project in planning with automatic start moves to in progress by itself once every
 *   rule the owner chose is met (a fully signed agreement for the project, a paid advance invoice).
 *   Checked when a payment is confirmed or a signature request completes, and when the rules change.
 * - Completion: the client is told and asked for feedback, with one reminder a few days later.
 */

export async function startConditions(tx: Tx | typeof db, projectId: string) {
  const p = await tx.project.findUnique({ where: { id: projectId }, select: { status: true, autoStart: true, startNeedsSignature: true, startNeedsAdvance: true } });
  if (!p) return null;
  const [signed, advances] = await Promise.all([
    p.startNeedsSignature ? tx.signatureRequest.count({ where: { status: "COMPLETED", document: { projectId } } }) : Promise.resolve(0),
    p.startNeedsAdvance ? tx.invoice.findMany({ where: { projectId, kind: "ADVANCE", status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] } }, select: { status: true } }) : Promise.resolve([]),
  ]);
  const rules = [
    ...(p.startNeedsSignature ? [{ key: "signature", label: "Agreement signed by everyone", met: signed > 0 }] : []),
    ...(p.startNeedsAdvance ? [{ key: "advance", label: "Advance invoice paid in full", met: advances.length > 0 && advances.every((a) => a.status === "PAID") }] : []),
  ];
  return { ...p, rules, ready: p.autoStart && rules.length > 0 && rules.every((r) => r.met) };
}

/** Job: start the project if its rules are now met. Safe to run any number of times. */
export async function evaluateProjectStart(projectId: string) {
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string; client_id: string; name: string }[]>`SELECT id, client_id, name FROM projects WHERE id = ${projectId} FOR UPDATE`;
    const row = rows[0];
    if (!row) return;
    const c = await startConditions(tx, projectId);
    if (!c || c.status !== "PLANNING" || !c.ready) return;
    const client = await tx.client.findUniqueOrThrow({ where: { id: row.client_id }, select: { status: true } });
    if (client.status === "ARCHIVED" || client.status === "INACTIVE") return;
    await tx.project.update({ where: { id: projectId }, data: { status: "IN_PROGRESS", startedAt: new Date(), version: { increment: 1 } } });
    await audit(null, { action: "project.started", entityType: "Project", entityId: projectId, clientId: row.client_id, details: { rules: c.rules.map((r) => r.key) } }, tx);
    await notifyClient(tx, row.client_id, {
      kind: "project.started", title: `${row.name} has started`, body: "Everything we needed is in place. Work is under way.", href: `/portal/projects/${projectId}`, key: `project:${projectId}:started`,
      email: { subject: `${row.name} has started`, heading: "Your project has started", intro: `everything we needed to begin ${row.name} is in place, so work is now under way. You can follow milestones and updates in your portal.`, cta: "Follow the project" },
    });
    await notifyAdmins(tx, { kind: "project.started", title: `${row.name} started automatically`, body: c.rules.map((r) => r.label).join(" · "), href: `/admin/projects/${projectId}`, key: `project:${projectId}:started`, clientId: row.client_id });
  });
}

/** Call inside the transaction that may have met a start rule. */
export async function queueStartCheck(tx: Tx, projectId: string | null | undefined, cause: string) {
  if (!projectId) return;
  await enqueueJob(tx, { type: "project.evaluate", payload: { projectId }, dedupeKey: `project.evaluate:${projectId}:${cause}` });
}

const rulesSchema = z.object({ autoStart: z.literal("on").optional(), startNeedsSignature: z.literal("on").optional(), startNeedsAdvance: z.literal("on").optional(), version: z.coerce.number().int() });

export async function setStartRules(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(rulesSchema, raw);
  const data = { autoStart: !!v.autoStart, startNeedsSignature: !!v.startNeedsSignature, startNeedsAdvance: !!v.startNeedsAdvance };
  if (data.autoStart && !data.startNeedsSignature && !data.startNeedsAdvance) throw new AppError("INVALID", "Choose at least one rule, or turn automatic start off.", { autoStart: "Choose at least one rule below." });
  await db.$transaction(async (tx) => {
    const r = await tx.project.updateMany({ where: { id, version: v.version }, data: { ...data, version: { increment: 1 } } });
    if (!r.count) {
      if (!(await tx.project.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Project");
      throw new AppError("STALE", "This project changed meanwhile. Reload and try again.");
    }
    const p = await tx.project.findUniqueOrThrow({ where: { id }, select: { clientId: true } });
    await audit(actor, { action: "project.updated", entityType: "Project", entityId: id, clientId: p.clientId, details: { startRules: data } }, tx);
    await queueStartCheck(tx, id, `rules:${v.version}`);
  });
}

/* ─── Completion and feedback ─────────────────────────────────────────────── */

/** Called by setProjectStatus inside its transaction when a project is completed. */
export async function onProjectCompleted(tx: Tx, actor: Actor, projectId: string, completions: number) {
  const p = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { name: true, clientId: true, feedback: { select: { id: true } } } });
  await audit(actor, { action: "project.completed", entityType: "Project", entityId: projectId, clientId: p.clientId }, tx);
  const ask = !p.feedback;
  await notifyClient(tx, p.clientId, {
    kind: "project.completed", title: `${p.name} is complete`, body: ask ? "Thank you. Tell us how it went." : "Thank you for working with us.", href: `/portal/projects/${projectId}${ask ? "#feedback" : ""}`, key: `project:${projectId}:completed:${completions}`,
    email: { subject: `${p.name} is complete`, heading: "Your project is complete", intro: `${p.name} is now complete. Thank you for working with Works Beyond.${ask ? " We would value two minutes of honest feedback: what went well and what we could do better." : ""} Your files, documents and invoices stay available in your portal.`, cta: ask ? "Share feedback" : "Open the project" },
  });
  if (ask) await enqueueJob(tx, { type: "project.feedback_reminder", payload: { projectId }, runAt: new Date(Date.now() + 5 * 86_400_000), dedupeKey: `project.feedback_reminder:${projectId}` });
}

/** Job: one gentle reminder if the client has not left feedback and the project is still complete. */
export async function feedbackReminder(projectId: string) {
  await db.$transaction(async (tx) => {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { name: true, status: true, clientId: true, feedback: { select: { id: true } } } });
    if (!p || p.status !== "COMPLETED" || p.feedback) return;
    await notifyClient(tx, p.clientId, {
      kind: "project.feedback", title: `How did ${p.name} go?`, href: `/portal/projects/${projectId}#feedback`, key: `project:${projectId}:feedback-reminder`,
      email: { subject: `A quick question about ${p.name}`, heading: "How did we do?", intro: `if you have two minutes, we would value your feedback on ${p.name}. It goes only to the Works Beyond team and helps us improve.`, cta: "Share feedback" },
    });
  });
}

const feedbackSchema = z.object({
  rating: z.coerce.number({ error: "Choose a rating." }).int().min(1, "Choose a rating.").max(5),
  comment: z.string().trim().max(4000).optional().transform((v) => v || undefined),
  mayQuote: z.literal("on").optional(),
});

export async function submitFeedback(actor: ClientActor, projectId: string, raw: unknown) {
  const v = parse(feedbackSchema, raw);
  await db.$transaction(async (tx) => {
    const p = await tx.project.findFirst({ where: { id: projectId, clientId: actor.clientId }, select: { id: true, name: true, status: true, feedback: { select: { id: true } } } });
    if (!p) throw notFound("Project");
    if (p.status !== "COMPLETED") throw new AppError("CONFLICT", "Feedback opens when the project is complete.");
    if (p.feedback) throw new AppError("CONFLICT", "Feedback for this project was already sent. Thank you.");
    await tx.projectFeedback.create({ data: { projectId, rating: v.rating, comment: v.comment, mayQuote: !!v.mayQuote && !!v.comment, createdById: principal(actor), createdByName: actor.name } });
    await audit(actor, { action: "project.feedback", entityType: "Project", entityId: projectId, clientId: actor.clientId, details: { rating: v.rating } }, tx);
    await notifyAdmins(tx, {
      kind: "project.feedback", title: `Feedback on ${p.name}: ${v.rating} of 5`, body: v.comment?.slice(0, 200) ?? null, href: `/admin/projects/${projectId}#feedback`, key: `project:${projectId}:feedback`, clientId: actor.clientId,
      email: { subject: `Feedback on ${p.name}: ${v.rating} of 5`, heading: "Client feedback received", intro: `${actor.name} rated ${p.name} ${v.rating} out of 5.${v.mayQuote && v.comment ? " They agreed that the comment may be quoted." : ""}`, quote: v.comment ?? null },
    });
  });
}
