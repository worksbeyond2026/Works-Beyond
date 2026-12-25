import "server-only";
import { workbook } from "../xlsx";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { appEnv, env, mailTransport } from "../env";
import { r2Target } from "../storage/r2";
import { razorpayStatus } from "../payments/razorpay";
import { enqueueJob } from "../jobs/queue";

/**
 * Operations view for the owner: what is configured, what failed and what can be retried.
 * Reports names and states only, never secret values, hosts or keys.
 */

/** An email claimed for sending this long ago with no result: the provider may or may not have it. */
const STUCK_MINUTES = 10;

export function configuration() {
  let mail: string;
  try { mail = mailTransport(); } catch { mail = "invalid"; }
  const rzp = razorpayStatus();
  return {
    environment: appEnv,
    mail: mail === "file" ? "Local file (development only)" : mail === "invalid" ? "Not configured" : mail === "brevo" ? "Brevo API" : "SMTP",
    mailOk: mail !== "invalid",
    adminAlerts: !!env.ADMIN_NOTIFICATION_EMAIL,
    storage: r2Target() ? "Cloudflare R2" : "Database (small files only)",
    storageOk: !!r2Target() || appEnv !== "production",
    razorpay: rzp.ok ? (rzp.config.mode === "live" ? "Live (approved)" : "Test mode") : rzp.reason === "live-not-approved" ? "Live keys set, not approved" : rzp.reason === "invalid" ? "Keys invalid" : "Off",
    razorpayWebhook: rzp.ok ? !!rzp.config.webhookSecret : null,
    cron: !!env.CRON_SECRET,
  };
}

export async function systemOverview(actor: Actor | null) {
  assertAdmin(actor);
  const stuckBefore = new Date(Date.now() - STUCK_MINUTES * 60_000);
  const started = Date.now();
  const [jobCounts, dead, emails, stuck, backlog, lastTick] = await Promise.all([
    db.job.groupBy({ by: ["status"], where: { dismissedAt: null }, _count: { _all: true } }),
    db.job.findMany({ where: { status: { in: ["DEAD", "FAILED"] }, dismissedAt: null }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, type: true, status: true, attempts: true, maxAttempts: true, lastError: true, runAt: true, updatedAt: true } }),
    db.emailMessage.findMany({ where: { status: { in: ["FAILED", "BOUNCED"] } }, orderBy: { updatedAt: "desc" }, take: 30, select: { id: true, subject: true, toEmail: true, status: true, attempts: true, lastError: true, updatedAt: true, clientId: true } }),
    db.emailMessage.findMany({ where: { status: "SENDING", updatedAt: { lt: stuckBefore } }, orderBy: { updatedAt: "asc" }, take: 30, select: { id: true, subject: true, toEmail: true, updatedAt: true } }),
    db.job.findFirst({ where: { status: { in: ["PENDING", "FAILED"] }, runAt: { lte: new Date() } }, orderBy: { runAt: "asc" }, select: { runAt: true } }),
    db.job.findFirst({ where: { status: "SUCCEEDED" }, orderBy: { completedAt: "desc" }, select: { completedAt: true } }),
  ]);
  const dbMs = Date.now() - started;
  return {
    config: configuration(),
    dbMs,
    jobs: Object.fromEntries(jobCounts.map((r) => [r.status, r._count._all])) as Record<string, number>,
    dead, emails, stuck,
    oldestDue: backlog?.runAt ?? null,
    lagMinutes: backlog ? Math.round((Date.now() - backlog.runAt.getTime()) / 60_000) : 0,
    lastSuccess: lastTick?.completedAt ?? null,
  };
}

export async function retryJobAsAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.job.updateMany({ where: { id, status: { in: ["DEAD", "FAILED"] }, dismissedAt: null }, data: { status: "PENDING", runAt: new Date(), attempts: 0, lastError: null } });
    if (!r.count) throw new AppError("CONFLICT", "This job is not waiting for a retry any more.");
    const j = await tx.job.findUniqueOrThrow({ where: { id }, select: { type: true } });
    await audit(actor, { action: "system.job_retried", entityType: "Job", entityId: id, details: { type: j.type } }, tx);
  });
}

export async function dismissJob(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const r = await tx.job.updateMany({ where: { id, status: "DEAD", dismissedAt: null }, data: { dismissedAt: new Date() } });
    if (!r.count) throw new AppError("CONFLICT", "Only a stopped job can be dismissed.");
    await audit(actor, { action: "system.job_dismissed", entityType: "Job", entityId: id }, tx);
  });
}

/**
 * Sends a failed email again, or one whose outcome is uncertain (stuck while sending). For an uncertain
 * one the owner confirms first: the client may receive it twice, which is better than not at all.
 */
