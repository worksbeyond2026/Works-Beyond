import "server-only";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatMoney } from "../money";
import { formatRef, nextNumber } from "../numbering";
import { optionalDate, optionalText, parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { notifyClient } from "../notify";
import { appendSystemDocumentVersion } from "../documents/service";
import { DAY, addMonths, fmtDate, lockRow, refuseSecrets, today, ymd } from "./common";
import { allowanceOf } from "./amc";
import { activityCategoryLabel, activityStatusLabel, assetKindLabel, checkResultLabel, healthLabel, renewalCategoryLabel, reportKindLabel, requestStatusLabel, serviceKindLabel } from "./types";

/* ─── Maintenance activities ─────────────────────────────────────────────── */

const activitySchema = z.object({
  assetId: optionalText(40),
  performedOn: optionalDate,
  category: z.enum(["availability", "health", "links", "forms", "ssl", "domain", "hosting", "security", "backup", "performance", "mobile", "content", "support", "other"], { message: "Choose a category." }),
  title: z.string().trim().min(3, "Say what was done.").max(200),
  found: optionalText(2000),
  action: optionalText(2000),
  outcome: optionalText(1000),
  previousState: optionalText(500),
  newState: optionalText(500),
  nextAction: optionalText(500),
  status: z.enum(["DONE", "ISSUE_FOUND", "FOLLOW_UP"]).default("DONE"),
  clientVisible: z.enum(["on"]).optional().transform((v) => v === "on"),
  evidenceFileId: optionalText(40),
  confirm: z.literal("on", { message: "Confirm this work was really done." }),
});

/** Records real work. The owner confirms it was performed; nothing here is generated automatically. */
export async function recordActivity(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(activitySchema, raw);
  refuseSecrets({ title: v.title, found: v.found, action: v.action, outcome: v.outcome, previousState: v.previousState, newState: v.newState, nextAction: v.nextAction });
  const on = v.performedOn ?? today();
  if (on > today()) throw new AppError("INVALID", "Record work after it is done, not in advance.", { performedOn: "Today or earlier." });
  return db.$transaction(async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: clientId }, select: { id: true } }))) throw notFound("Client");
    if (v.assetId && !(await tx.digitalAsset.findFirst({ where: { id: v.assetId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's assets.", { assetId: "Not this client's asset." });
    if (v.evidenceFileId) {
      const f = await tx.storedFile.findFirst({ where: { id: v.evidenceFileId, clientId, uploadedById: actor.userId, status: "READY", purpose: "care", activityEvidence: null, updateRequestFile: null }, select: { id: true } });
      if (!f) throw new AppError("INVALID", "The evidence file is not ready. Upload it again.");
    }
    const term = await tx.careTerm.findFirst({ where: { status: "ACTIVE", startsOn: { lte: on }, endsOn: { gt: on }, agreement: { clientId, ...(v.assetId ? { coverage: { some: { assetId: v.assetId } } } : {}) } }, select: { id: true } });
    const name = (await tx.user.findUnique({ where: { id: actor.userId }, select: { name: true } }))?.name ?? "Works Beyond";
    const { confirm: _c, ...data } = v;
    void _c;
    const a = await tx.maintenanceActivity.create({ data: { ...data, assetId: v.assetId ?? null, evidenceFileId: v.evidenceFileId ?? null, clientId, performedOn: on, termId: term?.id ?? null, createdById: actor.userId, createdByName: name }, select: { id: true } });
    if (v.assetId) {
      const patch: Prisma.DigitalAssetUpdateInput = { lastMaintenanceOn: on };
      if (v.category === "backup" && v.status === "DONE") patch.lastBackupOn = on;
      await tx.digitalAsset.update({ where: { id: v.assetId }, data: patch });
    }
    await audit(actor, { action: "care.activity_recorded", entityType: "MaintenanceActivity", entityId: a.id, clientId, details: { category: v.category, status: v.status, clientVisible: v.clientVisible } }, tx);
    return a;
  });
}

export async function withdrawActivity(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ reason: z.string().trim().min(5, "Say why it is withdrawn.").max(300) }), raw);
  const a = await db.maintenanceActivity.findUnique({ where: { id }, select: { clientId: true, withdrawnAt: true } });
  if (!a) throw notFound("Activity");
  if (a.withdrawnAt) throw new AppError("CONFLICT", "Already withdrawn.");
  await db.maintenanceActivity.update({ where: { id }, data: { withdrawnAt: new Date(), withdrawReason: v.reason } });
  await audit(actor, { action: "care.activity_withdrawn", entityType: "MaintenanceActivity", entityId: id, clientId: a.clientId, details: { reason: v.reason } });
}

