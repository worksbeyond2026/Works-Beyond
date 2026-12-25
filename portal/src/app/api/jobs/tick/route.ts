import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { runDueJobs } from "@/server/jobs/worker";
import { expireOffers } from "@/server/offers/service";

export const maxDuration = 60;

/** Scheduled worker tick. Call every few minutes with `Authorization: Bearer $CRON_SECRET`. */
export async function GET(request: Request) {
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${env.CRON_SECRET ?? ""}`);
  if (!env.CRON_SECRET || given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return new Response("Unauthorized", { status: 401 });
  }
  const expired = await expireOffers();
  const result = await runDueJobs({ limit: 50, deadlineMs: 45_000 });
  return Response.json({ ...result, expiredOffers: expired }, { headers: { "cache-control": "no-store" } });
}
