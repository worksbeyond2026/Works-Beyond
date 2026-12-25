"use server";
import { revalidatePath } from "next/cache";
import { requireClient } from "@/portal/server/auth/session";
import { requestMeta } from "@/portal/server/audit";
import { clientFeedback, respondToOffer } from "@/portal/server/offers/service";
import { limit } from "@/portal/server/rate-limit";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

const slow = { ok: false as const, error: "Too many attempts. Please wait a minute and try again." };

export async function respondAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const me = await requireClient();
    if (!(await limit(`offer-respond:${me.userId}`, 10, 60))) return slow;
    const meta = await requestMeta();
    const r = await respondToOffer(me, id, {
      decision: str(f, "decision"), version: str(f, "version"), contentHash: str(f, "contentHash"),
      fullName: str(f, "fullName"), designation: str(f, "designation"), consent: str(f, "consent"), reason: str(f, "reason"),
    }, { ip: meta.ip, userAgent: meta.userAgent });
    kickJobs();
    revalidatePath(`/portal/offers/${id}`);
    return { ok: true, message: r.accepted ? "Thank you. Your acceptance is recorded and our team has been told." : "Thank you for letting us know. Our team has been told." };
  } catch (e) {
    return fail(e, f);
  }
}

export async function feedbackAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const me = await requireClient();
    if (!(await limit(`offer-feedback:${me.userId}`, 10, 60))) return slow;
    await clientFeedback(me, id, { body: str(f, "body") });
    kickJobs();
    revalidatePath(`/portal/offers/${id}`);
    return { ok: true, message: "Sent. We will reply here and update the document if needed." };
  } catch (e) {
    return fail(e, f);
  }
}
