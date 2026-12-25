import "server-only";
import type { Tx } from "./db";

/**
 * Allocates the next number for a sequence atomically (safe under concurrent requests:
 * the row lock taken by INSERT ... ON CONFLICT DO UPDATE serializes callers).
 * Call inside the same transaction that creates the record, so a rolled back create
 * does not consume a number.
 */
export async function nextNumber(tx: Tx, key: string): Promise<number> {
  const rows = await tx.$queryRaw<{ value: number }[]>`
    INSERT INTO counters (key, value) VALUES (${key}, 1)
    ON CONFLICT (key) DO UPDATE SET value = counters.value + 1
    RETURNING value`;
  const v = rows[0]?.value;
  if (!v) throw new Error("counter allocation failed");
  return v;
}

export const formatRef = (prefix: string, n: number, width = 4) => `${prefix}-${String(n).padStart(width, "0")}`;
