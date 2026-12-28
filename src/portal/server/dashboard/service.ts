import "server-only";
import { Prisma } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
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

/** What the client must do next, most urgent first. Scoped to the signed in contact's own client. */
export async function clientNextSteps(actor: ClientActor) {
  const clientId = actor.clientId;
  const today = todayIST().date;
  const [forms, offers, signatures, invoices, deliverables, changes, support, meetings] = await Promise.all([
    db.onboardingForm.findMany({ where: { clientId, status: "PENDING" }, select: { service: true, requestNote: true } }),
    db.offer.findMany({ where: { clientId, status: { in: ["SENT", "VIEWED"] } }, take: 3, select: { id: true, title: true, kind: true, validUntil: true } }),
    db.signatory.findMany({ where: { contactId: actor.contactId, kind: "CLIENT", status: "PENDING", request: { status: "PENDING", clientId } }, take: 3, select: { request: { select: { id: true, document: { select: { title: true } } } } } }),
    db.invoice.findMany({ where: { clientId, status: { in: ["ISSUED", "PARTIALLY_PAID"] } }, orderBy: { dueDate: "asc" }, take: 3, select: { id: true, number: true, title: true, dueDate: true, totalMinor: true, paidMinor: true, creditedMinor: true, payments: { where: { status: "SUBMITTED" }, select: { id: true }, take: 1 } } }),
    db.deliverable.findMany({ where: { clientId, status: "IN_REVIEW" }, take: 3, select: { id: true, title: true } }),
    db.changeRequest.findMany({ where: { clientId, status: "SENT" }, take: 3, select: { id: true, title: true } }),
    db.supportRequest.findMany({ where: { clientId, status: "WAITING_ON_CLIENT" }, take: 3, select: { id: true, subject: true } }),
    db.meeting.findMany({ where: { clientId, status: "SCHEDULED", startsAt: { gte: new Date() } }, orderBy: { startsAt: "asc" }, take: 2, select: { id: true, title: true, startsAt: true } }),
  ]);
  type Step = { key: string; title: string; body: string; href: string; cta: string; urgent?: boolean };
  const steps: Step[] = [];
  for (const s of signatures) steps.push({ key: `sig:${s.request.id}`, title: `Sign ${s.request.document.title}`, body: "Review the document and sign it online.", href: `/portal/signatures/${s.request.id}`, cta: "Review and sign", urgent: true });
  for (const i of invoices) {
    if (i.payments.length) continue; // a payment is already waiting for our check
    const due = i.totalMinor - i.paidMinor - i.creditedMinor;
    if (due <= 0n) continue;
    steps.push({ key: `inv:${i.id}`, title: `Pay ${i.number ?? i.title}`, body: i.dueDate < today ? "This invoice is overdue." : `Due ${new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(i.dueDate)}`, href: `/portal/invoices/${i.id}`, cta: "View and pay", urgent: i.dueDate < today });
  }
  for (const o of offers) steps.push({ key: `offer:${o.id}`, title: `Review ${o.title}`, body: `A ${o.kind === "QUOTATION" ? "quotation" : "proposal"} is waiting for your decision.`, href: `/portal/offers/${o.id}`, cta: "Review" });
  for (const d of deliverables) steps.push({ key: `del:${d.id}`, title: `Review ${d.title}`, body: "Approve it or tell us what to change.", href: `/portal/deliverables/${d.id}`, cta: "Review" });
  for (const ch of changes) steps.push({ key: `cr:${ch.id}`, title: `Decide on ${ch.title}`, body: "A scope change is waiting for your answer.", href: `/portal/changes/${ch.id}`, cta: "Review" });
  for (const s of support) steps.push({ key: `sup:${s.id}`, title: `Reply: ${s.subject}`, body: "We are waiting for your reply.", href: `/portal/support/${s.id}`, cta: "Reply" });
  if (forms.length) steps.unshift({ key: "onboarding", title: forms.some((f) => f.requestNote) ? "Add a little more detail to your onboarding" : `Complete your onboarding (${forms.length} ${forms.length === 1 ? "form" : "forms"})`, body: "Tell us about your business and what you need, so we can plan the work.", href: "/portal/onboarding", cta: "Continue", urgent: forms.some((f) => f.requestNote) });
  return { steps: steps.sort((a, b) => Number(!!b.urgent) - Number(!!a.urgent)), meetings };
}
