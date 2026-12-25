"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { createRetainer, recordUsage, renewRetainer, setRetainerState, updateRetainer } from "@/portal/server/retainers/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

const done = (id: string, message: string): FormState => { kickJobs(); revalidatePath(`/admin/retainers/${id}`); revalidatePath("/admin/retainers"); return { ok: true, message }; };

export async function createRetainerAction(_s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await createRetainer(await getActor(), String(f.get("clientId") ?? ""), echo(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/retainers/${id}?created=1`);
}
export async function updateRetainerAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await updateRetainer(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  return done(id, "Saved.");
}
export async function usageAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await recordUsage(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  return done(id, "Recorded.");
}
export async function renewAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await renewRetainer(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  return done(id, "Renewed. The client has been told.");
}
export async function cancelRetainerAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await setRetainerState(await getActor(), id, "cancel", echo(f)); } catch (e) { return fail(e, f); }
  done(id, "");
  redirect(`/admin/retainers/${id}?done=cancel`);
}
export async function retainerOpAction(id: string, op: "activate" | "pause" | "resume" | "delete"): Promise<ActionResult<{ href?: string }>> {
  try { await setRetainerState(await getActor(), id, op); } catch (e) { return toActionError(e); }
  if (op === "delete") { revalidatePath("/admin/retainers"); return { ok: true, data: { href: "/admin/retainers" } }; }
  done(id, "");
  return { ok: true, data: { href: `/admin/retainers/${id}?done=${op}` } };
}