export async function listActivities(actor: Actor | null, f: { clientId?: string; assetId?: string; page?: number }) {
  assertAdmin(actor);
  const where = { ...(f.clientId ? { clientId: f.clientId } : {}), ...(f.assetId ? { assetId: f.assetId } : {}) };
  const page = Math.max(1, f.page ?? 1);
  const [rows, total] = await Promise.all([db.maintenanceActivity.findMany({ where, orderBy: [{ performedOn: "desc" }, { createdAt: "desc" }], skip: (page - 1) * 50, take: 50, include: { client: { select: { companyName: true } }, asset: { select: { name: true } }, request: { select: { reference: true } } } }), db.maintenanceActivity.count({ where })]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 50)) };
}

/* ─── Care reports ───────────────────────────────────────────────────────── */

type ReportData = {
  client: { companyName: string; reference: string };
  period: { start: string; end: string; label: string };
  coverage: { agreement: string; plan: string; until: string | null; inclusions: string[] } | null;
  assets: { name: string; kind: string; url: string | null; health: string; lastChecked: string | null; monitored: boolean }[];
  activities: { date: string; category: string; title: string; outcome: string | null; status: string }[];
  checks: { asset: string; total: number; available: number; unavailable: number; failed: number; refused: number; last: string | null; avgMs: number | null }[];
  services: { name: string; kind: string; expires: string | null; verified: string | null; responsibility: string; status: string }[];
  allowance: { granted: number; used: number; reserved: number; remaining: number } | null;
  requests: { completed: { ref: string; title: string; date: string }[]; open: { ref: string; title: string; status: string }[] };
  renewals: { what: string; category: string; date: string; amount: string | null }[];
  notChecked: string[];
};

const kindMonths = { MONTHLY: 1, QUARTERLY: 3, ANNUAL: 12, RENEWAL: 12 } as const;

