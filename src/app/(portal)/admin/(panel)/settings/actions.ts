"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { updateBusinessProfile } from "@/portal/server/settings/service";
import { fail, str, type FormState } from "@/portal/server/forms/echo";

export async function saveSettingsAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    await updateBusinessProfile(await getActor(), {
      legalName: str(f, "legalName"), gstin: str(f, "gstin"), state: str(f, "state"), taxRegistered: str(f, "taxRegistered"), taxRate: str(f, "taxRate"),
      offerValidityDays: str(f, "offerValidityDays"), defaultTerms: str(f, "defaultTerms"), defaultPaymentTerms: str(f, "defaultPaymentTerms"), version: str(f, "version"),
    });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath("/admin/settings");
  return { ok: true, message: "Settings saved." };
}
