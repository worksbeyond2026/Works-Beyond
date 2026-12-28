"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requestMeta } from "@/portal/server/audit";
import { db } from "@/portal/server/db";
import { limit } from "@/portal/server/rate-limit";
import { AppError, notFound, toActionError, type ActionResult } from "@/portal/server/errors";
import { echo, fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";
import { actLink, finishLink } from "@/portal/server/links/access";
import { clientFeedback, respondToOffer } from "@/portal/server/offers/service";
import { declineSigning, signDocument, startSigning } from "@/portal/server/signatures/service";
import { acceptTerms } from "@/portal/server/care/amc";
import { confirmCheckout, noteCheckoutProblem, startOnlinePayment, submitManualPayment, type SettleResult } from "@/portal/server/payments/service";
import { addClientComment, approveVersion, confirmReceived, requestChanges } from "@/portal/server/deliverables/service";
import { decideChange } from "@/portal/server/deliverables/changes";
import { removeOnboardingFile, saveForm } from "@/portal/server/onboarding/service";
import { completeUpload, requestUpload } from "@/portal/server/files/service";
import type { OnboardingState } from "@/portal/components/onboarding/OnboardingForm";

/*
 * Everything a client does from a link. The token is bound on the server when the page renders; each
 * action resolves it again, checks the link still works, and acts on the link's own record as the link's
 * contact. Record ids sent by the browser are never used to choose what is changed.
 */

const SLOW = "Too many attempts. Please wait a few minutes and try again.";
async function throttle(linkId: string, what: string, n: number, s: number) {
  if (!(await limit(`link:${what}:${linkId}`, n, s))) throw new AppError("RATE_LIMITED", SLOW);
}
const refresh = (token: string) => revalidatePath(`/l/${token}`);

/* ─── Quotations and proposals ─────────────────────────────────────────── */

export async function linkOfferRespond(token: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "OFFER");
    await throttle(link.id, "offer", 10, 600);
    const meta = await requestMeta();
    const r = await respondToOffer(actor, link.targetId, {
      decision: str(f, "decision"), version: str(f, "version"), contentHash: str(f, "contentHash"),
      fullName: str(f, "fullName"), designation: str(f, "designation"), consent: str(f, "consent"), reason: str(f, "reason"),
    }, { ip: meta.ip, userAgent: meta.userAgent });
    await finishLink(link.id);
    kickJobs();
    refresh(token);
    return { ok: true, message: r.accepted ? "Thank you. Your acceptance is recorded and our team has been told." : "Thank you for letting us know. Our team has been told." };
  } catch (e) { return fail(e, f); }
}

export async function linkOfferFeedback(token: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "OFFER");
    await throttle(link.id, "offer-feedback", 10, 600);
    await clientFeedback(actor, link.targetId, { body: str(f, "body") });
    kickJobs();
    refresh(token);
    return { ok: true, message: "Sent. We will reply on WhatsApp or email, and update the document if needed." };
  } catch (e) { return fail(e, f); }
}

/* ─── Signing ──────────────────────────────────────────────────────────── */

export async function linkSignStart(token: string) {
  try {
    const { link, actor } = await actLink(token, "SIGNATURE");
    await throttle(link.id, "sign-start", 8, 600);
    const r = await startSigning(actor, link.targetId);
    kickJobs();
    return { ok: true as const, ...r };
  } catch (e) { return { ok: false as const, error: toActionError(e).error }; }
}

export async function linkSign(token: string, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "SIGNATURE");
    await throttle(link.id, "sign", 10, 600);
    const meta = await requestMeta();
    const r = await signDocument(actor, link.targetId, {
      challengeId: str(f, "challengeId"), code: str(f, "code") ?? "", method: str(f, "method"), legalName: str(f, "legalName"), designation: str(f, "designation"),
      typedStyle: str(f, "typedStyle"), strokes: str(f, "strokes"), image: str(f, "image"), effectiveDate: str(f, "effectiveDate") ?? "", consent: str(f, "consent"), consentVersion: str(f, "consentVersion"),
    }, { ip: meta.ip, userAgent: meta.userAgent });
    await finishLink(link.id);
    kickJobs();
    refresh(token);
    return { ok: true, message: r.completed ? "Signed. Everyone has now signed, and the signed copy is being prepared." : "Signed. We will let you know when everyone has signed." };
  } catch (e) {
    const r = toActionError(e);
    return { ok: false, error: r.error, fields: r.fields };
  }
}

