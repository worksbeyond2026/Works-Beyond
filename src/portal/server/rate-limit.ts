import "server-only";
import { db } from "./db";
import { requestMeta } from "./audit";

/**
 * Fixed-window limiter stored in PostgreSQL (works across serverless instances).
 * Returns false when the caller is over the limit. Keys never contain personal data in clear:
 * the IP is part of the key only, and rows expire with the window.
 */
export async function limit(key: string, max: number, windowSeconds: number) {
  const now = Date.now();
  const windowStart = now - windowSeconds * 1000;
  const rows = await db.$queryRaw<{ count: number }[]>`
    INSERT INTO rate_limits (id, key, count, last_request) VALUES (gen_random_uuid()::text, ${key}, 1, ${now})
    ON CONFLICT (key) DO UPDATE SET
      count = CASE WHEN rate_limits.last_request < ${windowStart} THEN 1 ELSE rate_limits.count + 1 END,
      last_request = CASE WHEN rate_limits.last_request < ${windowStart} THEN ${now} ELSE rate_limits.last_request END
    RETURNING count`;
  return (rows[0]?.count ?? 0) <= max;
}

export async function limitByIp(scope: string, max: number, windowSeconds: number) {
  const { ip } = await requestMeta();
  return limit(`app:${scope}:${ip ?? "unknown"}`, max, windowSeconds);
}
