"use server";
import { redirect } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";
import { acceptTerms } from "@/portal/server/care/amc";
import { clientCancel, clientReply, clientReview, submitRequest } from "@/portal/server/care/requests";

/* The client's own care actions. The client id always comes from the session, never from the form. */

export async function acceptTermsAction(agreementId: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await acceptTerms(await requireClient(), agreementId, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  redirect("/portal/care?done=accepted");
}
export async function submitRequestAction(_s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await submitRequest(await requireClient(), { ...echo(f, ["fileIds"]), fileIds: f.getAll("fileIds").map(String) })).id; } catch (e) { return fail(e, f, ["fileIds"]); }
  kickJobs();
  redirect(`/portal/care/requests/${id}?done=sent`);
}
export async function replyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await clientReply(await requireClient(), id, { ...echo(f, ["fileIds"]), fileIds: f.getAll("fileIds").map(String) }); } catch (e) { return fail(e, f, ["fileIds"]); }
  kickJobs();
  redirect(`/portal/care/requests/${id}?done=replied`);
}
export async function reviewAction(id: string, approve: boolean, _s: FormState, f: FormData): Promise<FormState> {
  try { await clientReview(await requireClient(), id, approve, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  redirect(`/portal/care/requests/${id}?done=${approve ? "approved" : "changes"}`);
}
export async function cancelRequestAction(id: string): Promise<ActionResult<{ href?: string }>> {
  try { await clientCancel(await requireClient(), id); } catch (e) { return toActionError(e); }
  kickJobs();
  return { ok: true, data: { href: `/portal/care/requests/${id}?done=cancelled` } };
}
