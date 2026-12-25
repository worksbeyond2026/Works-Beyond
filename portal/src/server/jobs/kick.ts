import "server-only";
import { log } from "../log";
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
      log("error", "jobs.kick_failed", { error: err instanceof Error ? err : "unknown" });
    }
  });
}
