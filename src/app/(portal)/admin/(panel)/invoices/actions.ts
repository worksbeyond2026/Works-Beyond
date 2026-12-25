"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { cancelInvoice, createInvoice, deleteDraftInvoice, issueCreditNote, issueInvoice, saveInvoiceDraft, updateInvoiceHousekeeping } from "@/portal/server/billing/service";
import { recordPayment, refund, reviewPayment } from "@/portal/server/payments/service";
import { setClientPaymentOptions, updatePaymentSettings } from "@/portal/server/settings/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

const done = (id: string, message: string): FormState => {
  kickJobs();
  revalidatePath(`/admin/invoices/${id}`);
  revalidatePath("/admin/invoices");
  return { ok: true, message };
};

export async function createInvoiceAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createInvoice(await getActor(), { clientId: str(f, "clientId"), kind: str(f, "kind"), projectId: str(f, "projectId"), offerId: str(f, "offerId"), instalment: str(f, "instalment") })).id;
  } catch (e) {
    return fail(e, f);
  }
  redirect(`/admin/invoices/${id}?created=1`);
}

function items(f: FormData) {
  const col = (k: string) => f.getAll(k).map((v) => (typeof v === "string" ? v : ""));
  const names = col("item_name");
  const [desc, sac, qty, unit, disc] = ["item_desc", "item_sac", "item_qty", "item_unit", "item_discount"].map(col);
  return names.map((name, i) => ({ name, description: desc![i] ?? "", sacCode: sac![i] ?? "", quantity: qty![i] ?? "", unit: unit![i] ?? "", discount: disc![i] ?? "" }));
}

export async function saveInvoiceDraftAction(id: string, f: FormData): Promise<ActionResult> {
  try {
    await saveInvoiceDraft(await getActor(), id, {
      title: str(f, "title"), kind: str(f, "kind"), projectId: str(f, "projectId"), dueDate: str(f, "dueDate"), discount: str(f, "discount"), taxMode: str(f, "taxMode"), taxRate: str(f, "taxRate"),
      notes: str(f, "notes"), paymentTerms: str(f, "paymentTerms"), internalNotes: str(f, "internalNotes"),
      allowManual: str(f, "allowManual"), allowRazorpay: str(f, "allowRazorpay"), allowPartial: str(f, "allowPartial"), repeatMonthly: str(f, "repeatMonthly"),
      items: items(f), version: str(f, "version"),
    });
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/invoices/${id}`);
  return { ok: true, message: "Draft saved. Totals are recalculated on the server." };
}

export async function invoiceOpAction(id: string, op: "issue" | "delete"): Promise<ActionResult> {
  try {
    const actor = await getActor();
    if (op === "issue") await issueInvoice(actor, id);
    else await deleteDraftInvoice(actor, id);
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  revalidatePath("/admin/invoices");
  if (op === "delete") redirect("/admin/invoices");
  revalidatePath(`/admin/invoices/${id}`);
  redirect(`/admin/invoices/${id}?issued=1`);
}

export async function cancelInvoiceAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try { await cancelInvoice(await getActor(), id, { reason: str(f, "reason") }); } catch (e) { return fail(e, f); }
  return done(id, "Cancelled. The client has been told they do not need to pay it.");
}

export async function creditNoteAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const r = await issueCreditNote(await getActor(), id, { amount: str(f, "amount"), reason: str(f, "reason") });
    return done(id, `Credit note ${r.number} issued. The client has been emailed.`);
  } catch (e) {
    return fail(e, f);
  }
}

export async function recordPaymentAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await recordPayment(await getActor(), id, { method: str(f, "method"), amount: str(f, "amount"), reference: str(f, "reference"), paidOn: str(f, "paidOn"), note: str(f, "note") });
  } catch (e) {
    return fail(e, f);
  }
  // A payment that settles the invoice removes this form, so the confirmation is shown on the page.
  done(id, "");
  redirect(`/admin/invoices/${id}?recorded=1`);
}

export async function reviewPaymentAction(invoiceId: string, paymentId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const r = await reviewPayment(await getActor(), paymentId, { decision: str(f, "decision"), reason: str(f, "reason") });
    return done(invoiceId, r.confirmed ? "Confirmed. The balance is updated and a receipt was emailed." : "Rejected. The client has been told why.");
  } catch (e) {
    return fail(e, f);
  }
}

export async function refundAction(invoiceId: string, paymentId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    const r = await refund(await getActor(), paymentId, { amount: str(f, "amount"), reason: str(f, "reason") });
    return done(invoiceId, r.status === "processed" ? "Refund recorded. The balance is updated and the client was emailed." : r.status === "pending" ? "Refund sent to Razorpay. It will show here once Razorpay confirms it." : "Razorpay could not process the refund.");
  } catch (e) {
    return fail(e, f);
  }
}

export async function invoiceSettingsAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await updateInvoiceHousekeeping(await getActor(), id, { internalNotes: str(f, "internalNotes"), allowManual: str(f, "allowManual"), allowRazorpay: str(f, "allowRazorpay"), repeatMonthly: str(f, "repeatMonthly") });
  } catch (e) {
    return fail(e, f);
  }
  return done(id, "Saved.");
}

export async function paymentSettingsAction(_p: FormState, f: FormData): Promise<FormState> {
  try {
    const file = f.get("qr");
    const qr = file instanceof File && file.size > 0 ? { bytes: new Uint8Array(await file.arrayBuffer()), filename: file.name } : null;
    await updatePaymentSettings(await getActor(), {
      invoiceDueDays: str(f, "invoiceDueDays"), paymentInstructions: str(f, "paymentInstructions"), upiId: str(f, "upiId"), bankAccountName: str(f, "bankAccountName"),
      bankName: str(f, "bankName"), bankAccountNumber: str(f, "bankAccountNumber"), bankIfsc: str(f, "bankIfsc"), razorpayEnabled: str(f, "razorpayEnabled"), removeQr: str(f, "removeQr"), version: str(f, "version"),
    }, qr);
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath("/admin/settings");
  return { ok: true, message: "Payment settings saved." };
}

export async function clientPaymentOptionsAction(clientId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await setClientPaymentOptions(await getActor(), clientId, { allowManualPayment: str(f, "allowManualPayment"), allowRazorpay: str(f, "allowRazorpay") });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: true, message: "Payment options saved. New invoices use them." };
}