export async function linkSignDecline(token: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "SIGNATURE");
    await throttle(link.id, "sign-decline", 5, 600);
    await declineSigning(actor, link.targetId, { reason: str(f, "reason") });
    await finishLink(link.id);
    kickJobs();
    refresh(token);
  } catch (e) { return fail(e, f); }
  return { ok: true, message: "Thank you. We have been told and will be in touch." };
}

/* ─── AMC terms ────────────────────────────────────────────────────────── */

export async function linkAmcAccept(token: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "AMC");
    await throttle(link.id, "amc", 10, 600);
    await acceptTerms(actor, link.targetId, echo(f));
    await finishLink(link.id);
    kickJobs();
    refresh(token);
    return { ok: true, message: "Thank you. Your acceptance is recorded with your name and the time." };
  } catch (e) { return fail(e, f); }
}

/* ─── Invoices ─────────────────────────────────────────────────────────── */

/** Once nothing is left to pay, the invoice link has done its job. */
async function finishIfPaid(linkId: string, invoiceId: string) {
  const inv = await db.invoice.findUnique({ where: { id: invoiceId }, select: { status: true } });
  if (inv?.status === "PAID") await finishLink(linkId);
}

export async function linkPayManual(token: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "INVOICE");
    await throttle(link.id, "pay-manual", 6, 600);
    const file = f.get("proof");
    const proof = file instanceof File && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name } : null;
    await submitManualPayment(actor, link.targetId, { method: str(f, "method"), amount: str(f, "amount"), reference: str(f, "reference"), paidOn: str(f, "paidOn"), note: str(f, "note") }, proof);
    kickJobs();
    refresh(token);
    return { ok: true, message: "Thank you. We will check our bank records and confirm it, usually within one working day. You will get a receipt by email." };
  } catch (e) { return fail(e, f); }
}

type Checkout = { keyId: string; orderId: string; amount: number; currency: string; description: string; prefill: { name: string; email: string }; checkoutUrl: string; mode: string };

export async function linkPayStart(token: string, _id: string, amount: string | null): Promise<ActionResult<Checkout>> {
  try {
    const { link, actor } = await actLink(token, "INVOICE");
    await throttle(link.id, "pay-start", 10, 600);
    return { ok: true, data: await startOnlinePayment(actor, link.targetId, { amount: amount ?? undefined }) };
  } catch (e) { return toActionError(e); }
}

/** The order must be for this link's own invoice, not just any invoice of the client. */
async function ownOrder(orderId: unknown, invoiceId: string) {
  const o = typeof orderId === "string" ? await db.razorpayOrder.findUnique({ where: { providerOrderId: orderId.slice(0, 60) }, select: { invoiceId: true } }) : null;
  if (!o || o.invoiceId !== invoiceId) throw notFound("Payment");
}

export async function linkPayConfirm(token: string, _id: string, r: { orderId: string; paymentId: string; signature: string }): Promise<ActionResult<SettleResult>> {
  try {
    const { link, actor } = await actLink(token, "INVOICE");
    await throttle(link.id, "pay-confirm", 20, 600);
    await ownOrder(r?.orderId, link.targetId);
    const result = await confirmCheckout(actor, r);
    await finishIfPaid(link.id, link.targetId);
    kickJobs();
    refresh(token);
    return { ok: true, data: result };
  } catch (e) { return toActionError(e); }
}

export async function linkPayNote(token: string, r: { orderId: string; kind: "failed" | "cancelled"; message?: string }) {
  try {
    const { link, actor } = await actLink(token, "INVOICE");
    if (!(await limit(`link:pay-note:${link.id}`, 30, 600))) return;
    await ownOrder(r?.orderId, link.targetId);
    await noteCheckoutProblem(actor, r);
  } catch {
    /* best effort: this only records the attempt */
  }
}

/* ─── Work to review, and changes ──────────────────────────────────────── */

export async function linkDeliverableDecide(token: string, _s: FormState, f: FormData): Promise<FormState> {
  const v = echo(f);
  try {
    const { link, actor } = await actLink(token, "DELIVERABLE");
    await throttle(link.id, "deliverable", 20, 600);
    if (v.decision === "approve") await approveVersion(actor, link.targetId, v);
    else await requestChanges(actor, link.targetId, v, v.decision === "reject" ? "reject" : "changes");
    // Not finished yet: the same link shows the next version, or the final files once delivered.
    if (v.decision === "reject") await finishLink(link.id);
    kickJobs();
    refresh(token);
  } catch (e) { return fail(e, f); }
  return { ok: true, message: v.decision === "approve" ? "Thank you. Your approval is recorded." : v.decision === "reject" ? "Thank you. We have your feedback and will be in touch." : "Thank you. We have your feedback and will send a new version." };
}

