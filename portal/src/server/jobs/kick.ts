import "server-only";
import { after } from "next/server";
import { runDueJobs } from "./worker";

/**
 * Runs due jobs after the response is sent. Best effort only: the jobs are already saved,
 * so if this is lost (crash, timeout), the scheduled tick (/api/jobs/tick) picks them up.
 */
export function kickJobs() {
  after(async () => {
    try {
      await runDueJobs({ limit: 5, deadlineMs: 10_000 });
    } catch (err) {
      console.error("[jobs] kick failed", err instanceof Error ? err.message : "unknown");
    }
  });
}
