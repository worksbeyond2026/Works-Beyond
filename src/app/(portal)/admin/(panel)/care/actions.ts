"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";
import { archiveAsset, confirmRenewal, createAsset, createService, rdapLookup, updateAsset, updateService } from "@/portal/server/care/assets";
import { checkNow } from "@/portal/server/care/health";
import { closeRenewal, confirmWhatsapp, openWhatsapp, prepareRenewalInvoice, sendCareEmail, setRenewalAmount } from "@/portal/server/care/renewals";
import { adjustAllowance, cancelAgreement, createAgreement, invoiceTerm, newVersion, offerAgreement } from "@/portal/server/care/amc";
import { classifyRequest, recordFromWhatsapp, recordReplyFromWhatsapp, reopenClassification, requestStep } from "@/portal/server/care/requests";
import { createReport, publishReport, recordActivity, updateReport, withdrawActivity } from "@/portal/server/care/maintenance";
import { createPlan, updateCareSettings, updatePlan, updateTemplate } from "@/portal/server/care/common";

/** Only our own admin pages, optionally the client page's care tab, are valid places to come back to. */
const BACK = /^\/admin\/[\w/-]+(\?tab=care)?$/;
const withDone = (back: string, done: string, fallback: string) => { const b = BACK.test(back) ? back : fallback; return `${b}${b.includes("?") ? "&" : "?"}done=${done}`; };

const ok = (message: string, ...paths: string[]): FormState => { kickJobs(); for (const p of paths) revalidatePath(p); return { ok: true, message }; };

/* Assets and services */
export async function createAssetAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await createAsset(await getActor(), clientId, echo(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/care/assets/${id}?done=created`);
}
export async function updateAssetAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await updateAsset(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/assets/${id}?done=saved`);
}
export async function archiveAssetAction(id: string, archive: boolean): Promise<ActionResult<{ href?: string }>> {
  try { await archiveAsset(await getActor(), id, archive); } catch (e) { return toActionError(e); }
  return { ok: true, data: { href: `/admin/care/assets/${id}?done=${archive ? "archived" : "restored"}` } };
}
export async function checkNowAction(id: string): Promise<ActionResult<{ href?: string }>> {
  try { await checkNow(await getActor(), id); } catch (e) { return toActionError(e); }
  return { ok: true, data: { href: `/admin/care/assets/${id}?done=checked` } };
}
export async function createServiceAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await createService(await getActor(), clientId, echo(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/care/services/${id}?done=created`);
}
export async function updateServiceAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await updateService(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/services/${id}?done=saved`);
}
export async function rdapAction(id: string): Promise<ActionResult<{ href?: string }>> {
  try {
    const r = await rdapLookup(await getActor(), id);
    return r.found ? { ok: true, message: `Registration data shows expiry ${r.expiresOn}${r.registrar ? `, registrar ${r.registrar}` : ""}. Check it, then save it in the form with the source "${r.source}".` } : { ok: false, error: r.message };
  } catch (e) { return toActionError(e); }
}

/* Renewals */
export async function confirmRenewalAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await confirmRenewal(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  redirect(`/admin/renewals/${id}?done=renewed`);
}
export async function renewalAmountAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await setRenewalAmount(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/renewals/${id}?done=amount`);
}
export async function closeRenewalAction(id: string, op: "cancel" | "lapse", _s: FormState, f: FormData): Promise<FormState> {
  try { await closeRenewal(await getActor(), id, op, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/renewals/${id}?done=${op}`);
}
export async function renewalInvoiceAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await prepareRenewalInvoice(await getActor(), clientId, { renewalIds: f.getAll("renewalIds").map(String), termIds: f.getAll("termIds").map(String) })).invoiceId; } catch (e) { return fail(e, f, ["renewalIds"]); }
  redirect(`/admin/invoices/${id}?drafted=renewal`);
}
export async function sendCareEmailAction(_s: FormState, f: FormData): Promise<FormState> {
  try { await sendCareEmail(await getActor(), echo(f)); } catch (e) { return fail(e, f); }
  const back = String(f.get("back") ?? "");
  kickJobs();
  if (BACK.test(back)) redirect(withDone(back, "emailed", back));
  return { ok: true, message: "Email queued. Its delivery status shows below." };
}
export async function openWhatsappAction(input: { renewalId?: string; invoiceId?: string; requestId?: string; clientId?: string; recipient: string; text: string }): Promise<ActionResult<{ href: string; id: string }>> {
  try { const r = await openWhatsapp(await getActor(), input); return { ok: true, data: r }; } catch (e) { return toActionError(e); }
}
export async function confirmWhatsappAction(id: string, back: string): Promise<ActionResult<{ href?: string }>> {
  try { await confirmWhatsapp(await getActor(), id); } catch (e) { return toActionError(e); }
  if (BACK.test(back)) revalidatePath(back.split("?")[0]!);
  return { ok: true, message: "Recorded as sent." };
}

