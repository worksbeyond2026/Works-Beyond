"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { addAdminNote, convertToProject, createOffer, duplicateOffer, saveAsTemplate, saveOfferDraft, sendOffer, withdrawOffer } from "@/portal/server/offers/service";
import { proposalSections } from "@/portal/server/offers/types";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

export async function createOfferAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createOffer(await getActor(), { kind: str(f, "kind"), clientId: str(f, "clientId"), projectId: str(f, "projectId"), title: str(f, "title"), templateId: str(f, "templateId") })).id;
  } catch (e) {
    return fail(e, f);
  }
  redirect(`/admin/offers/${id}?tab=edit&created=1`);
}

/** Reads the editor's repeated row fields back into line objects (index order is kept). */
function items(f: FormData) {
  const col = (k: string) => f.getAll(k).map((v) => (typeof v === "string" ? v : ""));
  const names = col("item_name");
  const [desc, qty, unit, disc, billing, optional, service, pkg] = ["item_desc", "item_qty", "item_unit", "item_discount", "item_billing", "item_optional", "item_service", "item_package"].map(col);
  return names.map((name, i) => ({
    name, description: desc![i] ?? "", quantity: qty![i] ?? "", unit: unit![i] ?? "", discount: disc![i] ?? "",
    billingType: billing![i] || "ONE_TIME", optional: optional![i] === "1", serviceId: service![i] ?? "", packageId: pkg![i] ?? "",
  }));
}

export async function saveDraftAction(id: string, f: FormData): Promise<ActionResult> {
  try {
    await saveOfferDraft(await getActor(), id, {
      title: str(f, "title"), projectId: str(f, "projectId"), validUntil: str(f, "validUntil"), discount: str(f, "discount"), taxMode: str(f, "taxMode"),
      taxRate: str(f, "taxRate"), schedule: str(f, "schedule"), terms: str(f, "terms"), paymentTerms: str(f, "paymentTerms"), internalNotes: str(f, "internalNotes"),
      sections: Object.fromEntries(proposalSections.map(([k]) => [k, str(f, `section_${k}`) ?? ""])), items: items(f), version: str(f, "version"),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/offers/${id}`);
  return { ok: true, message: "Draft saved. Totals are recalculated on the server." };
}

export async function offerOpAction(id: string, op: "send" | "withdraw" | "duplicate" | "convert"): Promise<ActionResult> {
  let to: string | null = null;
  let emailed = 0;
  try {
    const actor = await getActor();
    if (op === "send") emailed = (await sendOffer(actor, id)).emailed;
    else if (op === "withdraw") await withdrawOffer(actor, id);
    else if (op === "duplicate") to = `/admin/offers/${(await duplicateOffer(actor, id, {})).id}?tab=edit&created=1`;
    else if (op === "convert") to = `/admin/projects/${(await convertToProject(actor, id)).projectId}`;
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  revalidatePath(`/admin/offers/${id}`);
  if (to) redirect(to);
  return { ok: true, message: op === "send" ? (emailed ? "Sent. The client has been emailed a secure link." : "Ready. Send it to the client by link.") : "Withdrawn. The client can no longer accept it." };
}

export async function templateAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await saveAsTemplate(await getActor(), id, { name: str(f, "name") });
  } catch (e) {
    return fail(e, f);
  }
  return { ok: true, message: "Saved as a template." };
}

export async function replyAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await addAdminNote(await getActor(), id, { body: str(f, "body") });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/offers/${id}`);
  return { ok: true, message: "Reply posted." };
}
