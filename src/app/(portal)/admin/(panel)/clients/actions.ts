"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { addContact, createClient, resendInvitation, setClientStatus, setContactAccess, updateClient } from "@/portal/server/clients/service";
import { clientStatusValues } from "@/portal/server/clients/schema";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

/** Only known fields are read from the form (no mass assignment). The service validates them again. */
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : undefined;
};
function companyInput(f: FormData) {
  return {
    companyName: str(f, "companyName"), industry: str(f, "industry"), businessType: str(f, "businessType"), description: str(f, "description"),
    whatsapp: str(f, "whatsapp"), relationshipSince: str(f, "relationshipSince"), website: str(f, "website"), phone: str(f, "phone"), altPhone: str(f, "altPhone"),
    addressLine1: str(f, "addressLine1"), addressLine2: str(f, "addressLine2"), city: str(f, "city"), state: str(f, "state"), postalCode: str(f, "postalCode"),
    country: str(f, "country") || "IN", gstin: str(f, "gstin"), registrationNumber: str(f, "registrationNumber"), source: str(f, "source"),
    preferredChannel: str(f, "preferredChannel") || "EMAIL", servicesRequested: f.getAll("servicesRequested").map(String), internalNotes: str(f, "internalNotes"),
  };
}

/** Submitted values, echoed back on errors so the form keeps what the admin typed (React resets forms after an action). */
export type Echo = Record<string, string | string[]>;
function echo(f: FormData): Echo {
  const out: Echo = {};
  for (const [k, v] of f.entries()) {
    if (typeof v !== "string" || k.startsWith("$") || k === "version") continue;
    if (k === "servicesRequested") out[k] = [...((out[k] as string[]) ?? []), v];
    else out[k] = v.slice(0, 4000);
  }
  return out;
}
const withEcho = (r: ActionResult, f: FormData) => (r.ok ? r : { ...r, values: echo(f) });

export type FormState = (ActionResult & { values?: Echo; similar?: { id: string; reference: string; companyName: string }[] }) | null;
export type CreateState = FormState;

export async function createClientAction(_prev: CreateState, f: FormData): Promise<CreateState> {
  let id: string;
  try {
    const r = await createClient(await getActor(), {
      ...companyInput(f),
      contactName: str(f, "contactName"), contactEmail: str(f, "contactEmail"), contactPhone: str(f, "contactPhone"), contactWhatsapp: str(f, "contactWhatsapp"), designation: str(f, "designation"),
      confirmSimilar: f.get("confirmSimilar") === "1",
      sendInvitation: f.get("sendInvitation") === "on",
    });
    if (!r.ok) return { ok: false, error: "A client with a very similar name already exists. Check it is not the same business, then confirm to continue.", similar: r.similar, values: echo(f) };
    id = r.client.id;
  } catch (e) {
    return withEcho(toActionError(e), f);
  }
  kickJobs();
  revalidatePath("/admin", "layout");
  redirect(`/admin/clients/${id}?created=1`);
}

export async function updateClientAction(clientId: string, _prev: FormState, f: FormData): Promise<FormState> {
  try {
    await updateClient(await getActor(), clientId, { ...companyInput(f), version: str(f, "version") });
  } catch (e) {
    return withEcho(toActionError(e), f);
  }
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Client details saved." };
}

export async function setStatusAction(clientId: string, _prev: ActionResult | null, f: FormData): Promise<ActionResult> {
  const next = clientStatusValues.find((s) => s === f.get("status"));
  if (!next) return { ok: false, error: "Choose a status." };
  try {
    await setClientStatus(await getActor(), clientId, next);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Status updated." };
}

export async function addContactAction(clientId: string, _prev: FormState, f: FormData): Promise<FormState> {
  try {
    await addContact(await getActor(), clientId, {
      contactName: str(f, "contactName"), contactEmail: str(f, "contactEmail"), contactPhone: str(f, "contactPhone"), contactWhatsapp: str(f, "contactWhatsapp"), designation: str(f, "designation"),
      sendInvitation: f.get("sendInvitation") === "on",
    });
  } catch (e) {
    return withEcho(toActionError(e), f);
  }
  kickJobs();
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Contact added." };
}

export async function resendInviteAction(clientId: string, contactId: string): Promise<ActionResult> {
  try {
    await resendInvitation(await getActor(), contactId);
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "A new invitation is on its way. Earlier links no longer work." };
}

export async function contactAccessAction(clientId: string, contactId: string, enabled: boolean): Promise<ActionResult> {
  try {
    await setContactAccess(await getActor(), contactId, enabled);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: enabled ? "Access turned on." : "Access turned off and signed out everywhere." };
}
