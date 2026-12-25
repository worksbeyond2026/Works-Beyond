"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { adminReply, setRequestStatus } from "@/portal/server/support/service";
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
