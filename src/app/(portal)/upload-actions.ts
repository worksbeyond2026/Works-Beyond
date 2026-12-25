"use server";
import { getActor } from "@/portal/server/auth/session";
import { completeUpload, requestUpload } from "@/portal/server/files/service";
import { limit } from "@/portal/server/rate-limit";
import { AppError } from "@/portal/server/errors";

const throttle = async (key: string, n: number, s: number) => { if (!(await limit(key, n, s))) throw new AppError("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."); };
import { toActionError, type ActionResult } from "@/portal/server/errors";

/** Server actions behind the upload widget. Every check (who, where, how big) happens in the service. */
export async function requestUploadAction(input: { purpose: "deliverable" | "support" | "onboarding" | "care"; targetId?: string; filename: string; size: number }): Promise<ActionResult<{ fileId: string; url: string }>> {
  try {
    const actor = await getActor();
    if (actor) await throttle(`upload:${actor.userId}`, 60, 3600);
    const r = await requestUpload(actor, input);
    return { ok: true, data: { fileId: r.fileId, url: r.url } };
  } catch (e) {
    return toActionError(e);
  }
}

/** Also used to poll a large file that is still being checked: it only reports for the uploader. */
export async function completeUploadAction(fileId: string): Promise<ActionResult<{ status: string; reason: string | null }>> {
  try {
    const s = await completeUpload(await getActor(), String(fileId).slice(0, 40));
    return { ok: true, data: { status: s.status, reason: s.rejectReason } };
  } catch (e) {
    return toActionError(e);
  }
}
