import "server-only";
import { db } from "../db";
import { notifyAdmins, notifyClient } from "../notify";
import { enqueueJob } from "../jobs/queue";
import { DAY, today, ymd } from "./common";
import { endFinishedTerms } from "./amc";
import { evaluateRenewals } from "./renewals";
import { draftReport } from "./maintenance";

/** Queues today's care run once (the dedupe key is the date in India), whatever the tick frequency. */
export async function queueDailyCare() {
  await db.$transaction(async (tx) => { await enqueueJob(tx, { type: "care.daily", payload: { day: ymd(today()) }, dedupeKey: `care.daily:${ymd(today())}` }); });
}

/** Follow ups for requests waiting too long, on either side. Each alert is sent once per wait. */
async function requestFollowUps() {
  const t = Date.now();
  const waitingOnClient = await db.updateRequest.findMany({ where: { status: { in: ["NEEDS_INFO", "READY_FOR_REVIEW"] }, updatedAt: { lt: new Date(t - 5 * DAY) } }, select: { id: true, clientId: true, reference: true, status: true, version: true } });
  for (const r of waitingOnClient) await db.$transaction((tx) => notifyClient(tx, r.clientId, { kind: "care.request", title: r.status === "NEEDS_INFO" ? `We are waiting for your reply: ${r.reference}` : `Please review: ${r.reference}`, href: `/portal/care/requests/${r.id}`, key: `ur:${r.id}:nudge:${r.version}`, email: { subject: r.status === "NEEDS_INFO" ? `A quick reply needed on ${r.reference}` : `Please check your website update ${r.reference}`, heading: r.status === "NEEDS_INFO" ? "We are waiting for a few details" : "Your update is ready for review", intro: r.status === "NEEDS_INFO" ? "Your website update is on hold until we hear back from you. Reply in the portal when you can." : "Your website update is done. Please confirm it, or tell us what still needs changing.", cta: "Open the request" } }));
  const waitingOnUs = await db.updateRequest.findMany({ where: { status: { in: ["SUBMITTED", "UNDER_REVIEW"] }, updatedAt: { lt: new Date(t - 2 * DAY) } }, select: { id: true, clientId: true, reference: true, version: true, client: { select: { companyName: true } } } });
  for (const r of waitingOnUs) await db.$transaction((tx) => notifyAdmins(tx, { kind: "care.request", title: `Waiting for review: ${r.reference}`, body: r.client.companyName, href: `/admin/care/requests/${r.id}`, key: `ur:${r.id}:waiting:${r.version}`, clientId: r.clientId }));
  return waitingOnClient.length + waitingOnUs.length;
}

/** Drafts last month's care report for each client with a confirmed AMC year. Drafts only: the owner reviews and publishes. */
async function monthlyDrafts() {
  const t = today();
  const end = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), 1) - DAY);
  const terms = await db.careTerm.findMany({ where: { status: { in: ["ACTIVE", "ENDED"] }, startsOn: { lte: end }, endsOn: { gt: end }, agreement: { status: "OPEN" } }, select: { agreementId: true, agreement: { select: { clientId: true } } } });
  let made = 0;
  for (const x of terms) {
    const exists = await db.careReport.findFirst({ where: { clientId: x.agreement.clientId, kind: "MONTHLY", periodEnd: end }, select: { id: true } });
    if (exists) continue;
    await draftReport(null, x.agreement.clientId, "MONTHLY", end, x.agreementId);
    made++;
  }
  if (made) await db.$transaction((tx) => notifyAdmins(tx, { kind: "care.report", title: `${made} monthly care report${made === 1 ? "" : "s"} drafted`, body: "Review, add a summary and publish.", href: "/admin/care/reports", key: `reports:${ymd(end)}` }));
  return made;
}

export async function runDailyCare() {
  const ended = await endFinishedTerms();
  const renewals = await evaluateRenewals();
  const followUps = await requestFollowUps();
  const reports = await monthlyDrafts();
  return { ended, ...renewals, followUps, reports };
}
