import "server-only";
import { db } from "../db";
import { assertAdmin, type Actor } from "../auth/policy";
import { DAY, today } from "./common";

/**
 * AMC and renewal figures from real records. Expected revenue (renewals not yet invoiced), invoiced
 * revenue and collected revenue are always kept apart: a renewal is not income until it is paid.
 */
export async function careAnalytics(actor: Actor | null, period: "12m" | "fy" = "12m") {
  assertAdmin(actor);
  const t = today();
  const fyStartYear = t.getUTCMonth() >= 3 ? t.getUTCFullYear() : t.getUTCFullYear() - 1;
  const from = period === "fy" ? new Date(Date.UTC(fyStartYear, 3, 1)) : new Date(Date.UTC(t.getUTCFullYear() - 1, t.getUTCMonth(), t.getUTCDate() + 1));
  const monthStart = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1));
  const monthEnd = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1));
  const in30 = new Date(t.getTime() + 30 * DAY);
  const in365 = new Date(t.getTime() + 365 * DAY);

  const [money] = await db.$queryRaw<{ invoiced: bigint | null; invoicedCount: bigint; collected: bigint | null; outstanding: bigint | null; runRate: bigint | null; expected: bigint | null; expectedCount: bigint; quoted: bigint | null }[]>`
    SELECT
      (SELECT SUM(i.total_minor) FROM care_terms ct JOIN invoices i ON i.id = ct.invoice_id WHERE i.status NOT IN ('DRAFT','CANCELLED') AND i.issue_date >= ${from}) AS invoiced,
      (SELECT COUNT(*) FROM care_terms ct JOIN invoices i ON i.id = ct.invoice_id WHERE i.status NOT IN ('DRAFT','CANCELLED') AND i.issue_date >= ${from}) AS "invoicedCount",
      (SELECT SUM(p.amount_minor - p.refunded_minor) FROM care_terms ct JOIN payments p ON p.invoice_id = ct.invoice_id WHERE p.status = 'CONFIRMED' AND p.paid_on >= ${from}) AS collected,
      (SELECT SUM(i.total_minor - i.paid_minor - i.credited_minor) FROM care_terms ct JOIN invoices i ON i.id = ct.invoice_id WHERE i.status IN ('ISSUED','PARTIALLY_PAID')) AS outstanding,
      (SELECT SUM(v.fee_minor - v.discount_minor) FROM care_terms ct JOIN care_agreement_versions v ON v.id = ct.version_id JOIN care_agreements a ON a.id = ct.agreement_id
         WHERE ct.status = 'ACTIVE' AND ct.starts_on <= ${t} AND ct.ends_on > ${t} AND a.status = 'OPEN') AS "runRate",
      (SELECT SUM(x.fee) FROM (
         SELECT DISTINCT ON (r.id) (v.fee_minor - v.discount_minor) AS fee FROM renewals r JOIN care_agreements a ON a.id = r.agreement_id
           JOIN care_agreement_versions v ON v.agreement_id = a.id
         WHERE r.category = 'AMC' AND r.status IN ('UPCOMING','INVOICED') AND r.due_on <= ${in365} AND a.status = 'OPEN'
         ORDER BY r.id, v.number DESC) x) AS expected,
      (SELECT COUNT(*) FROM renewals r JOIN care_agreements a ON a.id = r.agreement_id WHERE r.category = 'AMC' AND r.status IN ('UPCOMING','INVOICED') AND r.due_on <= ${in365} AND a.status = 'OPEN') AS "expectedCount",
      (SELECT SUM(p.amount_minor - p.refunded_minor) FROM update_requests u JOIN invoices i ON i.offer_id = u.offer_id JOIN payments p ON p.invoice_id = i.id WHERE p.status = 'CONFIRMED' AND p.paid_on >= ${from}) AS quoted`;

  const [activeClients, clients, dueThisMonth, domains30, hosting30, overdue, cancelled, received, completed, majors, used, ended] = await Promise.all([
    db.client.count({ where: { careAgreements: { some: { status: "OPEN", terms: { some: { status: "ACTIVE", startsOn: { lte: t }, endsOn: { gt: t } } } } } } }),
    db.client.count({ where: { status: { not: "ARCHIVED" }, archivedAt: null } }),
    db.renewal.count({ where: { category: "AMC", status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { gte: monthStart, lt: monthEnd } } }),
    db.renewal.count({ where: { category: "DOMAIN", status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { gte: t, lte: in30 } } }),
    db.renewal.count({ where: { category: "HOSTING", status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { gte: t, lte: in30 } } }),
    db.renewal.count({ where: { status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { lt: t } } }),
    db.careAgreement.count({ where: { cancelledAt: { gte: from } } }),
    db.updateRequest.count({ where: { createdAt: { gte: from } } }),
    db.updateRequest.count({ where: { status: "COMPLETED", completedAt: { gte: from } } }),
    db.updateRequest.count({ where: { classification: "MAJOR", createdAt: { gte: from } } }),
    db.allowanceEntry.count({ where: { kind: "CONSUME", createdAt: { gte: from } } }),
    db.careTerm.findMany({ where: { endsOn: { gte: from, lte: t }, status: { in: ["ACTIVE", "ENDED"] } }, select: { agreementId: true, endsOn: true } }),
  ]);
  // Renewal rate: of the AMC years that ended in the period, how many were followed by a confirmed year.
  // One query for every follow-on year, matched in memory (was one query per ended year).
  const next = ended.length ? await db.careTerm.findMany({
    where: { agreementId: { in: [...new Set(ended.map((e) => e.agreementId))] }, startsOn: { in: [...new Set(ended.map((e) => e.endsOn.getTime()))].map((ms) => new Date(ms)) }, status: { in: ["ACTIVE", "ENDED"] } },
    select: { agreementId: true, startsOn: true },
  }) : [];
  const followed = new Set(next.map((n) => `${n.agreementId}|${n.startsOn.getTime()}`));
  const renewed = ended.filter((e) => followed.has(`${e.agreementId}|${e.endsOn.getTime()}`)).length;
  return {
    from, period,
    activeClients, withoutAmc: Math.max(0, clients - activeClients), dueThisMonth, domains30, hosting30, overdue, cancelled,
    runRateMinor: money?.runRate ?? 0n,
    expectedMinor: money?.expected ?? 0n, expectedCount: Number(money?.expectedCount ?? 0),
    invoicedMinor: money?.invoiced ?? 0n, invoicedCount: Number(money?.invoicedCount ?? 0),
    collectedMinor: money?.collected ?? 0n, outstandingMinor: money?.outstanding ?? 0n, quotedMinor: money?.quoted ?? 0n,
    endedTerms: ended.length, renewedTerms: renewed, renewalRate: ended.length ? Math.round((renewed / ended.length) * 100) : null,
    received, completed, majors, used,
  };
}
