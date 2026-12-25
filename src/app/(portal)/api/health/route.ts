import { timingSafeEqual } from "node:crypto";
import { db } from "@/portal/server/db";
import { env } from "@/portal/server/env";
import { configuration } from "@/portal/server/system/service";

const noStore = { "cache-control": "no-store" };

function authorized(req: Request) {
  const want = env.CRON_SECRET ? Buffer.from(`Bearer ${env.CRON_SECRET}`) : null;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  return !!want && want.length === got.length && timingSafeEqual(want, got);
}

/**
 * Liveness and database readiness for uptime monitors. Reveals no versions, hosts or error details.
 * With ?ready=1 and the CRON_SECRET bearer it also reports whether each service is configured and
 * whether background work is keeping up (names and booleans only).
 */
export async function GET(req: Request) {
  const started = Date.now();
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    return Response.json({ status: "degraded", database: "unavailable" }, { status: 503, headers: noStore });
  }
  const ms = Date.now() - started;
  if (new URL(req.url).searchParams.get("ready") !== "1") return Response.json({ status: "ok", database: "ok", ms }, { headers: noStore });
  if (!authorized(req)) return Response.json({ error: "unauthorized" }, { status: 401, headers: noStore });
  const c = configuration();
  const [dead, oldest] = await Promise.all([
    db.job.count({ where: { status: "DEAD", dismissedAt: null } }),
    db.job.findFirst({ where: { status: { in: ["PENDING", "FAILED"] }, runAt: { lte: new Date() } }, orderBy: { runAt: "asc" }, select: { runAt: true } }),
  ]);
  const lagSeconds = oldest ? Math.round((Date.now() - oldest.runAt.getTime()) / 1000) : 0;
  const ready = c.mailOk && c.storageOk && c.cron && lagSeconds < 900;
  return Response.json(
    { status: ready ? "ready" : "attention", database: "ok", ms, mail: c.mailOk, storage: c.storageOk, cron: c.cron, payments: c.razorpay, deadJobs: dead, queueLagSeconds: lagSeconds },
    { status: ready ? 200 : 503, headers: noStore },
  );
}
