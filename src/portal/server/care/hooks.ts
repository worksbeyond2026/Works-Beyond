import "server-only";
import type { Tx } from "../db";
import { enqueueJob } from "../jobs/queue";
import { notifyAdmins } from "../notify";

/**
 * Called inside other modules' transactions. Kept free of imports from the care services so billing
 * and offers never depend on them; slow work is queued as idempotent jobs.
 */

/** An invoice became fully paid. */
export async function careOnInvoicePaid(tx: Tx, invoiceId: string) {
  // External renewals become "paid": the renewal itself is confirmed separately with the provider's date.
  const paid = await tx.renewal.findMany({ where: { invoiceId, status: "INVOICED", serviceId: { not: null } }, select: { id: true, clientId: true, dueOn: true } });
  for (const r of paid) {
    await tx.renewal.update({ where: { id: r.id }, data: { status: "PAID", version: { increment: 1 } } });
    await notifyAdmins(tx, { kind: "care.renewal_paid", title: "Renewal paid: renew it with the provider", body: "Then confirm the new expiry date.", href: `/admin/renewals/${r.id}`, key: `renewal:${r.id}:paid`, clientId: r.clientId });
  }
  await tx.renewal.updateMany({ where: { invoiceId, status: "INVOICED", agreementId: { not: null } }, data: { status: "PAID" } });
  const term = await tx.careTerm.findUnique({ where: { invoiceId }, select: { id: true, status: true } });
  if (term?.status === "PENDING") await enqueueJob(tx, { type: "care.activate", payload: { termId: term.id }, dedupeKey: `care.activate:${term.id}:paid:${invoiceId}` });
  // A quoted major update waiting for payment can start.
  const inv = await tx.invoice.findUnique({ where: { id: invoiceId }, select: { offerId: true } });
  if (inv?.offerId) {
    const r = await tx.updateRequest.findUnique({ where: { offerId: inv.offerId }, select: { id: true, status: true, clientId: true, reference: true } });
    if (r?.status === "AWAITING_PAYMENT") {
      await tx.updateRequest.update({ where: { id: r.id }, data: { status: "IN_PROGRESS", version: { increment: 1 } } });
      await tx.updateRequestEvent.create({ data: { requestId: r.id, status: "IN_PROGRESS", note: "Payment received. Work can start.", authorRole: "SYSTEM", authorName: "Works Beyond" } });
      await notifyAdmins(tx, { kind: "care.request", title: `Paid, ready to start: ${r.reference}`, href: `/admin/care/requests/${r.id}`, key: `ur:${r.id}:paid:${invoiceId}`, clientId: r.clientId });
    }
  }
}

/** A client accepted or declined a quotation. */
export async function careOnOfferAnswered(tx: Tx, offerId: string, accepted: boolean) {
  const r = await tx.updateRequest.findUnique({ where: { offerId }, select: { id: true, status: true, clientId: true, reference: true } });
  if (!r || r.status !== "AWAITING_QUOTE_APPROVAL") return;
  const status = accepted ? "AWAITING_PAYMENT" : "CANCELLED";
  await tx.updateRequest.update({ where: { id: r.id }, data: { status, version: { increment: 1 } } });
  await tx.updateRequestEvent.create({ data: { requestId: r.id, status, note: accepted ? "Quotation accepted. The invoice follows, and work starts once it is paid (or as agreed)." : "Quotation declined, so this request is closed.", authorRole: "SYSTEM", authorName: "Works Beyond" } });
  await notifyAdmins(tx, { kind: "care.request", title: `Quotation ${accepted ? "accepted" : "declined"}: ${r.reference}`, href: `/admin/care/requests/${r.id}`, key: `ur:${r.id}:quote:${accepted ? "yes" : "no"}`, clientId: r.clientId });
}
