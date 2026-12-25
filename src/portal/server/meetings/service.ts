import "server-only";
import { randomUUID } from "node:crypto";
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
import { optionalDate, optionalText, parse } from "../validation";
import { buildIcs } from "./ics";
import { formatMeetingDate, formatMeetingTime, meetingModeLabel, meetingTimezones, meetingTypeLabel, meetingTypes, zonedToUtc } from "./time";
import type { MeetingNotes } from "./vars";

const REMINDER_BEFORE_MS = 24 * 60 * 60 * 1000;
const MAX_MINUTES = 8 * 60;

const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .optional()
  .transform((v) => v || undefined)
  .refine((v) => !v || /^https:\/\/[^\s]+$/i.test(v), "Paste the full https:// meeting link.");

const scheduleSchema = z
  .object({
    clientId: z.string().min(1, "Choose a client.").max(40),
    projectId: z.string().max(40).optional().transform((v) => v || undefined),
    type: z.enum(meetingTypes),
    title: z.string().trim().min(2, "Enter a title.").max(160),
    purpose: optionalText(1000),
    agenda: optionalText(4000),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
    start: z.string().regex(/^\d{2}:\d{2}$/, "Choose a start time."),
    end: z.string().regex(/^\d{2}:\d{2}$/, "Choose an end time."),
    timezone: z.enum(meetingTimezones),
    mode: z.enum(["VIDEO", "PHONE", "IN_PERSON"]),
    meetingUrl: httpsUrl,
    location: optionalText(300),
    attendeeIds: z.array(z.string().max(40)).max(20).default([]),
  })
  .transform((v, ctx) => {
    const startsAt = zonedToUtc(v.date, v.start, v.timezone);
    const endsAt = zonedToUtc(v.date, v.end, v.timezone);
    if (!startsAt) ctx.addIssue({ code: "custom", path: ["start"], message: "Choose a valid start time." });
    if (!endsAt) ctx.addIssue({ code: "custom", path: ["end"], message: "Choose a valid end time." });
    if (startsAt && endsAt) {
      const minutes = (endsAt.getTime() - startsAt.getTime()) / 60000;
      if (minutes <= 0) ctx.addIssue({ code: "custom", path: ["end"], message: "The meeting must end after it starts." });
      else if (minutes > MAX_MINUTES) ctx.addIssue({ code: "custom", path: ["end"], message: "A meeting can be at most 8 hours." });
    }
    if (v.mode === "VIDEO" && !v.meetingUrl) ctx.addIssue({ code: "custom", path: ["meetingUrl"], message: "Paste the video call link (Google Meet, Zoom or Teams)." });
    if (v.mode === "IN_PERSON" && !v.location) ctx.addIssue({ code: "custom", path: ["location"], message: "Enter where you are meeting." });
    return { ...v, startsAt: startsAt!, endsAt: endsAt! };
  });

const listOf = (max: number) =>
  z
    .string()
    .max(8000)
    .optional()
    .transform((v) =>
      (v ?? "")
        .split(/\r?\n/)
        .map((l) => l.replace(/^\s*[-*•]\s*/, "").trim())
        .filter(Boolean)
        .slice(0, max)
        .map((l) => l.slice(0, 500)),
    );

const actionLine = /^(.*?)(?:\s*\|\s*(client|works beyond|wb|us))?(?:\s*\|\s*(\d{4}-\d{2}-\d{2}))?$/i;

const completeSchema = z.object({
  summary: z.string().trim().min(10, "Write a short summary of the meeting.").max(4000),
  requirements: listOf(40),
  deliverables: listOf(40),
  decisions: listOf(40),
  timeline: optionalText(2000),
  nextSteps: optionalText(2000),
  actions: listOf(30),
  internalNotes: optionalText(4000),
  version: z.coerce.number().int().min(1),
});

/* ─── Helpers ─────────────────────────────────────────────────────────────── */

const where = (m: { mode: keyof typeof meetingModeLabel; meetingUrl: string | null; location: string | null }) =>
  m.mode === "VIDEO" ? "Video call (link in this email)" : m.mode === "PHONE" ? (m.location ? `Phone call: ${m.location}` : "Phone call") : (m.location ?? "In person");

