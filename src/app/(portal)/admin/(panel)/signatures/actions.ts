"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { cancelSignatureRequest, createSignatureRequest, retrySignedPdf } from "@/portal/server/signatures/service";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

export async function createRequestAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createSignatureRequest(await getActor(), {
      documentId: str(f, "documentId"),
      contactIds: f.getAll("contactIds").filter((v): v is string => typeof v === "string"),
      includeWorksBeyond: f.get("includeWorksBeyond") === "on",
      requireEmailCode: f.get("requireEmailCode") === "on",
      askEffectiveDate: f.get("askEffectiveDate") === "on",
      dueDate: str(f, "dueDate") ?? "",
      message: str(f, "message"),
    })).id;
  } catch (e) {
    return fail(e, f, ["contactIds"]);
  }
  kickJobs();
  redirect(`/admin/signatures/${id}?sent=1`);
}

export async function cancelRequestAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await cancelSignatureRequest(await getActor(), id, { reason: str(f, "reason") });
  } catch (e) {
    return fail(e, f);
  }
  kickJobs();
  revalidatePath(`/admin/signatures/${id}`);
  return { ok: true, message: "Cancelled. The signers have been told." };
}

export async function retryPdfAction(id: string) {
  await retrySignedPdf(await getActor(), id);
  kickJobs();
  revalidatePath(`/admin/signatures/${id}`);
}
