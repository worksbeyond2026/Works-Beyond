"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/portal/server/auth/session";
import { addForms, reviewForm } from "@/portal/server/onboarding/service";
import { echo, fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

export async function addOnboardingFormAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  try { await addForms(admin, clientId, [str(f, "service") ?? ""]); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Form added. The client has been told." };
}

export async function reviewOnboardingAction(clientId: string, formId: string, _s: FormState, f: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const op = str(f, "op") === "more" ? "more" : "reviewed";
  try { await reviewForm(admin, formId, echo(f), op); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/admin/clients/${clientId}`);
  redirect(`/admin/clients/${clientId}/onboarding/${formId}?done=${op}`);
}
