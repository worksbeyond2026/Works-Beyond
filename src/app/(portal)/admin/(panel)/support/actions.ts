"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { redirect } from "next/navigation";
import { adminReply, recordFromWhatsapp, recordReplyFromWhatsapp, setRequestStatus } from "@/portal/server/support/service";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

export async function adminReplyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await adminReply(await getActor(), id, { ...echo(f, ["fileIds"]) }); } catch (e) { return fail(e, f, ["fileIds"]); }
  kickJobs();
  revalidatePath(`/admin/support/${id}`);
  revalidatePath("/admin/support");
  return { ok: true, message: "Reply sent. The client has been emailed." };
}

export async function supportStatusAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await setRequestStatus(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/admin/support/${id}`);
  revalidatePath("/admin/support");
  return { ok: true, message: "Updated." };
}

/** A request the client sent on WhatsApp. Opens it once recorded. */
export async function recordSupportAction(_s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await recordFromWhatsapp(await getActor(), echo(f))).id; } catch (e) { return fail(e, f); }
  revalidatePath("/admin/support");
  redirect(`/admin/support/${id}?recorded=1`);
}

export async function recordSupportReplyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await recordReplyFromWhatsapp(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  revalidatePath(`/admin/support/${id}`);
  revalidatePath("/admin/support");
  return { ok: true, message: "Recorded. The request is open again." };
}
