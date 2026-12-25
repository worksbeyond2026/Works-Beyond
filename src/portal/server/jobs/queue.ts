import "server-only";
import type { Prisma } from "@/portal/generated/prisma/client";
import type { Tx } from "../db";

export type JobInput = { type: string; payload: Prisma.InputJsonValue; runAt?: Date; dedupeKey?: string; maxAttempts?: number };

/**
 * Adds a job inside the caller's transaction (outbox pattern): the job exists if and only if
 * the business change committed. A repeated dedupeKey is ignored, so retries cannot duplicate work.
 */
export async function enqueueJob(tx: Tx, job: JobInput) {
  if (job.dedupeKey) {
    const found = await tx.job.findUnique({ where: { dedupeKey: job.dedupeKey }, select: { id: true } });
    if (found) return found.id;
  }
  const created = await tx.job.create({
    data: { type: job.type, payload: job.payload, runAt: job.runAt ?? new Date(), dedupeKey: job.dedupeKey, maxAttempts: job.maxAttempts ?? 6 },
    select: { id: true },
  });
  return created.id;
}