type MeetingForMail = Prisma.MeetingGetPayload<{ include: { attendees: { include: { contact: true } } } }>;

function ics(m: MeetingForMail, method: "REQUEST" | "CANCEL") {
  return buildIcs({
    uid: m.icsUid, sequence: m.icsSequence, method, title: `${m.title} (Works Beyond)`,
    description: [m.purpose, m.agenda ? `Agenda:\n${m.agenda}` : null, m.meetingUrl ? `Join: ${m.meetingUrl}` : null, `Reference ${m.reference}`].filter(Boolean).join("\n\n"),
    start: m.startsAt, end: m.endsAt, location: m.mode === "VIDEO" ? m.meetingUrl : m.location, url: m.meetingUrl,
    organizer: { name: company.name, email: company.email },
    attendees: m.attendees.map((a) => ({ name: a.contact.name, email: a.contact.email })),
  });
}

function mailBase(m: MeetingForMail, name: string) {
  return {
    name, title: m.title, reference: m.reference,
    when: `${formatMeetingDate(m.startsAt, m.timezone)}, ${formatMeetingTime(m.startsAt, m.endsAt, m.timezone)}`,
    joinUrl: m.mode === "VIDEO" ? m.meetingUrl : null, where: where(m), agenda: m.agenda, url: `${env.PORTAL_URL}/portal/meetings/${m.id}`,
  };
}

async function loadForMail(tx: Tx, id: string) {
  return tx.meeting.findUniqueOrThrow({ where: { id }, include: { attendees: { include: { contact: true } } } });
}

/** Invitations (or updates) to every attendee, plus in-app notifications and a reminder job. */
async function sendInvites(tx: Tx, m: MeetingForMail, rescheduled: boolean) {
  const content = ics(m, "REQUEST");
  for (const a of m.attendees) {
    if (a.contact.status === "DISABLED") continue;
    const key = `meeting-invite:${m.id}:${m.icsSequence}:${a.contactId}`;
    await queueEmail(tx, { template: "meeting.invite", to: a.contact.email, clientId: m.clientId, dedupeKey: key, data: { ...mailBase(m, a.contact.name), rescheduled, ics: content } });
    if (a.contact.userId) {
      await tx.notification.create({ data: { userId: a.contact.userId, kind: "meeting.scheduled", title: rescheduled ? `New time: ${m.title}` : `Meeting: ${m.title}`, body: mailBase(m, "").when, href: `/portal/meetings/${m.id}`, dedupeKey: key } });
    }
  }
  const remindAt = new Date(m.startsAt.getTime() - REMINDER_BEFORE_MS);
  if (remindAt.getTime() > Date.now() + 60_000) {
    await enqueueJob(tx, { type: "meeting.reminder", payload: { meetingId: m.id, sequence: m.icsSequence }, runAt: remindAt, dedupeKey: `meeting.reminder:${m.id}:${m.icsSequence}` });
  }
}

async function checkRefs(tx: Tx, clientId: string, projectId: string | undefined, attendeeIds: string[]) {
  const client = await tx.client.findUnique({ where: { id: clientId }, select: { status: true } });
  if (!client) throw new AppError("INVALID", "Choose a client.", { clientId: "Choose a client." });
  if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
  if (projectId && !(await tx.project.findFirst({ where: { id: projectId, clientId }, select: { id: true } }))) {
    throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });
  }
  const ids = [...new Set(attendeeIds)];
  const found = await tx.clientContact.count({ where: { id: { in: ids }, clientId, status: { not: "DISABLED" } } });
  if (found !== ids.length) throw new AppError("INVALID", "Attendees must be active contacts of this client.", { attendeeIds: "Choose this client's contacts." });
  return ids;
}

/* ─── Admin ───────────────────────────────────────────────────────────────── */

