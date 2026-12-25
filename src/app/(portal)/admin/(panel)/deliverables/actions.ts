"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import * as D from "@/portal/server/deliverables/service";
import * as C from "@/portal/server/deliverables/changes";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

const form = (f: FormData) => echo(f) as Record<string, string>;
const ok = (message: string, ...paths: string[]): FormState => { kickJobs(); for (const p of paths) revalidatePath(p); return { ok: true, message }; };
async function op(fn: () => Promise<unknown>, message: string, ...paths: string[]): Promise<ActionResult<{ href?: string }>> {
  try { await fn(); } catch (e) { return toActionError(e); }
  kickJobs();
  for (const p of paths) revalidatePath(p);
  return { ok: true, message };
}

/* Deliverables */
export async function createDeliverableAction(projectId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await D.createDeliverable(await getActor(), projectId, form(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/deliverables/${id}?created=1`);
}
export async function updateDeliverableAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await D.updateDeliverable(await getActor(), id, form(f)); } catch (e) { return fail(e, f); }
  return ok("Saved.", `/admin/deliverables/${id}`);
}
export async function saveDraftVersionAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await D.saveDraftVersion(await getActor(), id, form(f)); } catch (e) { return fail(e, f); }
  return ok("Draft saved.", `/admin/deliverables/${id}`);
}
export async function adminCommentAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await D.addAdminComment(await getActor(), id, form(f)); } catch (e) { return fail(e, f); }
  return ok("Comment posted. The client has been told.", `/admin/deliverables/${id}`);
}
export async function deliverableOpAction(id: string, o: "submit" | "new-version" | "delivered" | "delete"): Promise<ActionResult<{ href?: string }>> {
  const actor = await getActor();
  if (o === "delete") {
    try { await D.deleteDraftDeliverable(actor, id); } catch (e) { return toActionError(e); }
    revalidatePath("/admin/deliverables");
    return { ok: true, data: { href: "/admin/deliverables" } };
  }
  const run = { submit: () => D.submitVersion(actor, id), "new-version": () => D.startNewVersion(actor, id), delivered: () => D.markDelivered(actor, id) }[o];
  const r = await op(run, "", `/admin/deliverables/${id}`, "/admin/deliverables");
  // The button that was clicked disappears with the new state, so the page shows the result instead.
  return r.ok ? { ok: true, data: { href: `/admin/deliverables/${id}?done=${o}` } } : r;
}
export async function removeDraftFileAction(id: string, fileId: string) {
  const actor = await getActor();
  return op(() => D.removeDraftFile(actor, id, fileId), "File removed.", `/admin/deliverables/${id}`);
}

/* Change requests */
export async function createChangeAction(projectId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await C.createChangeRequest(await getActor(), projectId, form(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/changes/${id}?created=1`);
}
export async function updateChangeAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await C.updateChangeRequest(await getActor(), id, form(f)); } catch (e) { return fail(e, f); }
  return ok("Draft saved.", `/admin/changes/${id}`);
}
export async function changeOpAction(id: string, o: "send" | "withdraw" | "invoice" | "delete"): Promise<ActionResult<{ href?: string }>> {
  const actor = await getActor();
  try {
    if (o === "invoice") { const r = await C.invoiceChange(actor, id); revalidatePath(`/admin/changes/${id}`); return { ok: true, data: { href: `/admin/invoices/${r.invoiceId}` } }; }
    if (o === "delete") { const r = await C.deleteDraftChange(actor, id); return { ok: true, data: { href: `/admin/projects/${r.projectId}` } }; }
  } catch (e) { return toActionError(e); }
  const r = await op(() => (o === "send" ? C.sendChangeRequest(actor, id) : C.withdrawChange(actor, id)), "", `/admin/changes/${id}`);
  return r.ok ? { ok: true, data: { href: `/admin/changes/${id}?done=${o}` } } : r;
}