export async function linkDeliverableComment(token: string, _s: FormState, f: FormData): Promise<FormState> {
  try {
    const { link, actor } = await actLink(token, "DELIVERABLE");
    await throttle(link.id, "comment", 30, 600);
    await addClientComment(actor, link.targetId, echo(f));
    kickJobs();
    refresh(token);
    return { ok: true, message: "Comment sent. We will reply here, or on WhatsApp." };
  } catch (e) { return fail(e, f); }
}

export async function linkDeliverableReceived(token: string): Promise<ActionResult<{ href?: string }>> {
  try {
    const { link, actor } = await actLink(token, "DELIVERABLE");
    await throttle(link.id, "received", 10, 600);
    await confirmReceived(actor, link.targetId);
    await finishLink(link.id);
    kickJobs();
    refresh(token);
    return { ok: true, data: { href: `/l/${token}?done=received` } };
  } catch (e) { return toActionError(e); }
}

export async function linkChangeDecide(token: string, _s: FormState, f: FormData): Promise<FormState> {
  const v = echo(f);
  try {
    const { link, actor } = await actLink(token, "CHANGE");
    await throttle(link.id, "change", 20, 600);
    await decideChange(actor, link.targetId, v);
    await finishLink(link.id);
    kickJobs();
    refresh(token);
  } catch (e) { return fail(e, f); }
  return { ok: true, message: v.decision === "accept" ? "Approved. We have updated the project plan and will send the invoice for this change." : "Declined. The project continues as agreed." };
}

/* ─── Onboarding ───────────────────────────────────────────────────────── */

/** Every field as typed: repeated names (multiple choice) become lists. */
function values(f: FormData) {
  const out: Record<string, string | string[]> = {};
  for (const k of new Set(f.keys())) {
    if (k.startsWith("$") || k === "intent") continue;
    const all = f.getAll(k).filter((v): v is string => typeof v === "string").map((v) => v.slice(0, 6000));
    out[k] = all.length > 1 || k.endsWith("[]") ? all : (all[0] ?? "");
  }
  return out;
}

export async function linkOnboardingSave(token: string, _s: OnboardingState, f: FormData): Promise<OnboardingState> {
  const v = values(f);
  const submit = f.get("intent") === "submit";
  let r: Awaited<ReturnType<typeof saveForm>>;
  try {
    const { link, actor } = await actLink(token, "ONBOARDING");
    await throttle(link.id, "onboarding", 60, 600);
    r = await saveForm(actor, link.targetId, v, submit);
    if (r.submitted) await finishLink(link.id);
  } catch (e) { return { ...toActionError(e), values: v }; }
  kickJobs();
  refresh(token);
  // Sent in: the page now shows the answers, so the thank you travels with the address.
  if (r.submitted) redirect(`/l/${token}?done=sent`);
  return { ok: true, message: "Saved. Open this link again to finish it later.", values: v, version: r.version };
}

export async function linkOnboardingRemoveFile(token: string, fileId: string): Promise<ActionResult<{ href?: string }>> {
  try {
    const { link, actor } = await actLink(token, "ONBOARDING");
    await throttle(link.id, "onboarding-file", 30, 600);
    await removeOnboardingFile(actor, link.targetId, fileId.slice(0, 40));
    refresh(token);
    return { ok: true, data: { href: `/l/${token}?done=removed` } };
  } catch (e) { return toActionError(e); }
}

/** Uploads for this link's onboarding form only: the purpose and the form come from the link. */
export async function linkUploadRequest(token: string, input: { filename: string; size: number }): Promise<ActionResult<{ fileId: string; url: string }>> {
  try {
    const { link, actor } = await actLink(token, "ONBOARDING");
    await throttle(link.id, "upload", 40, 3600);
    const r = await requestUpload(actor, { purpose: "onboarding", targetId: link.targetId, filename: input?.filename, size: input?.size });
    return { ok: true, data: { fileId: r.fileId, url: r.url } };
  } catch (e) { return toActionError(e); }
}

export async function linkUploadComplete(token: string, fileId: string): Promise<ActionResult<{ status: string; reason: string | null }>> {
  try {
    const { actor } = await actLink(token, "ONBOARDING");
    const s = await completeUpload(actor, String(fileId).slice(0, 40));
    return { ok: true, data: { status: s.status, reason: s.rejectReason } };
  } catch (e) { return toActionError(e); }
}