export async function scheduleMeeting(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(scheduleSchema, raw);
  if (input.startsAt.getTime() < Date.now() - 5 * 60_000) throw new AppError("INVALID", "That time has already passed.", { date: "Choose a time in the future." });
  return db.$transaction(async (tx) => {
    const ids = await checkRefs(tx, input.clientId, input.projectId, input.attendeeIds);
    const reference = formatRef("WB-M", await nextNumber(tx, "meeting"));
    const m = await tx.meeting.create({
      data: {
        reference, clientId: input.clientId, projectId: input.projectId, type: input.type, title: input.title, purpose: input.purpose, agenda: input.agenda,
        startsAt: input.startsAt, endsAt: input.endsAt, timezone: input.timezone, mode: input.mode, meetingUrl: input.meetingUrl, location: input.location,
        icsUid: `${randomUUID()}@portal.worksbeyond.com`, createdById: actor.userId, attendees: { create: ids.map((contactId) => ({ contactId })) },
      },
      select: { id: true },
    });
    const full = await loadForMail(tx, m.id);
    await sendInvites(tx, full, false);
    await audit(actor, { action: "meeting.scheduled", entityType: "Meeting", entityId: m.id, clientId: input.clientId, details: { reference, startsAt: input.startsAt.toISOString(), attendees: ids.length } }, tx);
    return { id: m.id, reference };
  });
}

export async function rescheduleMeeting(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(scheduleSchema, raw);
  const version = z.coerce.number().int().min(1).parse((raw as { version?: unknown })?.version);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; client_id: string; version: number; starts_at: Date; ends_at: Date; meeting_url: string | null; location: string | null }[]>`
      SELECT status, client_id, version, starts_at, ends_at, meeting_url, location FROM meetings WHERE id = ${id} FOR UPDATE`;
    const cur = rows[0];
    if (!cur) throw notFound("Meeting");
    if (cur.version !== version) throw new AppError("CONFLICT", "Someone else changed this meeting. Reload and try again.");
    if (cur.status !== "SCHEDULED") throw new AppError("CONFLICT", "Only a scheduled meeting can be changed.");
    if (input.clientId !== cur.client_id) throw new AppError("INVALID", "A meeting cannot move to another client.");
    const ids = await checkRefs(tx, cur.client_id, input.projectId, input.attendeeIds);
    const timeChanged = cur.starts_at.getTime() !== input.startsAt.getTime() || cur.ends_at.getTime() !== input.endsAt.getTime() || (cur.meeting_url ?? undefined) !== input.meetingUrl || (cur.location ?? undefined) !== input.location;
    if (timeChanged && input.startsAt.getTime() < Date.now() - 5 * 60_000) throw new AppError("INVALID", "That time has already passed.", { date: "Choose a time in the future." });
    const before = await tx.meetingAttendee.findMany({ where: { meetingId: id }, select: { contactId: true } });
    const added = ids.filter((c) => !before.some((b) => b.contactId === c));
    const removed = before.filter((b) => !ids.includes(b.contactId)).map((b) => b.contactId);
    await tx.meetingAttendee.deleteMany({ where: { meetingId: id, contactId: { in: removed } } });
    if (added.length) await tx.meetingAttendee.createMany({ data: added.map((contactId) => ({ meetingId: id, contactId })) });
    const notify = timeChanged || added.length > 0;
    await tx.meeting.update({
      where: { id },
      data: {
        projectId: input.projectId ?? null, type: input.type, title: input.title, purpose: input.purpose ?? null, agenda: input.agenda ?? null,
        startsAt: input.startsAt, endsAt: input.endsAt, timezone: input.timezone, mode: input.mode, meetingUrl: input.meetingUrl ?? null, location: input.location ?? null,
        version: { increment: 1 }, ...(notify ? { icsSequence: { increment: 1 } } : {}),
      },
    });
    if (removed.length) {
      // People taken off the invitation get a calendar cancellation for their copy.
      const m = await loadForMail(tx, id);
      const contacts = await tx.clientContact.findMany({ where: { id: { in: removed } }, select: { id: true, name: true, email: true } });
      const content = buildIcs({ ...icsBase(m), method: "CANCEL", attendees: contacts.map((c) => ({ name: c.name, email: c.email })) });
      for (const c of contacts) {
        await queueEmail(tx, { template: "meeting.cancelled", to: c.email, clientId: m.clientId, dedupeKey: `meeting-removed:${id}:${m.icsSequence}:${c.id}`, data: { ...mailBase(m, c.name), reason: "You are no longer needed for this meeting.", ics: content } });
      }
    }
    if (notify) await sendInvites(tx, await loadForMail(tx, id), true);
    await audit(actor, { action: timeChanged ? "meeting.rescheduled" : "meeting.updated", entityType: "Meeting", entityId: id, clientId: cur.client_id, details: { startsAt: input.startsAt.toISOString(), added: added.length, removed: removed.length } }, tx);
  });
}

