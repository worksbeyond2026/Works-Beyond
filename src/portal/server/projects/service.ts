import "server-only";
import { onProjectCompleted } from "./automation";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { nextNumber, formatRef } from "../numbering";
import { queueEmail } from "../email/send";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { parseMoney } from "../money";
import { optionalDate, optionalText, parse } from "../validation";
import { clientVisibleStatuses, projectStatuses, projectStatusLabel, projectTransitions, type ProjectStatusValue } from "./rules";

const PAGE_SIZE = 20;

const money = z.string().optional().transform((v, ctx) => {
  try {
    return parseMoney(v);
  } catch (e) {
    ctx.addIssue({ code: "custom", message: (e as Error).message });
    return z.NEVER;
  }
});

const projectFields = z
  .object({
    name: z.string().trim().min(2, "Enter a project name.").max(140),
    summary: optionalText(2000),
    serviceIds: z.array(z.string().max(40)).max(10).default([]),
    startDate: optionalDate,
    dueDate: optionalDate,
    budget: money,
    internalNotes: optionalText(4000),
  })
  .refine((v) => !v.startDate || !v.dueDate || v.dueDate >= v.startDate, { path: ["dueDate"], message: "The due date must be on or after the start date." });

const createSchema = projectFields.and(z.object({ clientId: z.string().min(1, "Choose a client.").max(40) }));
const updateSchema = projectFields.and(z.object({ version: z.coerce.number().int().positive() }));

const milestoneSchema = z.object({
  title: z.string().trim().min(2, "Enter a milestone title.").max(140),
  description: optionalText(1000),
  dueDate: optionalDate,
});

const updatePostSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(140),
  body: z.string().trim().min(2, "Write the update.").max(8000),
  visibility: z.enum(["CLIENT", "INTERNAL"]),
});

const listSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(projectStatuses).optional(),
  clientId: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** Only active services can be attached; unknown ids are rejected rather than ignored. */
async function checkServices(tx: Tx, ids: string[]) {
  const unique = [...new Set(ids)];
  if (!unique.length) return unique;
  const found = await tx.service.count({ where: { id: { in: unique }, active: true } });
  if (found !== unique.length) throw new AppError("INVALID", "One of the chosen services is not available.", { serviceIds: "Choose from the active services." });
  return unique;
}

/* ─── Admin ───────────────────────────────────────────────────────────────── */

export async function createProject(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(createSchema, raw);
  return db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: input.clientId }, select: { status: true } });
    if (!client) throw new AppError("INVALID", "Choose a client.", { clientId: "Choose a client." });
    if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived. Restore it before starting a project.");
    const serviceIds = await checkServices(tx, input.serviceIds);
    const n = await nextNumber(tx, "project");
    const p = await tx.project.create({
      data: {
        reference: formatRef("WB-P", n),
        clientId: input.clientId,
        name: input.name,
        summary: input.summary,
        startDate: input.startDate,
        dueDate: input.dueDate,
        budgetMinor: input.budget,
        internalNotes: input.internalNotes,
        createdById: actor.userId,
        services: { create: serviceIds.map((serviceId) => ({ serviceId })) },
      },
      select: { id: true, reference: true },
    });
    await audit(actor, { action: "project.created", entityType: "Project", entityId: p.id, clientId: input.clientId, details: { reference: p.reference } }, tx);
    return p;
  });
}