export async function resendEmail(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const m = await tx.emailMessage.findUnique({ where: { id }, select: { id: true, status: true, attempts: true, updatedAt: true, clientId: true } });
    if (!m) throw notFound("Email");
    const stuck = m.status === "SENDING" && m.updatedAt.getTime() < Date.now() - STUCK_MINUTES * 60_000;
    if (!(m.status === "FAILED" || m.status === "BOUNCED" || stuck)) throw new AppError("CONFLICT", "This email is not waiting to be sent again.");
    await tx.emailMessage.update({ where: { id }, data: { status: "FAILED" } });
    await enqueueJob(tx, { type: "email.send", payload: { emailId: id }, dedupeKey: `email.resend:${id}:${m.attempts}` });
    await audit(actor, { action: "system.email_resent", entityType: "EmailMessage", entityId: id, clientId: m.clientId, details: { from: m.status } }, tx);
  });
}

/* ─── Activity log ────────────────────────────────────────────────────────── */

export const ENTITY_TYPES = ["Client", "ClientContact", "Project", "Meeting", "Document", "Offer", "SignatureRequest", "Invoice", "Payment", "Deliverable", "ChangeRequest", "SupportRequest", "Retainer", "OnboardingForm", "StoredFile", "User", "Job", "EmailMessage", "Setting"] as const;
const PAGE = 50;

export type ActivityFilter = { clientId?: string; entityType?: string; action?: string; role?: "ADMIN" | "CLIENT" | "SYSTEM"; from?: string; to?: string; page?: number };

function activityWhere(f: ActivityFilter) {
  const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T00:00:00+05:30`) : undefined);
  const from = day(f.from);
  const to = day(f.to);
  return {
    ...(f.clientId ? { clientId: f.clientId } : {}),
    ...(f.entityType && (ENTITY_TYPES as readonly string[]).includes(f.entityType) ? { entityType: f.entityType } : {}),
    ...(f.action && /^[a-z_.]{2,60}$/.test(f.action) ? { action: { startsWith: f.action } } : {}),
    ...(f.role ? { actorRole: f.role } : {}),
    ...(from || to ? { at: { ...(from ? { gte: from } : {}), ...(to ? { lt: new Date(to.getTime() + 86_400_000) } : {}) } } : {}),
  };
}

export async function listActivity(actor: Actor | null, f: ActivityFilter) {
  assertAdmin(actor);
  const where = activityWhere(f);
  const page = Math.max(1, Math.min(1000, Math.floor(f.page ?? 1)));
  // One extra row tells whether there is a next page without counting the whole table.
  const rows = await db.auditLog.findMany({ where, orderBy: { at: "desc" }, skip: (page - 1) * PAGE, take: PAGE + 1, select: { id: true, at: true, action: true, actorId: true, actorRole: true, entityType: true, entityId: true, clientId: true, ip: true, details: true } });
  const actorIds = [...new Set(rows.map((r) => r.actorId).filter((x): x is string => !!x))];
  const clientIds = [...new Set(rows.map((r) => r.clientId).filter((x): x is string => !!x))];
  const [users, clients] = await Promise.all([
    db.user.findMany({ where: { id: { in: actorIds } }, select: { id: true, name: true } }),
    db.client.findMany({ where: { id: { in: clientIds } }, select: { id: true, companyName: true } }),
  ]);
  const uname = new Map(users.map((u) => [u.id, u.name]));
  const cname = new Map(clients.map((c) => [c.id, c.companyName]));
  return {
    page, hasNext: rows.length > PAGE,
    rows: rows.slice(0, PAGE).map((r) => ({ ...r, actorName: r.actorId ? uname.get(r.actorId) ?? "Removed user" : r.actorRole === "CLIENT" ? "Client" : "System", companyName: r.clientId ? cname.get(r.clientId) ?? null : null })),
  };
}

/** CSV of the filtered log, at most 5000 rows. The export itself is audited. */
export async function exportActivity(actor: Actor | null, f: ActivityFilter) {
  assertAdmin(actor);
  const rows = await db.auditLog.findMany({ where: activityWhere(f), orderBy: { at: "desc" }, take: 5000, select: { at: true, action: true, actorId: true, actorRole: true, entityType: true, entityId: true, clientId: true, details: true } });
  await audit(actor, { action: "system.activity_exported", entityType: "AuditLog", clientId: f.clientId ?? null, details: { rows: rows.length } });
  // Text cells that start with a formula character are prefixed by the workbook writer so spreadsheets never run them.
  return workbook([{ name: "Activity", columns: [
    { header: "Time", key: "at", type: "datetime" }, { header: "Action", key: "action", width: 30 }, { header: "Actor", key: "actorId" }, { header: "Role", key: "actorRole" },
    { header: "Record type", key: "entityType" }, { header: "Record id", key: "entityId" }, { header: "Client id", key: "clientId" }, { header: "Details", key: "details", width: 60 },
  ], rows: rows.map((r) => ({ ...r, details: r.details == null ? null : JSON.stringify(r.details) })) }], { title: "Works Beyond activity log" });
}
