"use server";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { createLink, noteWhatsappOpened, revokeLink, sendWelcome } from "@/portal/server/links/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

export type NewLink = { id: string; url: string; whatsappUrl: string | null; expiresOn: string; emailed: boolean };

/** Creates a link. The URL comes back once, to show and send now; it is never stored. */
export async function createLinkAction(_prev: ActionResult<NewLink> | null, f: FormData): Promise<ActionResult<NewLink>> {
  const clientId = String(f.get("clientId") ?? "");
  // "PURPOSE:id" from the one select; the service checks both, and that the record is this client's.
  const [purpose = "", targetId = ""] = String(f.get("what") ?? "").split(":", 2);
  try {
    const link = await createLink(await getActor(), {
      clientId, purpose, targetId,
      contactId: String(f.get("contactId") ?? ""), days: f.get("days") ? String(f.get("days")) : undefined, email: f.get("email") === "on",
    });
    if (link.emailed) kickJobs();
    revalidatePath(`/admin/clients/${clientId}`);
    return { ok: true, data: link };
  } catch (e) {
    return toActionError(e);
  }
}

export async function revokeLinkAction(clientId: string, linkId: string): Promise<ActionResult> {
  try {
    await revokeLink(await getActor(), linkId);
    revalidatePath(`/admin/clients/${clientId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export async function whatsappOpenedAction(clientId: string, linkId: string): Promise<ActionResult> {
  try {
    await noteWhatsappOpened(await getActor(), linkId);
    revalidatePath(`/admin/clients/${clientId}`);
    return { ok: true };
  } catch (e) {
    return toActionError(e);
  }
}

export type Welcome = { id: string | null; url: string | null; whatsappUrl: string | null; expiresOn: string | null; emailed: boolean };

/** Prepares the welcome: the onboarding link, the WhatsApp message, and the email if ticked. */
export async function welcomeAction(_prev: ActionResult<Welcome> | null, f: FormData): Promise<ActionResult<Welcome>> {
  const clientId = String(f.get("clientId") ?? "");
  try {
    const w = await sendWelcome(await getActor(), { clientId, contactId: String(f.get("contactId") ?? ""), email: f.get("sendEmail") === "on" });
    if (w.emailed) kickJobs();
    revalidatePath(`/admin/clients/${clientId}`);
    return { ok: true, data: w };
  } catch (e) {
    return toActionError(e);
  }
}