async function buildReport(clientId: string, start: Date, end: Date, agreementId: string | null): Promise<ReportData> {
  const endInclusive = new Date(end.getTime() + DAY);
  const [client, assets, acts, checks, services, requests, renewals] = await Promise.all([
    db.client.findUniqueOrThrow({ where: { id: clientId }, select: { companyName: true, reference: true } }),
    db.digitalAsset.findMany({ where: { clientId, archivedAt: null } }),
    db.maintenanceActivity.findMany({ where: { clientId, clientVisible: true, withdrawnAt: null, performedOn: { gte: start, lte: end } }, orderBy: { performedOn: "asc" } }),
    db.healthCheck.findMany({ where: { asset: { clientId }, checkedAt: { gte: start, lt: endInclusive } }, select: { assetId: true, result: true, responseMs: true, checkedAt: true } }),
    db.careService.findMany({ where: { clientId, status: { not: "CANCELLED" } }, orderBy: { expiresOn: "asc" } }),
    db.updateRequest.findMany({ where: { clientId }, select: { reference: true, title: true, status: true, completedAt: true } }),
    db.renewal.findMany({ where: { clientId, status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { lte: new Date(end.getTime() + 120 * DAY) } }, include: { service: { select: { name: true } }, agreement: { select: { title: true } } }, orderBy: { dueOn: "asc" } }),
  ]);
  const agreement = agreementId ? await db.careAgreement.findUnique({ where: { id: agreementId }, include: { terms: { where: { status: { in: ["ACTIVE", "ENDED"] }, startsOn: { lte: end } }, orderBy: { startsOn: "desc" }, take: 1, include: { termVersion: true } } } }) : null;
  const term = agreement?.terms[0] ?? null;
  const covered = new Set(agreementId ? (await db.careCoverage.findMany({ where: { agreementId }, select: { assetId: true } })).map((c) => c.assetId) : assets.map((a) => a.id));
  const shown = assets.filter((a) => covered.has(a.id));
  const byAsset = shown.filter((a) => a.monitor).map((a) => {
    const xs = checks.filter((c) => c.assetId === a.id);
    const ms = xs.filter((c) => c.responseMs !== null).map((c) => c.responseMs!);
    return { asset: a.name, total: xs.length, available: xs.filter((c) => c.result === "AVAILABLE").length, unavailable: xs.filter((c) => c.result === "UNAVAILABLE").length, failed: xs.filter((c) => c.result === "CHECK_FAILED").length, refused: xs.filter((c) => c.result === "REFUSED").length, last: xs.length ? fmtDate(new Date(Math.max(...xs.map((c) => c.checkedAt.getTime())))) : null, avgMs: ms.length ? Math.round(ms.reduce((s, n) => s + n, 0) / ms.length) : null };
  });
  // Honest gaps: every promised item with no recorded work or check this period is listed as not checked.
  const doneCats = new Set(acts.map((a) => a.category));
  const map: [string, string][] = [["availability", "Website availability"], ["links", "Broken link"], ["forms", "Contact form"], ["ssl", "SSL"], ["security", "Security"], ["backup", "Backup"], ["performance", "Performance"], ["mobile", "Mobile"]];
  const inclusions = term?.termVersion.inclusions ?? [];
  const notChecked = map.filter(([cat, word]) => inclusions.some((i) => i.toLowerCase().includes(word.toLowerCase())) && !doneCats.has(cat) && !(cat === "availability" && byAsset.some((b) => b.total > 0)) && !(cat === "ssl" && byAsset.some((b) => b.total > 0))).map(([cat]) => activityCategoryLabel[cat]!);
  if (!byAsset.length && shown.some((a) => a.kind === "WEBSITE")) notChecked.unshift("Automatic availability checks (monitoring is not switched on)");
  const b = term ? await allowanceOf(db, term.id) : null;
  return {
    client, period: { start: ymd(start), end: ymd(end), label: `${fmtDate(start)} to ${fmtDate(end)}` },
    coverage: agreement && term ? { agreement: agreement.reference, plan: term.termVersion.planName, until: fmtDate(new Date(term.endsOn.getTime() - DAY)), inclusions: term.termVersion.inclusions } : null,
    assets: shown.map((a) => ({ name: a.name, kind: assetKindLabel[a.kind] ?? a.kind, url: a.url, health: a.monitor ? healthLabel[a.health]! : "Not monitored", lastChecked: a.lastCheckedAt ? fmtDate(a.lastCheckedAt) : null, monitored: a.monitor })),
    activities: acts.map((a) => ({ date: fmtDate(a.performedOn), category: activityCategoryLabel[a.category] ?? a.category, title: a.title, outcome: a.outcome, status: activityStatusLabel[a.status]! })),
    checks: byAsset,
    services: services.map((s) => ({ name: s.name, kind: serviceKindLabel[s.kind]!, expires: s.expiresOn ? fmtDate(s.expiresOn) : null, verified: s.lastVerifiedOn ? fmtDate(s.lastVerifiedOn) : null, responsibility: s.responsibility === "CLIENT" ? "You" : "Works Beyond", status: s.status })),
    allowance: b,
    requests: { completed: requests.filter((r) => r.status === "COMPLETED" && r.completedAt && r.completedAt >= start && r.completedAt < endInclusive).map((r) => ({ ref: r.reference, title: r.title, date: fmtDate(r.completedAt!) })), open: requests.filter((r) => !["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status)).map((r) => ({ ref: r.reference, title: r.title, status: requestStatusLabel[r.status]! })) },
    renewals: renewals.map((r) => ({ what: r.service?.name ?? r.agreement?.title ?? "", category: renewalCategoryLabel[r.category]!, date: fmtDate(r.dueOn), amount: r.amountMinor ? formatMoney(r.amountMinor, r.currency) : null })),
    notChecked,
  };
}

const reportSchema = z.object({ kind: z.enum(["MONTHLY", "QUARTERLY", "ANNUAL", "RENEWAL"]), periodEnd: optionalDate, agreementId: optionalText(40) });
/** Drafts a report from what is recorded. The owner adds a summary and recommendations, then publishes. */
export async function createReport(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(reportSchema, raw);
  const end = v.periodEnd ?? new Date(today().getTime() - DAY);
  if (end > today()) throw new AppError("INVALID", "A report covers time that has passed.", { periodEnd: "Today or earlier." });
  if (v.agreementId && !(await db.careAgreement.findFirst({ where: { id: v.agreementId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose this client's AMC.", { agreementId: "Not this client's AMC." });
  return draftReport(actor, clientId, v.kind, end, v.agreementId ?? null);
}

export async function draftReport(actor: Actor | null, clientId: string, kind: "MONTHLY" | "QUARTERLY" | "ANNUAL" | "RENEWAL", end: Date, agreementIdIn: string | null) {
  const start = new Date(addMonths(new Date(end.getTime() + DAY), -kindMonths[kind]).getTime());
  const agreementId = agreementIdIn ?? (await db.careAgreement.findFirst({ where: { clientId, status: "OPEN" }, orderBy: { createdAt: "desc" }, select: { id: true } }))?.id ?? null;
  const data = await buildReport(clientId, start, end, agreementId);
  return db.$transaction(async (tx) => {
    const reference = formatRef("WB-CR", await nextNumber(tx, "care-report"));
    const r = await tx.careReport.create({ data: { reference, clientId, agreementId, kind, periodStart: start, periodEnd: end, data: data as unknown as Prisma.InputJsonValue, createdById: actor?.userId ?? null }, select: { id: true } });
    await audit(actor, { action: "care.report_created", entityType: "CareReport", entityId: r.id, clientId, details: { reference, kind, start: ymd(start), end: ymd(end) } }, tx);
    return r;
  });
}

export async function updateReport(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ summary: optionalText(4000), recommendations: optionalText(4000), refresh: z.enum(["on"]).optional() }), raw);
  refuseSecrets({ summary: v.summary, recommendations: v.recommendations });
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_reports", id);
    const r = await tx.careReport.findUniqueOrThrow({ where: { id } });
    if (r.status !== "DRAFT") throw new AppError("CONFLICT", "A published report cannot change. Create a new one.");
    const data = v.refresh ? ((await buildReport(r.clientId, r.periodStart, r.periodEnd, r.agreementId)) as unknown as Prisma.InputJsonValue) : undefined;
    await tx.careReport.update({ where: { id }, data: { summary: v.summary ?? null, recommendations: v.recommendations ?? null, ...(data ? { data } : {}), version: { increment: 1 } } });
  });
}

const esc = (s: string | null | undefined) => (s ?? "").replace(/\|/g, "/").replace(/\n+/g, " ").trim();
function reportMarkup(r: { reference: string; kind: string; summary: string | null; recommendations: string | null }, d: ReportData) {
  const out: string[] = [`# Website care report`, "", `**${d.client.companyName}** (${d.client.reference}) · ${reportKindLabel[r.kind]} report · ${d.period.label}`, ""];
  if (r.summary) out.push("## Summary", "", r.summary, "");
  out.push("## Coverage", "");
  if (d.coverage) { out.push(`${d.coverage.plan}, agreement ${d.coverage.agreement}, current year until ${d.coverage.until}.`, "", ...d.coverage.inclusions.map((i) => `- ${i}`), ""); }
  else out.push("No active maintenance agreement in this period.", "");
  out.push("## Websites and assets", "", "| Asset | Type | Status | Last check |", "| --- | --- | --- | --- |", ...d.assets.map((a) => `| ${esc(a.name)}${a.url ? ` (${esc(a.url)})` : ""} | ${esc(a.kind)} | ${esc(a.health)} | ${a.lastChecked ?? "Not checked"} |`), "");
  out.push("## Availability checks", "");
  if (d.checks.length) out.push("| Website | Checks | Available | Unavailable | Check failed | Average response |", "| --- | --- | --- | --- | --- | --- |", ...d.checks.map((c) => `| ${esc(c.asset)} | ${c.total} | ${c.available} | ${c.unavailable} | ${c.failed + c.refused} | ${c.avgMs !== null ? `${c.avgMs} ms` : "Not measured"} |`), "", "Checks are periodic (a few times a day), not continuous. A check that failed means we could not tell, not that the site was down.", "");
  else out.push("No automatic checks ran in this period.", "");
  out.push("## Maintenance work recorded", "");
  if (d.activities.length) out.push("| Date | Area | Work | Outcome |", "| --- | --- | --- | --- |", ...d.activities.map((a) => `| ${a.date} | ${esc(a.category)} | ${esc(a.title)} | ${esc(a.outcome ?? a.status)} |`), "");
  else out.push("No maintenance work was recorded in this period.", "");
  if (d.notChecked.length) out.push("## Not checked in this period", "", ...d.notChecked.map((n) => `- ${n}`), "");
  out.push("## Website updates", "");
  if (d.allowance) out.push(`Complimentary minor updates this year: ${d.allowance.granted} included, ${d.allowance.used} used, ${d.allowance.reserved} in progress, ${d.allowance.remaining} remaining.`, "");
  if (d.requests.completed.length) out.push("| Completed | Request | Date |", "| --- | --- | --- |", ...d.requests.completed.map((q) => `| ${q.ref} | ${esc(q.title)} | ${q.date} |`), "");
  else out.push("No update requests were completed in this period.", "");
  if (d.requests.open.length) out.push("Still open:", "", ...d.requests.open.map((q) => `- ${q.ref}: ${q.title} (${q.status})`), "");
  out.push("## Domains, hosting and services", "");
  if (d.services.length) out.push("| Service | Type | Valid until | Last verified | Renewed by |", "| --- | --- | --- | --- | --- |", ...d.services.map((s) => `| ${esc(s.name)} | ${s.kind} | ${s.expires ?? "Date to confirm"} | ${s.verified ?? "Not verified"} | ${s.responsibility} |`), "");
  else out.push("No services recorded.", "");
  if (d.renewals.length) out.push("## Coming up", "", ...d.renewals.map((x) => `- ${x.category}: ${x.what}, ${x.date}${x.amount ? `, ${x.amount}` : ""}`), "");
  if (r.recommendations) out.push("## Recommendations", "", r.recommendations, "");
  out.push("This report lists only work and checks that were actually recorded. Monitoring and maintenance reduce risk but cannot guarantee uptime or security.");
  return out.join("\n");
}

export async function publishReport(actor: Actor | null, id: string, notify: boolean) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_reports", id);
    const r = await tx.careReport.findUniqueOrThrow({ where: { id } });
    if (r.status !== "DRAFT") throw new AppError("CONFLICT", "Already published.");
    const d = r.data as unknown as ReportData;
    const doc = await appendSystemDocumentVersion(tx, { documentId: null, type: "CARE_REPORT", title: `Website care report ${r.reference}, ${d.period.label}`.slice(0, 200), clientId: r.clientId, projectId: null, body: reportMarkup(r, d), data: { ref: r.reference, issuedOn: `${ymd(today())}T00:00:00Z`, meta: [["Report", r.reference], ["Client", d.client.companyName], ["Period", d.period.label]] } as Prisma.InputJsonValue, actorId: actor.userId });
    await tx.careReport.update({ where: { id }, data: { status: "PUBLISHED", publishedAt: new Date(), documentId: doc.documentId, version: { increment: 1 } } });
    if (notify) await notifyClient(tx, r.clientId, { kind: "care.report", title: `Website care report: ${d.period.label}`, href: `/portal/care`, key: `report:${id}`, email: { subject: `Your website care report, ${d.period.label}`, heading: "Your website care report", intro: `Your ${reportKindLabel[r.kind]!.toLowerCase()} website care report for ${d.period.label} is ready. It shows the work and checks recorded for your website.`, cta: "Read the report" } });
    await audit(actor, { action: "care.report_published", entityType: "CareReport", entityId: id, clientId: r.clientId, details: { documentId: doc.documentId, notified: notify } }, tx);
  });
}

