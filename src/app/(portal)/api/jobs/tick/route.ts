import { timingSafeEqual } from "node:crypto";
import { env } from "@/portal/server/env";
import { runDueJobs } from "@/portal/server/jobs/worker";
import { expireOffers } from "@/portal/server/offers/service";
import { remindInvoices, repeatInvoices } from "@/portal/server/billing/service";
import { reconcileRazorpay } from "@/portal/server/payments/service";
import { cleanupFiles } from "@/portal/server/files/service";
import { remindDeliverables } from "@/portal/server/deliverables/service";
import { billRetainers, retainerHousekeeping } from "@/portal/server/retainers/service";
import { queueDailyCare } from "@/portal/server/care/daily";
import { runHealthChecks } from "@/portal/server/care/health";

export const maxDuration = 60;

/** Scheduled worker tick. Call every few minutes with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: Request) {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET ?? ""}`);
  if (!env.CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const expired = await expireOffers();
  const [reminded, repeated, reconciled] = [await remindInvoices(), await repeatInvoices(), await reconcileRazorpay()];
  // Retainer invoices are drafted for the owner to issue; nothing is charged automatically.
  const [retainerInvoices, renewalNotices, deliverableReminders] = [await billRetainers(), await retainerHousekeeping(), await remindDeliverables()];
  const files = await cleanupFiles();
  // Renewal reminders, AMC year ends and report drafts run once a day as a job; website checks a few per tick.
  await queueDailyCare();
  const websiteChecks = await runHealthChecks({ max: 2, deadlineMs: 20_000 });
  const result = await runDueJobs({ limit: 50, deadlineMs: 30_000 });
  return Response.json({ ...result, websiteChecks, expiredOffers: expired, invoiceReminders: reminded, repeatedInvoices: repeated, reconciled, retainerInvoices, renewalNotices, deliverableReminders, files }, { headers: { "cache-control": "no-store" } });
}