const icsBase = (m: MeetingForMail) => ({
  uid: m.icsUid, sequence: m.icsSequence, title: `${m.title} (Works Beyond)`, description: `Reference ${m.reference}`,
  start: m.startsAt, end: m.endsAt, location: m.mode === "VIDEO" ? m.meetingUrl : m.location, url: m.meetingUrl,
  organizer: { name: company.name, email: company.email },
});

export async function cancelMeeting(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { reason } = parse(z.object({ reason: optionalText(1000) }), raw);
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; client_id: string }[]>`SELECT status, client_id FROM meetings WHERE id = ${id} FOR UPDATE`;
    const cur = rows[0];
    if (!cur) throw notFound("Meeting");
    if (cur.status !== "SCHEDULED") throw new AppError("CONFLICT", "Only a scheduled meeting can be cancelled.");
    await tx.meeting.update({ where: { id }, data: { status: "CANCELLED", cancelledAt: new Date(), cancelReason: reason ?? null, icsSequence: { increment: 1 }, version: { increment: 1 } } });
    const m = await loadForMail(tx, id);
    const content = ics(m, "CANCEL");
    for (const a of m.attendees) {
      const key = `meeting-cancelled:${id}:${a.contactId}`;
      await queueEmail(tx, { template: "meeting.cancelled", to: a.contact.email, clientId: m.clientId, dedupeKey: key, data: { ...mailBase(m, a.contact.name), reason: reason ?? null, ics: content } });
      if (a.contact.userId) await tx.notification.create({ data: { userId: a.contact.userId, kind: "meeting.cancelled", title: `Cancelled: ${m.title}`, body: mailBase(m, "").when, href: `/portal/meetings/${id}`, dedupeKey: key } });
    }
    await audit(actor, { action: "meeting.cancelled", entityType: "Meeting", entityId: id, clientId: cur.client_id }, tx);
  });
}

/**
 * Records the outcome: structured notes and action items. Can be saved again to correct notes
 * (the version check stops two admins overwriting each other).
 */
export async function completeMeeting(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(completeSchema, raw);
  const actions = input.actions.map((line, i) => {
    const m = line.match(actionLine);
    const text = (m?.[1] ?? line).trim();
    const who = m?.[2]?.toLowerCase();
    const parsed = m?.[3] ? optionalDate.safeParse(m[3]) : null;
    const due = parsed?.success ? parsed.data : undefined;
    if (m?.[3] && !due) throw new AppError("INVALID", `Action ${i + 1} has an invalid date.`, { actions: "Write dates as yyyy-mm-dd." });
    return { text: text.slice(0, 500), owner: who === "client" ? ("CLIENT" as const) : ("WORKS_BEYOND" as const), dueDate: due ?? null, sortOrder: i };
  }).filter((a) => a.text);
  const notes: MeetingNotes = { summary: input.summary, requirements: input.requirements, deliverables: input.deliverables, decisions: input.decisions, timeline: input.timeline, nextSteps: input.nextSteps };
  await db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ status: string; client_id: string; version: number; starts_at: Date }[]>`SELECT status, client_id, version, starts_at FROM meetings WHERE id = ${id} FOR UPDATE`;
    const cur = rows[0];
    if (!cur) throw notFound("Meeting");
    if (cur.version !== input.version) throw new AppError("CONFLICT", "Someone else changed this meeting. Reload and try again.");
    if (cur.status === "CANCELLED") throw new AppError("CONFLICT", "A cancelled meeting cannot be completed.");
    if (cur.starts_at.getTime() > Date.now()) throw new AppError("CONFLICT", "This meeting has not started yet.");
    await tx.meeting.update({
      where: { id },
      data: { status: "COMPLETED", completedAt: cur.status === "COMPLETED" ? undefined : new Date(), notes: notes as Prisma.InputJsonValue, internalNotes: input.internalNotes ?? null, version: { increment: 1 } },
    });
    // Keep finished actions finished when notes are corrected.
    const existing = await tx.actionItem.findMany({ where: { meetingId: id }, select: { text: true, doneAt: true } });
    await tx.actionItem.deleteMany({ where: { meetingId: id } });
    if (actions.length) {
      await tx.actionItem.createMany({ data: actions.map((a) => ({ ...a, meetingId: id, clientId: cur.client_id, doneAt: existing.find((e) => e.text === a.text)?.doneAt ?? null })) });
    }
    await audit(actor, { action: cur.status === "COMPLETED" ? "meeting.notes.updated" : "meeting.completed", entityType: "Meeting", entityId: id, clientId: cur.client_id, details: { actions: actions.length } }, tx);
  });
}