export async function listReports(actor: Actor | null, clientId?: string) {
  assertAdmin(actor);
  return db.careReport.findMany({ where: clientId ? { clientId } : {}, orderBy: { createdAt: "desc" }, take: 100, include: { client: { select: { companyName: true } } } });
}
export async function getReport(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.careReport.findUnique({ where: { id }, include: { client: { select: { id: true, companyName: true } }, document: { select: { id: true, versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true } } } } } });
  if (!r) throw notFound("Report");
  return { ...r, view: r.data as unknown as ReportData, markup: reportMarkup(r, r.data as unknown as ReportData) };
}

/* ─── What the client sees ───────────────────────────────────────────────── */

export async function ownCareRecords(actor: ClientActor) {
  const t = today();
  const [assets, services, activities, reports, renewals, checks] = await Promise.all([
    db.digitalAsset.findMany({ where: { clientId: actor.clientId, archivedAt: null }, select: { id: true, name: true, kind: true, url: true, monitor: true, health: true, lastCheckedAt: true, lastAvailableAt: true, tlsValidTo: true }, orderBy: { createdAt: "asc" } }),
    db.careService.findMany({ where: { clientId: actor.clientId, status: { in: ["ACTIVE", "EXPIRED"] } }, select: { id: true, kind: true, name: true, provider: true, expiresOn: true, responsibility: true, autoRenew: true, status: true, lastVerifiedOn: true }, orderBy: { expiresOn: { sort: "asc", nulls: "last" } } }),
    db.maintenanceActivity.findMany({ where: { clientId: actor.clientId, clientVisible: true, withdrawnAt: null }, orderBy: [{ performedOn: "desc" }, { createdAt: "desc" }], take: 40, select: { id: true, performedOn: true, category: true, title: true, outcome: true, status: true, evidenceFileId: true, asset: { select: { name: true } } } }),
    db.careReport.findMany({ where: { clientId: actor.clientId, status: "PUBLISHED" }, orderBy: { periodEnd: "desc" }, select: { id: true, reference: true, kind: true, periodStart: true, periodEnd: true, documentId: true, document: { select: { versions: { orderBy: { version: "desc" }, take: 1, select: { id: true, pdfStatus: true } } } } } }),
    db.renewal.findMany({ where: { clientId: actor.clientId, status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { lte: new Date(t.getTime() + 120 * DAY) } }, orderBy: { dueOn: "asc" }, select: { id: true, category: true, dueOn: true, status: true, responsibility: true, amountMinor: true, currency: true, service: { select: { name: true } }, agreement: { select: { title: true } }, invoice: { select: { id: true, number: true, status: true } } } }),
    db.healthCheck.groupBy({ by: ["assetId", "result"], where: { asset: { clientId: actor.clientId }, checkedAt: { gte: new Date(Date.now() - 30 * DAY) } }, _count: true }),
  ]);
  return { assets, services, activities, reports, renewals, checks, checkResultLabel };
}
