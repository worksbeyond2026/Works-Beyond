"use server";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/portal/server/auth/session";
import { dismissJob, resendEmail, retryJobAsAdmin } from "@/portal/server/system/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

async function run(fn: () => Promise<void>, done: string): Promise<ActionResult<{ href?: string }>> {
  try { await fn(); } catch (e) { return toActionError(e); }
  kickJobs();
  revalidatePath("/admin/system");
  revalidatePath("/admin");
  return { ok: true, data: { href: `/admin/system?done=${done}` } };
}
export async function retryJobAction(id: string) { const a = await requireAdmin(); return run(() => retryJobAsAdmin(a, id), "retried"); }
export async function dismissJobAction(id: string) { const a = await requireAdmin(); return run(() => dismissJob(a, id), "dismissed"); }
export async function resendEmailAction(id: string) { const a = await requireAdmin(); return run(() => resendEmail(a, id), "resent"); }