export async function listProjects(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { q, status, clientId, page } = parse(listSchema, raw);
  const where: Prisma.ProjectWhereInput = {
    ...(status ? { status } : { status: { notIn: ["CANCELLED", "COMPLETED"] } }),
    ...(clientId ? { clientId } : {}),
    ...(q ? { OR: [{ name: { contains: q, mode: "insensitive" } }, { reference: { contains: q, mode: "insensitive" } }, { client: { companyName: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.project.count({ where }),
    db.project.findMany({
      where,
      orderBy: { updatedAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: { id: true, reference: true, name: true, status: true, dueDate: true, updatedAt: true, client: { select: { id: true, companyName: true } }, milestones: { select: { status: true } } },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getProjectForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const p = await db.project.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true, status: true } },
      services: { include: { service: { select: { id: true, name: true } } } },
      milestones: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] },
      updates: { orderBy: { createdAt: "desc" }, take: 50 },
    },
  });
  if (!p) throw notFound("Project");
  const timeline = await db.auditLog.findMany({ where: { entityId: id, entityType: "Project" }, orderBy: { at: "desc" }, take: 20, select: { id: true, at: true, action: true, actorRole: true, details: true } });
  return { project: p, timeline };
}

export async function updateProject(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(updateSchema, raw);
  await db.$transaction(async (tx) => {
    const serviceIds = await checkServices(tx, input.serviceIds);
    const r = await tx.project.updateMany({
      where: { id, version: input.version },
      data: { name: input.name, summary: input.summary ?? null, startDate: input.startDate ?? null, dueDate: input.dueDate ?? null, budgetMinor: input.budget, internalNotes: input.internalNotes ?? null, version: { increment: 1 } },
    });
    if (!r.count) {
      if (!(await tx.project.findUnique({ where: { id }, select: { id: true } }))) throw notFound("Project");
      throw new AppError("STALE", "This project was changed somewhere else since you opened it. Reload to see the latest.");
    }
    await tx.projectService.deleteMany({ where: { projectId: id } });
    if (serviceIds.length) await tx.projectService.createMany({ data: serviceIds.map((serviceId) => ({ projectId: id, serviceId })) });
    const p = await tx.project.findUniqueOrThrow({ where: { id }, select: { clientId: true } });
    await audit(actor, { action: "project.updated", entityType: "Project", entityId: id, clientId: p.clientId }, tx);
  });
}

/**
 * Prerequisites checked before a status change. Later phases add more (for example an
 * accepted proposal before IN_PROGRESS, or a paid advance), each switchable in settings.
 */
async function checkPrerequisites(tx: Tx, projectId: string, next: ProjectStatusValue) {
  if (next === "COMPLETED") {
    const open = await tx.milestone.count({ where: { projectId, status: { not: "DONE" } } });
    if (open) throw new AppError("CONFLICT", `Finish the remaining ${open} milestone${open === 1 ? "" : "s"} before completing the project.`);
  }
  if (next === "IN_PROGRESS" || next === "PLANNING") {
    const p = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { startNeedsSignature: true, client: { select: { status: true } } } });
    if (p.client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    // When the owner asked for a signed agreement before work starts, a manual start respects it too.
    if (next === "IN_PROGRESS" && p.startNeedsSignature && !(await tx.signatureRequest.count({ where: { status: "COMPLETED", document: { projectId } } }))) {
      throw new AppError("CONFLICT", "This project starts after the client signs the agreement. Send the agreement for signature first, or turn that start rule off.");
    }
  }
}

export async function setProjectStatus(actor: Actor | null, id: string, next: ProjectStatusValue) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    // Lock the row so two status changes cannot race past the transition check.
    const rows = await tx.$queryRaw<{ status: ProjectStatusValue; client_id: string; started_at: Date | null }[]>`SELECT status, client_id, started_at FROM projects WHERE id = ${id} FOR UPDATE`;
    const cur = rows[0];
    if (!cur) throw notFound("Project");
    if (cur.status === next) return;
    if (!projectTransitions[cur.status].includes(next)) {
      throw new AppError("INVALID", `A project cannot move from ${projectStatusLabel[cur.status].toLowerCase()} to ${projectStatusLabel[next].toLowerCase()}.`);
    }
    await checkPrerequisites(tx, id, next);
    await tx.project.update({
      where: { id },
      data: {
        status: next,
        completedAt: next === "COMPLETED" ? new Date() : null,
        cancelledAt: next === "CANCELLED" ? new Date() : null,
        ...(next === "IN_PROGRESS" ? { startedAt: cur.started_at ?? new Date() } : {}),
        version: { increment: 1 },
      },
    });
    await audit(actor, { action: "project.status.changed", entityType: "Project", entityId: id, clientId: cur.client_id, details: { from: cur.status, to: next } }, tx);
    if (next === "COMPLETED") {
      const n = await tx.auditLog.count({ where: { entityType: "Project", entityId: id, action: "project.completed" } });
      await onProjectCompleted(tx, actor, id, n);
    }
  });
}

/* ─── Milestones ──────────────────────────────────────────────────────────── */

async function projectForEdit(tx: Tx, projectId: string) {
  const p = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, clientId: true, status: true } });
  if (!p) throw notFound("Project");
  if (p.status === "CANCELLED") throw new AppError("CONFLICT", "This project is cancelled.");
  return p;
}

export async function addMilestone(actor: Actor | null, projectId: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(milestoneSchema, raw);
  await db.$transaction(async (tx) => {
    const p = await projectForEdit(tx, projectId);
    const count = await tx.milestone.count({ where: { projectId } });
    if (count >= 50) throw new AppError("INVALID", "A project can have up to 50 milestones.");
    const m = await tx.milestone.create({ data: { projectId, title: input.title, description: input.description, dueDate: input.dueDate, sortOrder: count + 1 }, select: { id: true } });
    await audit(actor, { action: "project.milestone.added", entityType: "Project", entityId: projectId, clientId: p.clientId, details: { milestoneId: m.id, title: input.title } }, tx);
  });
}

