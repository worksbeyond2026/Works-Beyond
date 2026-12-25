"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { savePackage, updateService } from "@/portal/server/catalogue/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";

export type FormState = (ActionResult & { values?: Record<string, string> }) | null;
const echo = (f: FormData) => Object.fromEntries([...f.entries()].filter(([k, v]) => typeof v === "string" && !k.startsWith("$")).map(([k, v]) => [k, String(v).slice(0, 4000)]));

const s = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : undefined; };

export async function updateServiceAction(id: string, _p: ActionResult | null, f: FormData): Promise<ActionResult> {
  try {
    await updateService(await getActor(), id, { name: s(f, "name"), summary: s(f, "summary"), active: f.get("active") === "on" });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath("/admin/services", "layout");
  return { ok: true, message: "Service saved." };
}

export async function savePackageAction(serviceId: string, packageId: string | null, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await savePackage(await getActor(), serviceId, packageId, {
      name: s(f, "name"), description: s(f, "description"), price: s(f, "price"), billingType: s(f, "billingType") ?? "ONE_TIME",
      inclusions: s(f, "inclusions"), timelineDays: s(f, "timelineDays"), active: f.get("active") === "on",
    });
  } catch (e) {
    return { ...toActionError(e), values: echo(f) };
  }
  revalidatePath(`/admin/services/${serviceId}`);
  revalidatePath("/admin/services");
  return { ok: true, message: packageId ? "Package saved." : "Package added." };
}
