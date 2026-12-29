import "server-only";
import { Prisma } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { assertAdmin, type Actor } from "../auth/policy";
import { todayIST } from "../billing/service";

/**
 * Business dashboard. Every figure is a database aggregate over indexed columns; nothing is summed in
 * the browser. Pages are rendered per request (no shared cache), so a change shows on the next load.
 */

export const RANGES = { "30": "Last 30 days", "90": "Last 90 days", "365": "Last 12 months", all: "All time" } as const;
export type Range = keyof typeof RANGES;
export const isRange = (v: unknown): v is Range => typeof v === "string" && v in RANGES;

export async function adminDashboard(actor: Actor | null, opts: { range?: Range; clientId?: string } = {}) {
  assertAdmin(actor);
  const range = opts.range ?? "30";
  const since = range === "all" ? new Date(0) : new Date(Date.now() - Number(range) * 86_400_000);
  const c = opts.clientId ? { clientId: opts.clientId } : {};
  const cSql = opts.clientId ? Prisma.sql`AND client_id = ${opts.clientId}` : Prisma.empty;
  const today = todayIST().date;
  const now = new Date();
  const fortnight = new Date(Date.now() + 14 * 86_400_000);
  const open = ["PLANNING", "IN_PROGRESS", "IN_REVIEW"] as const;

  const [
    byStatus, newClients, activeProjects, completedProjects, awaitingApproval, pendingQuotes, pendingSignatures, pendingVerifications,
    money, received, meetings, deadlines, milestones, deadJobs, failedEmails, onboarding, recent, important,
    careRequests, renewalsSoon, renewalsVerify, sitesDown,
  ] = await Promise.all([
    db.client.groupBy({ by: ["status"], where: opts.clientId ? { id: opts.clientId } : {}, _count: { _all: true } }),
    db.client.count({ where: { createdAt: { gte: since }, ...(opts.clientId ? { id: opts.clientId } : {}) } }),
    db.project.count({ where: { status: { in: [...open] }, ...c } }),
    db.project.count({ where: { status: "COMPLETED", completedAt: { gte: since }, ...c } }),
    db.deliverable.count({ where: { status: "IN_REVIEW", ...c } }),
    db.offer.count({ where: { status: { in: ["SENT", "VIEWED"] }, ...c } }),
    db.signatureRequest.count({ where: { status: "PENDING", ...c } }),
    db.payment.count({ where: { status: "SUBMITTED", ...c } }),
    db.$queryRaw<{ outstanding: bigint | null; overdue: bigint | null; open_count: bigint; overdue_count: bigint }[]>`
      SELECT SUM(total_minor - paid_minor - credited_minor) AS outstanding,
             SUM(total_minor - paid_minor - credited_minor) FILTER (WHERE due_date < ${today}) AS overdue,
             COUNT(*) AS open_count, COUNT(*) FILTER (WHERE due_date < ${today}) AS overdue_count
      FROM invoices WHERE status IN ('ISSUED', 'PARTIALLY_PAID') ${cSql}`,
    db.$queryRaw<{ received: bigint | null; count: bigint }[]>`
      SELECT SUM(amount_minor - refunded_minor) AS received, COUNT(*) AS count
      FROM payments WHERE status = 'CONFIRMED' AND COALESCE(reviewed_at, created_at) >= ${since} ${cSql}`,
    db.meeting.findMany({ where: { status: "SCHEDULED", startsAt: { gte: now, lte: fortnight }, ...c }, orderBy: { startsAt: "asc" }, take: 5, select: { id: true, title: true, startsAt: true, client: { select: { companyName: true } } } }),
    db.project.findMany({ where: { status: { in: [...open] }, dueDate: { not: null, lte: fortnight }, ...c }, orderBy: { dueDate: "asc" }, take: 5, select: { id: true, name: true, dueDate: true, client: { select: { companyName: true } } } }),
    db.milestone.findMany({ where: { status: { not: "DONE" }, dueDate: { not: null, lte: fortnight }, project: { status: { in: [...open] }, ...c } }, orderBy: { dueDate: "asc" }, take: 5, select: { id: true, title: true, dueDate: true, project: { select: { id: true, name: true } } } }),
    db.job.count({ where: { status: "DEAD", dismissedAt: null } }),
    db.emailMessage.count({ where: { status: { in: ["FAILED", "BOUNCED"] }, ...c } }),
    db.client.findMany({ where: { onboardingForms: { some: { status: "SUBMITTED" } }, ...(opts.clientId ? { id: opts.clientId } : {}) }, take: 5, select: { id: true, companyName: true, _count: { select: { onboardingForms: { where: { status: "SUBMITTED" } } } } } }),
    db.auditLog.findMany({ where: { clientId: opts.clientId ?? { not: null } }, orderBy: { at: "desc" }, take: 10, select: { id: true, at: true, action: true, clientId: true, actorRole: true } }),
    db.notification.findMany({ where: { userId: actor.userId, readAt: null, dismissedAt: null }, orderBy: { createdAt: "desc" }, take: 5, select: { id: true, title: true, body: true, href: true, createdAt: true } }),
    db.updateRequest.count({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] }, ...c } }),
    db.renewal.count({ where: { status: { in: ["UPCOMING", "INVOICED"] }, dueOn: { lte: new Date(today.getTime() + 7 * 86_400_000) }, ...c } }),
    db.renewal.count({ where: { status: "PAID", ...c } }),
    db.digitalAsset.count({ where: { monitor: true, archivedAt: null, health: "UNAVAILABLE", ...c } }),
  ]);

  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Record<string, number>;
  const ids = [...new Set(recent.map((r) => r.clientId!))];
  const names = new Map((await db.client.findMany({ where: { id: { in: ids } }, select: { id: true, companyName: true } })).map((x) => [x.id, x.companyName]));
  const m = money[0]!;
  return {
    range,
    clients: { total: Object.entries(counts).filter(([s]) => s !== "ARCHIVED").reduce((a, [, n]) => a + n, 0), active: counts.ACTIVE ?? 0, onboarding: (counts.NEW ?? 0) + (counts.ONBOARDING ?? 0), new: newClients },
    projects: { active: activeProjects, completed: completedProjects, awaitingApproval },
    pendingQuotes, pendingSignatures, pendingVerifications,
    invoices: { outstanding: m.outstanding ?? 0n, overdue: m.overdue ?? 0n, open: Number(m.open_count), overdueCount: Number(m.overdue_count) },
    received: { amount: received[0]?.received ?? 0n, count: Number(received[0]?.count ?? 0) },
    meetings, deadlines, milestones, deadJobs, failedEmails, onboarding, important,
    care: { requests: careRequests, renewalsSoon, renewalsVerify, sitesDown },
    recent: recent.map((r) => ({ ...r, companyName: names.get(r.clientId!) ?? "Client" })),
  };
}