/* AMC */
export async function createAgreementAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await createAgreement(await getActor(), clientId, { ...echo(f, ["assetIds"]), assetIds: f.getAll("assetIds").map(String) })).id; } catch (e) { return fail(e, f, ["assetIds"]); }
  redirect(`/admin/care/amc/${id}?done=created`);
}
export async function offerAgreementAction(id: string): Promise<ActionResult<{ href?: string }>> {
  try { await offerAgreement(await getActor(), id); } catch (e) { return toActionError(e); }
  kickJobs();
  return { ok: true, data: { href: `/admin/care/amc/${id}?done=offered` } };
}
export async function invoiceTermAction(termId: string): Promise<ActionResult<{ href?: string }>> {
  try { const r = await invoiceTerm(await getActor(), termId); return { ok: true, data: { href: `/admin/invoices/${r.invoiceId}?drafted=renewal` } }; } catch (e) { return toActionError(e); }
}
export async function newVersionAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await newVersion(await getActor(), id, { ...echo(f, ["assetIds"]), assetIds: f.getAll("assetIds").map(String) }); } catch (e) { return fail(e, f, ["assetIds"]); }
  kickJobs();
  redirect(`/admin/care/amc/${id}?done=version`);
}
export async function adjustAllowanceAction(agreementId: string, termId: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await adjustAllowance(await getActor(), termId, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/amc/${agreementId}?done=adjusted`);
}
export async function cancelAgreementAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await cancelAgreement(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/amc/${id}?done=cancelled`);
}

/* Update requests */
export async function requestStepAction(id: string, op: "review" | "ask" | "start" | "ready" | "complete" | "reject" | "note", _s: FormState, f: FormData): Promise<FormState> {
  try { await requestStep(await getActor(), id, op, echo(f)); } catch (e) { return fail(e, f); }
  kickJobs();
  redirect(`/admin/care/requests/${id}?done=${op}`);
}
export async function reviewRequestAction(id: string): Promise<ActionResult<{ href?: string }>> {
  try { await requestStep(await getActor(), id, "review", {}); } catch (e) { return toActionError(e); }
  kickJobs();
  return { ok: true, data: { href: `/admin/care/requests/${id}?done=review` } };
}
export async function classifyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  let offerId: string | null;
  try { offerId = (await classifyRequest(await getActor(), id, echo(f))).offerId; } catch (e) { return fail(e, f); }
  kickJobs();
  redirect(offerId ? `/admin/offers/${offerId}?from=request` : `/admin/care/requests/${id}?done=classified`);
}
export async function reopenRequestAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await reopenClassification(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/requests/${id}?done=reopened`);
}

/* Maintenance and reports */
export async function recordActivityAction(clientId: string, back: string, _s: FormState, f: FormData): Promise<FormState> {
  const evidence = f.getAll("fileIds").map(String)[0];
  try { await recordActivity(await getActor(), clientId, { ...echo(f, ["fileIds"]), evidenceFileId: evidence }); } catch (e) { return fail(e, f, ["fileIds"]); }
  redirect(withDone(back, "activity", `/admin/clients/${clientId}?tab=care`));
}
export async function withdrawActivityAction(id: string, back: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await withdrawActivity(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  return ok("Withdrawn. It stays in the history, marked as withdrawn.", back.split("?")[0]!);
}
export async function createReportAction(clientId: string, _s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await createReport(await getActor(), clientId, echo(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/care/reports/${id}?done=created`);
}
export async function updateReportAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await updateReport(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/reports/${id}?done=saved`);
}
export async function publishReportAction(id: string, notify: boolean): Promise<ActionResult<{ href?: string }>> {
  try { await publishReport(await getActor(), id, notify); } catch (e) { return toActionError(e); }
  kickJobs();
  return { ok: true, data: { href: `/admin/care/reports/${id}?done=published` } };
}

/* Settings */
export async function careSettingsAction(_s: FormState, f: FormData): Promise<FormState> {
  try { await updateCareSettings(await getActor(), echo(f)); } catch (e) { return fail(e, f); }
  redirect("/admin/settings/care?done=settings");
}
export async function templateAction(_s: FormState, f: FormData): Promise<FormState> {
  try { await updateTemplate(await getActor(), echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/settings/care?done=template#t-${String(f.get("key") ?? "")}`);
}
export async function createPlanAction(_s: FormState, f: FormData): Promise<FormState> {
  try { await createPlan(await getActor(), echo(f)); } catch (e) { return fail(e, f); }
  redirect("/admin/settings/care?done=plan");
}
export async function updatePlanAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await updatePlan(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect("/admin/settings/care?done=plan");
}

/** A website update the client asked for on WhatsApp. Opens the request once recorded. */
export async function recordUpdateAction(_s: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try { id = (await recordFromWhatsapp(await getActor(), echo(f))).id; } catch (e) { return fail(e, f); }
  redirect(`/admin/care/requests/${id}?done=recorded`);
}
export async function recordUpdateReplyAction(id: string, _s: FormState, f: FormData): Promise<FormState> {
  try { await recordReplyFromWhatsapp(await getActor(), id, echo(f)); } catch (e) { return fail(e, f); }
  redirect(`/admin/care/requests/${id}?done=reply`);
}
