import { log } from "./log";
/**
 * Expected business errors. Their messages are safe to show to the user.
 * Anything else is treated as an internal error and shown as a generic message.
 */
export class AppError extends Error {
  constructor(
    public readonly code: "UNAUTHENTICATED" | "FORBIDDEN" | "NOT_FOUND" | "CONFLICT" | "INVALID" | "RATE_LIMITED" | "STALE",
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const notFound = (what = "Record") => new AppError("NOT_FOUND", `${what} not found.`);
export const forbidden = () => new AppError("FORBIDDEN", "You do not have access to this.");

export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fields?: Record<string, string> };

/** Converts a thrown error into a safe ActionResult. Internal errors are logged, not exposed. */
export function toActionError(err: unknown): { ok: false; error: string; fields?: Record<string, string> } {
  if (err instanceof AppError) return { ok: false, error: err.message, fields: err.fields };
  log("error", "action.unexpected", { error: err instanceof Error ? err : "unknown" });
  return { ok: false, error: "Something went wrong. Please try again." };
}
