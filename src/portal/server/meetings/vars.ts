import "server-only";
import type { Tx } from "../db";
import type { Vars } from "../documents/markup";
import { formatMeetingDate, formatMeetingTime, meetingTypeLabel } from "./time";

export type MeetingNotes = {
  summary?: string; requirements?: string[]; deliverables?: string[]; decisions?: string[]; timeline?: string; nextSteps?: string;
};

const fmt = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(d);

/** Template variables for a meeting summary, scoped to the client the document is for. */
export async function meetingVars(tx: Tx, meetingId: string, clientId: string): Promise<Vars> {
  const m = await tx.meeting.findFirst({
    where: { id: meetingId, clientId },
    select: {
      title: true, type: true, startsAt: true, endsAt: true, timezone: true, notes: true, project: { select: { name: true, reference: true } },
      attendees: { select: { contact: { select: { name: true } } } },
      actionItems: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }], select: { text: true, owner: true, dueDate: true } },
    },
  });
  if (!m) return {};
  const n = (m.notes ?? {}) as MeetingNotes;
  return {
    "meeting.title": m.title,
    "meeting.type": meetingTypeLabel[m.type].toLowerCase(),
    "meeting.date": formatMeetingDate(m.startsAt, m.timezone),
    "meeting.time": formatMeetingTime(m.startsAt, m.endsAt, m.timezone),
    "meeting.attendees": [...m.attendees.map((a) => a.contact.name), "Works Beyond"].join(", "),
    "meeting.summary": n.summary,
    "meeting.requirements": n.requirements,
    "meeting.deliverables": n.deliverables,
    "meeting.decisions": n.decisions,
    "meeting.timeline": n.timeline,
    "meeting.nextSteps": n.nextSteps,
    "meeting.actions": m.actionItems.length
      ? { head: ["Action", "Owner", "Due"], rows: m.actionItems.map((a) => [a.text, a.owner === "CLIENT" ? "Client" : "Works Beyond", a.dueDate ? fmt(a.dueDate) : "To be agreed"]) }
      : undefined,
    ...(m.project ? { "project.name": m.project.name, "project.reference": m.project.reference } : {}),
  };
}