export async function setActionDone(actor: Actor | null, actionId: string, done: boolean) {
  assertAdmin(actor);
  const a = await db.actionItem.findUnique({ where: { id: actionId }, select: { meetingId: true, clientId: true } });
  if (!a) throw notFound("Action");
  await db.actionItem.update({ where: { id: actionId }, data: { doneAt: done ? new Date() : null } });
  await audit(actor, { action: done ? "meeting.action.done" : "meeting.action.reopened", entityType: "Meeting", entityId: a.meetingId, clientId: a.clientId });
}

/** Creates the meeting summary document from the default template (admin reviews, then shares). */
export async function createSummaryDocument(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const m = await db.meeting.findUnique({ where: { id }, select: { status: true, clientId: true, projectId: true, title: true, documents: { where: { type: "MEETING_SUMMARY", status: { not: "ARCHIVED" } }, select: { id: true } } } });
  if (!m) throw notFound("Meeting");
  if (m.status !== "COMPLETED") throw new AppError("CONFLICT", "Complete the meeting notes first.");
  if (m.documents[0]) return { id: m.documents[0].id, existed: true };
  const tpl = await db.documentTemplate.findFirst({ where: { type: "MEETING_SUMMARY", active: true }, orderBy: { createdAt: "asc" }, select: { id: true } });
  if (!tpl) throw new AppError("CONFLICT", "There is no active meeting summary template.");
  const { createDocument } = await import("../documents/service");
  const d = await createDocument(actor, { templateId: tpl.id, clientId: m.clientId, projectId: m.projectId ?? undefined, meetingId: id, title: `Meeting summary: ${m.title}` });
  return { id: d.id, existed: false };
}

