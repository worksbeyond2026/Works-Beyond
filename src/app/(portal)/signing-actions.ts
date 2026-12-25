"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { requestMeta } from "@/portal/server/audit";
import { limit } from "@/portal/server/rate-limit";
import { declineSigning, signDocument, startSigning } from "@/portal/server/signatures/service";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { toActionError } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

/** Shared by the client portal and the admin countersign panel. Each checks the signer's own session. */
const paths = (id: string) => { revalidatePath(`/portal/signatures/${id}`); revalidatePath(`/admin/signatures/${id}`); };

export async function startSigningAction(id: string) {
  try {
    const actor = await getActor();
    if (actor && !(await limit(`sign-start:${actor.userId}`, 8, 600))) return { ok: false as const, error: "Too many attempts. Please wait a few minutes." };
    const r = await startSigning(actor, id);
    kickJobs();
    return { ok: true as const, ...r };
  } catch (e) {
    const r = toActionError(e);
    return { ok: false as const, error: r.error };
  }
}

export async function signAction(id: string, f: FormData): Promise<FormState> {
  try {
    const actor = await getActor();
    if (actor && !(await limit(`sign:${actor.userId}`, 10, 600))) return { ok: false, error: "Too many attempts. Please wait a few minutes." };
    const meta = await requestMeta();
    const r = await signDocument(actor, id, {
      challengeId: str(f, "challengeId"), code: str(f, "code") ?? "", method: str(f, "method"), legalName: str(f, "legalName"), designation: str(f, "designation"),
      typedStyle: str(f, "typedStyle"), strokes: str(f, "strokes"), image: str(f, "image"), effectiveDate: str(f, "effectiveDate") ?? "", consent: str(f, "consent"), consentVersion: str(f, "consentVersion"),
    }, { ip: meta.ip, userAgent: meta.userAgent });
    kickJobs();
    paths(id);
    return { ok: true, message: r.completed ? "Signed. Everyone has now signed, and the signed copy is being prepared." : "Signed. We will let you know when everyone has signed." };
  } catch (e) {
    const r = toActionError(e);
    return { ok: false, error: r.error, fields: r.fields };
  }
}

export async function declineAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await declineSigning(await getActor(), id, { reason: str(f, "reason") });
    kickJobs();
    paths(id);
  } catch (e) {
    return fail(e, f);
  }
  return { ok: true, message: "Thank you. We have been told and will be in touch." };
}
