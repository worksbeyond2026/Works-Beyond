import "server-only";
import { log } from "../log";
import { randomUUID } from "node:crypto";
import { db } from "../db";
import { handlers } from "./handlers";

const LEASE_SECONDS = 120;

/** Exponential backoff: 30s, 2m, 8m, 32m, ~2h, capped at 6h. */
export const backoffSeconds = (attempt: number) => Math.min(30 * 4 ** Math.max(0, attempt - 1), 6 * 3600);

type Claimed = { id: string; type: string; payload: unknown; attempts: number; max_attempts: number };

/**
 * Claims due jobs with FOR UPDATE SKIP LOCKED (safe with several workers), runs them, and
 * records the outcome. Jobs whose lease expired (a crashed worker) are picked up again.
 */
export async function runDueJobs({ limit = 10, deadlineMs = 25_000 } = {}) {
  const workerId = randomUUID();
  const started = Date.now();
  let processed = 0;
  let failed = 0;

  while (processed + failed < limit && Date.now() - started < deadlineMs) {
    // Timestamps are stored as UTC without a zone (Prisma's convention), so compare against
    // UTC explicitly: plain now() would follow the database's time zone setting.
    const batch = await db.$queryRaw<Claimed[]>`
      UPDATE jobs SET status = 'RUNNING', locked_by = ${workerId},
             locked_until = (now() AT TIME ZONE 'UTC') + make_interval(secs => ${LEASE_SECONDS}),
             attempts = attempts + 1, updated_at = (now() AT TIME ZONE 'UTC')
      WHERE id IN (
        SELECT id FROM jobs
        WHERE (status IN ('PENDING','FAILED') AND run_at <= (now() AT TIME ZONE 'UTC'))
           OR (status = 'RUNNING' AND locked_until < (now() AT TIME ZONE 'UTC'))
        ORDER BY run_at
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING id, type, payload, attempts, max_attempts`;
    const job = batch[0];
    if (!job) break;

    const handler = handlers[job.type];
    try {
      if (!handler) throw new Error(`no handler for job type ${job.type}`);
      await handler(job.payload as never);
      await db.job.update({ where: { id: job.id }, data: { status: "SUCCEEDED", completedAt: new Date(), lockedBy: null, lockedUntil: null, lastError: null } });
      processed++;
    } catch (err) {
      const dead = job.attempts >= job.max_attempts;
      await db.job.update({
        where: { id: job.id },
        data: {
          status: dead ? "DEAD" : "FAILED",
          runAt: new Date(Date.now() + backoffSeconds(job.attempts) * 1000),
          lockedBy: null,
          lockedUntil: null,
          lastError: (err instanceof Error ? err.message : "unknown error").slice(0, 500),
        },
      });
      failed++;
      log(dead ? "error" : "warn", dead ? "job.dead" : "job.failed", { jobId: job.id, type: job.type, attempt: job.attempts, error: err instanceof Error ? err : "unknown" });
    }
  }
  if (processed || failed) log("info", "jobs.run", { workerId, processed, failed, ms: Date.now() - started });
  return { processed, failed };
}

/** Admin action: put a dead or failed job back in the queue. */
export async function retryJob(id: string) {
  await db.job.updateMany({ where: { id, status: { in: ["DEAD", "FAILED"] } }, data: { status: "PENDING", runAt: new Date(), attempts: 0, lastError: null } });
}