const listSchema = z.object({
  view: z.enum(["upcoming", "past", "cancelled"]).default("upcoming"),
  clientId: z.string().max(40).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export async function listMeetings(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { view, clientId, page } = parse(listSchema, raw);
  const now = new Date();
  const where: Prisma.MeetingWhereInput = {
    ...(clientId ? { clientId } : {}),
    ...(view === "upcoming" ? { status: "SCHEDULED", endsAt: { gte: now } } : view === "past" ? { OR: [{ status: "COMPLETED" }, { status: "SCHEDULED", endsAt: { lt: now } }] } : { status: "CANCELLED" }),
  };
  const [total, rows] = await Promise.all([
    db.meeting.count({ where }),
    db.meeting.findMany({
      where, orderBy: { startsAt: view === "upcoming" ? "asc" : "desc" }, skip: (page - 1) * 20, take: 20,
      select: { id: true, reference: true, title: true, type: true, status: true, startsAt: true, endsAt: true, timezone: true, mode: true, client: { select: { id: true, companyName: true } } },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 20)), view };
}

export async function getMeetingForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const m = await db.meeting.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true, contacts: { where: { status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }], select: { id: true, name: true, email: true } } } },
      project: { select: { id: true, name: true, reference: true } },
      attendees: { select: { contactId: true, contact: { select: { name: true, email: true } } } },
      actionItems: { orderBy: { sortOrder: "asc" } },
      documents: { where: { status: { not: "ARCHIVED" } }, select: { id: true, reference: true, title: true, status: true, sharedVersion: true } },
    },
  });
  if (!m) throw notFound("Meeting");
  const timeline = await db.auditLog.findMany({ where: { entityType: "Meeting", entityId: id }, orderBy: { at: "desc" }, take: 20, select: { id: true, at: true, action: true } });
  const projects = await db.project.findMany({ where: { clientId: m.clientId, status: { notIn: ["CANCELLED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, reference: true } });
  return { meeting: m, timeline, projects };
}

/** Data for the schedule form: clients with their contacts and projects. */
export async function schedulingOptions(actor: Actor | null) {
  assertAdmin(actor);
  return db.client.findMany({
    where: { status: { not: "ARCHIVED" } },
    orderBy: { companyName: "asc" },
    select: {
      id: true, companyName: true, reference: true,
      contacts: { where: { status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { name: "asc" }], select: { id: true, name: true, email: true, isPrimary: true } },
      projects: { where: { status: { notIn: ["CANCELLED", "COMPLETED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, reference: true } },
    },
  });
}

/* ─── Jobs ────────────────────────────────────────────────────────────────── */

/** Sends the 24 hour reminder, only if the meeting is still on at the same time. */
export async function sendReminder(meetingId: string, sequence: number) {
  await db.$transaction(async (tx) => {
    const m = await tx.meeting.findUnique({ where: { id: meetingId }, include: { attendees: { include: { contact: true } } } });
    if (!m || m.status !== "SCHEDULED" || m.icsSequence !== sequence || m.startsAt.getTime() < Date.now()) return;
    for (const a of m.attendees) {
      if (a.contact.status === "DISABLED") continue;
      await queueEmail(tx, { template: "meeting.reminder", to: a.contact.email, clientId: m.clientId, dedupeKey: `meeting-reminder:${m.id}:${sequence}:${a.contactId}`, data: mailBase(m, a.contact.name) });
    }
  });
}

/* ─── Client portal ───────────────────────────────────────────────────────── */

export async function listOwnMeetings(actor: ClientActor) {
  return db.meeting.findMany({
    where: { clientId: actor.clientId },
    orderBy: { startsAt: "desc" },
    take: 100,
    select: { id: true, reference: true, title: true, type: true, status: true, startsAt: true, endsAt: true, timezone: true, mode: true },
  });
}

/** One meeting for the client. Internal notes are never selected. */
export async function getOwnMeeting(actor: ClientActor, id: string) {
  const m = await db.meeting.findFirst({
    where: { id, clientId: actor.clientId },
    select: {
      id: true, reference: true, title: true, type: true, status: true, purpose: true, agenda: true, startsAt: true, endsAt: true, timezone: true, mode: true,
      meetingUrl: true, location: true, cancelReason: true, notes: true, icsUid: true,
      project: { select: { id: true, name: true, status: true } },
      attendees: { select: { contact: { select: { name: true } } } },
      actionItems: { orderBy: { sortOrder: "asc" }, select: { id: true, text: true, owner: true, dueDate: true, doneAt: true } },
      documents: { where: { status: "ISSUED", sharedVersion: { not: null } }, select: { id: true, reference: true, title: true, sharedVersion: true, versions: { select: { id: true, version: true } } } },
    },
  });
  if (!m) throw notFound("Meeting");
  const project = m.project && m.project.status !== "DRAFT" ? { id: m.project.id, name: m.project.name } : null;
  return { ...m, project, typeLabel: meetingTypeLabel[m.type] };
}

/** Calendar file for a client's own scheduled meeting (Add to calendar). */
export async function ownMeetingIcs(actor: Actor | null, id: string) {
  if (!actor) throw new AppError("UNAUTHENTICATED", "Please sign in.");
  const m = await db.meeting.findFirst({ where: { id, ...(actor.role === "CLIENT" ? { clientId: actor.clientId } : {}) }, include: { attendees: { include: { contact: true } } } });
  if (!m) throw notFound("Meeting");
  return { filename: `${m.reference}.ics`, content: ics(m, m.status === "CANCELLED" ? "CANCEL" : "REQUEST") };
}
