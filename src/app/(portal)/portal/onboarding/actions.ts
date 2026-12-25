"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/portal/server/auth/session";
import { removeOnboardingFile, saveForm } from "@/portal/server/onboarding/service";
import { limit } from "@/portal/server/rate-limit";
import { AppError, toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";
import type { OnboardingState } from "@/portal/components/onboarding/OnboardingForm";

const throttle = async (key: string, n: number, s: number) => { if (!(await limit(key, n, s))) throw new AppError("RATE_LIMITED", "Too many attempts. Wait a few minutes and try again."); };

/** Every field as typed: repeated names (multiple choice) become lists. Which client is never read from the form. */
function values(f: FormData) {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k.startsWith("$") || k === "intent") continue;
    const all = f.getAll(k).filter((v): v is string => typeof v === "string").map((v) => v.slice(0, 6000));
    out[k] = all.length > 1 || k.endsWith("[]") ? all : (all[0] ?? "");
  }
  return out;
}

export async function saveOnboardingAction(formId: string, service: string, _s: OnboardingState, f: FormData): Promise<OnboardingState> {
  const me = await requireClient();
  const v = values(f);
  const submit = f.get("intent") === "submit";
  let r: Awaited<ReturnType<typeof saveForm>>;
  try {
    await throttle(`onboarding:${me.userId}`, 60, 600);
    r = await saveForm(me, formId, v, submit);
  } catch (e) { return { ...toActionError(e), values: v }; }
  kickJobs();
  revalidatePath("/portal/onboarding");
  revalidatePath("/portal");
  if (r.submitted) redirect(`/portal/onboarding?done=${r.complete ? "complete" : "sent"}&form=${encodeURIComponent(service)}`);
  return { ok: true, message: "Saved. You or anyone on your team can finish it later.", values: v, version: r.version };
}

export async function removeOnboardingFileAction(formId: string, service: string, fileId: string): Promise<ActionResult<{ href?: string }>> {
  const me = await requireClient();
  try { await removeOnboardingFile(me, formId, fileId); } catch (e) { return toActionError(e); }
  revalidatePath(`/portal/onboarding/${service}`);
  return { ok: true, data: { href: `/portal/onboarding/${service}?done=removed` } };
}
