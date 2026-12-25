"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/portal/server/auth/session";
import { addClientComment, approveVersion, confirmReceived, requestChanges } from "@/portal/server/deliverables/service";
import { decideChange } from "@/portal/server/deliverables/changes";
import { clientReply, openRequest } from "@/portal/server/support/service";
import { submitFeedback } from "@/portal/server/projects/automation";
import { limit } from "@/portal/server/rate-limit";
import { AppError } from "@/portal/server/errors";

const throttle = async (key: string, n: number, s: number) => { if (!(await limit(key, n, s))) throw new AppError("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."); };
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

/** The client is always the signed in contact; ids in forms only say which record, never whose. */
const done = (message: string, ...paths: string[]): FormState => { kickJobs(); for (const p of paths) revalidatePath(p); return { ok: true, message }; };

export async function decideDeliverableAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  const v = echo(f);
  try {
    await throttle(`deliverable-decide:${me.userId}`, 20, 600);
    if (v.decision === "approve") await approveVersion(me, id, v);
    else await requestChanges(me, id, v, v.decision === "reject" ? "reject" : "changes");
  } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/portal/deliverables/${id}`);
  redirect(`/portal/deliverables/${id}?done=${v.decision === "approve" ? "approved" : v.decision === "reject" ? "rejected" : "changes"}`);
}
export async function clientCommentAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  try { await throttle(`comment:${me.userId}`, 30, 600); await addClientComment(me, id, echo(f)); } catch (e) { return fail(e, f); }
  return done("Comment sent. We will reply here.", `/portal/deliverables/${id}`);
}
export async function confirmReceivedAction(id: string): Promise<ActionResult<{ href?: string }>> {
  const me = await requireClient();
  try { await confirmReceived(me, id); } catch (e) { return toActionError(e); }
  kickJobs();
  revalidatePath(`/portal/deliverables/${id}`);
  return { ok: true, data: { href: `/portal/deliverables/${id}?done=received` } };
}
export async function decideChangeAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  const v = echo(f);
  try { await throttle(`change-decide:${me.userId}`, 20, 600); await decideChange(me, id, v); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/portal/changes/${id}`);
  redirect(`/portal/changes/${id}?done=${v.decision === "accept" ? "accepted" : "declined"}`);
}
export async function openSupportAction(_s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  let id: string;
  try { await throttle(`support-open:${me.userId}`, 10, 3600); id = (await openRequest(me, echo(f, ["fileIds"]))).id; } catch (e) { return fail(e, f, ["fileIds"]); }
  kickJobs();
  redirect(`/portal/support/${id}?opened=1`);
}
export async function supportReplyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  try { await throttle(`support-reply:${me.userId}`, 30, 600); await clientReply(me, id, echo(f, ["fileIds"])); } catch (e) { return fail(e, f, ["fileIds"]); }
  return done("Sent. We will reply here and by email.", `/portal/support/${id}`);
}

export async function feedbackAction(projectId: string, _s: FormState, f: FormData): Promise<FormState> {
  const me = await requireClient();
  try { await throttle(`feedback:${me.userId}`, 10, 3600); await submitFeedback(me, projectId, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/portal/projects/${projectId}`);
  redirect(`/portal/projects/${projectId}?done=feedback#feedback`);
}