export async function setMilestoneStatus(actor: Actor | null, milestoneId: string, status: "PENDING" | "IN_PROGRESS" | "DONE") {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const m = await tx.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true, title: true, status: true } });
    if (!m) throw notFound("Milestone");
    const p = await projectForEdit(tx, m.projectId);
    if (m.status === status) return;
    await tx.milestone.update({ where: { id: milestoneId }, data: { status, completedAt: status === "DONE" ? new Date() : null } });
    await audit(actor, { action: "project.milestone.status", entityType: "Project", entityId: m.projectId, clientId: p.clientId, details: { milestoneId, title: m.title, to: status } }, tx);
  });
}

export async function moveMilestone(actor: Actor | null, milestoneId: string, direction: "up" | "down") {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const m = await tx.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true } });
    if (!m) throw notFound("Milestone");
    await projectForEdit(tx, m.projectId);
    const all = await tx.milestone.findMany({ where: { projectId: m.projectId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { id: true } });
    const i = all.findIndex((x) => x.id === milestoneId);
    const j = direction === "up" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= all.length) return;
    [all[i], all[j]] = [all[j]!, all[i]!];
    for (const [k, x] of all.entries()) await tx.milestone.update({ where: { id: x.id }, data: { sortOrder: k + 1 } });
  });
}

export async function deleteMilestone(actor: Actor | null, milestoneId: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const m = await tx.milestone.findUnique({ where: { id: milestoneId }, select: { projectId: true, title: true, status: true } });
    if (!m) throw notFound("Milestone");
    const p = await projectForEdit(tx, m.projectId);
    if (m.status === "DONE") throw new AppError("CONFLICT", "A completed milestone stays on record. Mark it pending first if it was ticked by mistake.");
    await tx.milestone.delete({ where: { id: milestoneId } });
    await audit(actor, { action: "project.milestone.removed", entityType: "Project", entityId: m.projectId, clientId: p.clientId, details: { title: m.title } }, tx);
  });
}

/* ─── Updates ─────────────────────────────────────────────────────────────── */

/** Posts an update. Client-visible updates on a visible project notify every active contact in app and by email. */
export async function postUpdate(actor: Actor | null, projectId: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(updatePostSchema, raw);
  await db.$transaction(async (tx) => {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { id: true, name: true, reference: true, status: true, clientId: true } });
    if (!p) throw notFound("Project");
    const u = await tx.projectUpdate.create({ data: { projectId, title: input.title, body: input.body, visibility: input.visibility, authorId: actor.userId, authorName: actor.name }, select: { id: true } });
    await audit(actor, { action: "project.update.posted", entityType: "Project", entityId: projectId, clientId: p.clientId, details: { updateId: u.id, visibility: input.visibility } }, tx);

    if (input.visibility !== "CLIENT" || !clientVisibleStatuses.includes(p.status)) return;
    const contacts = await tx.clientContact.findMany({ where: { clientId: p.clientId, status: { not: "DISABLED" } }, select: { id: true, name: true, email: true } });
    for (const c of contacts) {
      await queueEmail(tx, {
        template: "project.update",
        to: c.email,
        clientId: p.clientId,
        dedupeKey: `project-update:${u.id}:${c.id}`,
        data: { name: c.name, projectName: p.name, reference: p.reference, title: input.title, body: input.body.slice(0, 1200), url: null },
      });
    }
  });
}


const feedbackSchema = z.object({
  rating: z.coerce.number({ message: "Choose a rating." }).int().min(1, "Choose a rating.").max(5, "Choose a rating."),
  comment: optionalText(4000),
  from: z.string().trim().min(1, "Who gave this feedback?").max(120),
  mayQuote: z.boolean(),
});

/**
 * Records what the client said about a finished project (they send it by WhatsApp or email; clients never
 * sign in). Recording it stops the feedback reminder. Recording again replaces it.
 */
export async function recordFeedback(actor: Actor | null, projectId: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(feedbackSchema, raw);
  await db.$transaction(async (tx) => {
    const p = await tx.project.findUnique({ where: { id: projectId }, select: { status: true, clientId: true, feedback: { select: { id: true } } } });
    if (!p) throw notFound("Project");
    if (p.status !== "COMPLETED") throw new AppError("CONFLICT", "Feedback can be recorded once the project is completed.");
    const data = { rating: input.rating, comment: input.comment, mayQuote: input.mayQuote, createdById: actor.userId, createdByName: input.from };
    await tx.projectFeedback.upsert({ where: { projectId }, create: { projectId, ...data }, update: { ...data, createdAt: new Date() } });
    await audit(actor, { action: p.feedback ? "project.feedback.updated" : "project.feedback.recorded", entityType: "Project", entityId: projectId, clientId: p.clientId, details: { rating: input.rating } }, tx);
  });
}

/** Pickers for the admin project form. */
export async function clientOptions(actor: Actor | null) {
  assertAdmin(actor);
  return db.client.findMany({ where: { status: { not: "ARCHIVED" } }, orderBy: { companyName: "asc" }, select: { id: true, companyName: true, reference: true }, take: 500 });
}

export { projectStatuses };
