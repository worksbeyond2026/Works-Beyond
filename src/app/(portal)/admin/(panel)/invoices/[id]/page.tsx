import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getInvoiceForAdmin, invoiceFormOptions, previewInvoice, todayIST } from "@/portal/server/billing/service";
import { balanceOf, invoiceKindLabel, invoiceState, invoiceStateLabel, invoiceStateTone, methodLabel, type InvoiceSnapshot } from "@/portal/server/billing/types";
import { invoiceMarkup } from "@/portal/server/billing/render";
import { formatPercent, formatQuantity } from "@/portal/server/offers/pricing";
import { renderMarkup } from "@/portal/server/documents/markup";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { dateInput } from "@/portal/server/validation";
import { AppError } from "@/portal/server/errors";
import { ACTION_LABEL, StatusBadge, formatDate } from "@/portal/components/ui";
import { RefreshWhile } from "@/portal/components/signing/SigningBits";
import { cancelInvoiceAction, creditNoteAction, invoiceSettingsAction, recordPaymentAction, refundAction, reviewPaymentAction, saveInvoiceDraftAction } from "../actions";
import { InvoiceEditor } from "./InvoiceEditor";
import { CancelInvoiceForm, CreditNoteForm, InvoiceOps, InvoiceSettingsForm, RecordPaymentForm, RefundForm, ReviewForm } from "./InvoiceForms";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Invoice" };

const payTone = { SUBMITTED: "ONBOARDING", CONFIRMED: "COMPLETED", REJECTED: "FAILED" } as const;
const payLabel = { SUBMITTED: "To verify", CONFIRMED: "Confirmed", REJECTED: "Rejected" } as const;

export default async function InvoicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; created?: string; issued?: string; recorded?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getInvoiceForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { invoice: inv, timeline, today } = data;
  const draft = inv.status === "DRAFT";
  const tab = draft && sp.tab === "preview" ? "preview" : "edit";
  const [options, preview] = await Promise.all([invoiceFormOptions(admin, inv.clientId), draft && tab === "preview" ? previewInvoice(admin, id) : null]);
  const st = invoiceState(inv, today);
  const balance = balanceOf(inv);
  const open = inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID";
  const pdf = inv.document?.versions[0];
  const snapshot = inv.snapshot as unknown as InvoiceSnapshot | null;
  const pendingPdf = (!draft && pdf?.pdfStatus !== "READY") || inv.payments.some((p) => p.receipt?.document?.versions[0] && p.receipt.document.versions[0].pdfStatus !== "READY");
  const c = inv.currency;

  return (
    <>
      <RefreshWhile when={pendingPdf} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/invoices" className="hover:text-ink">Invoices</Link> <span aria-hidden>/</span> {inv.number ?? "Draft"}</nav>
      {sp.issued && !draft ? <p role="status" className="alert alert-success mb-5">Issued as {inv.number}. The client has been emailed a secure link to view and pay it.</p> : null}
      {sp.created ? <p role="status" className="alert alert-success mb-5">Draft created. It has no number and the client sees nothing until you issue it.</p> : null}
      {sp.recorded ? <p role="status" className="alert alert-success mb-5">Payment recorded. A receipt has been issued and emailed.</p> : null}

      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{inv.number ?? "Draft invoice"} · {invoiceKindLabel[inv.kind]}</p>
            <h1 className="mt-2 break-words text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{inv.title}</h1>
            <p className="mt-3 text-mist">
              <Link href={`/admin/clients/${inv.client.id}`} className="font-semibold text-white hover:text-orange">{inv.client.companyName}</Link>
              {inv.project ? <> · <Link href={`/admin/projects/${inv.project.id}`} className="hover:text-white">{inv.project.name}</Link></> : null}
              {inv.offer ? <> · from <Link href={`/admin/offers/${inv.offer.id}`} className="hover:text-white">{inv.offer.reference}</Link></> : null}
              {inv.repeatedFrom ? <> · repeats <Link href={`/admin/invoices/${inv.repeatedFrom.id}`} className="hover:text-white">{inv.repeatedFrom.number}</Link></> : null}
            </p>
            {inv.status === "ISSUED" || inv.status === "PARTIALLY_PAID" ? <SendByLink clientId={inv.client.id} purpose="INVOICE" id={inv.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} />
            {!draft ? <p className="whitespace-nowrap text-2xl font-semibold">{formatMoney(inv.totalMinor, c)}</p> : null}
            <p className="text-sm text-mist">{inv.issueDate ? `Issued ${formatDate(inv.issueDate)} · ` : ""}due {formatDate(inv.dueDate)}</p>
          </div>
        </div>
      </header>

      {draft ? (
        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_20rem]">
          <div className="grid min-w-0 content-start gap-6">
            <div className="flex flex-wrap gap-2" role="tablist" aria-label="View">
              <Link href={`/admin/invoices/${id}`} role="tab" aria-selected={tab === "edit"} className={`btn btn-sm ${tab === "edit" ? "btn-dark" : "btn-light"}`}>Edit</Link>
              <Link href={`/admin/invoices/${id}?tab=preview`} role="tab" aria-selected={tab === "preview"} className={`btn btn-sm ${tab === "preview" ? "btn-dark" : "btn-light"}`}>Preview</Link>
            </div>
            {tab === "edit" ? (
              <InvoiceEditor
                id={id} action={saveInvoiceDraftAction} projects={options.projects} taxReady={options.taxReady} razorpay={options.razorpay}
                values={{
                  title: inv.title, kind: inv.kind, projectId: inv.projectId ?? "", dueDate: dateInput(inv.dueDate), discount: inv.discountMinor ? moneyInput(inv.discountMinor) : "",
                  taxMode: inv.taxMode, taxRate: inv.taxMode === "NONE" ? "" : formatPercent(inv.taxRateBps), notes: inv.notes ?? "", paymentTerms: inv.paymentTerms ?? "", internalNotes: inv.internalNotes ?? "",
                  allowManual: inv.allowManual, allowRazorpay: inv.allowRazorpay, allowPartial: inv.allowPartial, repeatMonthly: inv.repeatMonthly, version: inv.version,
                  rows: inv.items.map((i) => ({ key: i.id, name: i.name, desc: i.description ?? "", sac: i.sacCode ?? "", qty: formatQuantity(i.quantityMilli), unit: moneyInput(i.unitMinor), discount: i.discountBps ? formatPercent(i.discountBps) : "" })),
                }}
              />
            ) : preview?.ok ? (
              <section className="card p-6 md:p-10" aria-label="Draft preview"><p className="mb-5 text-xs font-bold uppercase tracking-wider text-ember">Draft preview. The number is given when you issue it.</p><div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(preview.markup) }} /></section>
            ) : <p className="alert alert-error">{preview?.error ?? "Cannot preview this draft."}</p>}
          </div>
          <aside className="grid content-start gap-6">
            <section className="card p-6" aria-labelledby="iss-h">
              <h2 id="iss-h" className="text-lg font-semibold">Issue</h2>
              <p className="mt-2 text-sm text-slate">Save your changes first. Issuing gives the next number in the {"financial year's"} series, freezes the invoice and emails the client.</p>
              <InvoiceOps id={id} canIssue={inv.items.length > 0} issueHint={inv.items.length ? undefined : "Add and save at least one line first."} />
            </section>
          </aside>
        </div>
      ) : (
        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
          <div className="grid min-w-0 content-start gap-6">
            <section className="card grid gap-4 p-6 sm:grid-cols-4" aria-label="Amounts">
              {([["Invoice total", inv.totalMinor], ["Credited", inv.creditedMinor], ["Paid", inv.paidMinor], [balance < 0n ? "Overpaid" : "Balance due", balance < 0n ? -balance : balance]] as const).map(([l, v], i) => (
                <div key={l} className={i === 3 ? "rounded-2xl bg-ink p-4 text-white" : "rounded-2xl bg-panel p-4"}><p className={`text-xs font-bold uppercase tracking-wider ${i === 3 ? "text-mist" : "text-slate"}`}>{l}</p><p className={`mt-2 whitespace-nowrap text-xl font-semibold ${i === 3 && balance > 0n ? "text-orange" : ""}`}>{formatMoney(v, c)}</p></div>
              ))}
            </section>

            <section className="card p-6 md:p-8" aria-labelledby="pay-h">
              <h2 id="pay-h" className="text-xl font-semibold">Payments</h2>
              {inv.payments.length ? (
                <ul className="mt-5 grid gap-3">
                  {inv.payments.map((p) => {
                    const refundable = p.amountMinor - p.refundedMinor - p.refunds.filter((r) => r.status === "PENDING").reduce((s, r) => s + r.amountMinor, 0n);
                    const rpdf = p.receipt?.document?.versions[0];
                    return (
                      <li key={p.id} className="rounded-2xl bg-panel p-5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <p className="text-lg font-semibold">{formatMoney(p.amountMinor, p.currency)} <span className="text-base font-normal text-slate">by {methodLabel[p.method]}</span></p>
                            <p className="text-sm text-slate">{p.source === "CLIENT" ? "Reported by the client" : p.source === "RAZORPAY" ? "Online, confirmed by Razorpay" : "Recorded by you"} · paid {formatDate(p.paidOn)}{p.reference ? ` · ref ${p.reference}` : ""}</p>
                            {p.note ? <p className="mt-1 text-sm">{p.note}</p> : null}
                            {p.rejectReason ? <p className="mt-1 text-sm text-danger">Rejected: {p.rejectReason}</p> : null}
                            {p.refundedMinor > 0n ? <p className="mt-1 text-sm">Refunded {formatMoney(p.refundedMinor, p.currency)}</p> : null}
                            {p.refunds.filter((r) => r.status !== "PROCESSED").map((r) => <p key={r.id} className="mt-1 text-sm text-slate">Refund of {formatMoney(r.amountMinor, p.currency)} {r.status === "PENDING" ? "waiting for Razorpay" : "failed"}</p>)}
                          </div>
                          <StatusBadge status={payTone[p.status]} label={payLabel[p.status]} />
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          {p.proofFileId ? <a href={`/api/payments/${p.id}/proof`} target="_blank" rel="noopener" className="btn btn-light btn-sm">View proof</a> : null}
                          {p.receipt ? (rpdf?.pdfStatus === "READY" ? <a href={`/api/documents/${rpdf.id}/pdf`} className="btn btn-light btn-sm">Receipt {p.receipt.number}</a> : <span className="btn btn-light btn-sm opacity-60">Receipt {p.receipt.number}, making PDF</span>) : null}
                        </div>
                        {p.status === "SUBMITTED" ? <ReviewForm action={reviewPaymentAction.bind(null, id, p.id)} /> : null}
                        {p.status === "CONFIRMED" && refundable > 0n ? <div className="max-w-md"><RefundForm action={refundAction.bind(null, id, p.id)} max={moneyInput(refundable)} online={p.method === "RAZORPAY"} /></div> : null}
                      </li>
                    );
                  })}
                </ul>
              ) : <p className="mt-2 text-slate">No payments yet.</p>}
              {inv.orders.some((o) => o.lastError || o.status === "CREATED") ? (
                <div className="mt-5 border-t border-line pt-4">
                  <h3 className="text-sm font-semibold">Online payment attempts</h3>
                  <ul className="mt-2 grid gap-1 text-sm text-slate">
                    {inv.orders.map((o) => <li key={o.id}>{formatDate(o.createdAt, true)} · {formatMoney(o.amountMinor, o.currency)} · {o.status === "PAID" ? "paid" : o.status === "EXPIRED" ? "expired" : o.lastError ? `failed: ${o.lastError}` : "started"}{o.mode === "test" ? " · test mode" : ""}</li>)}
                  </ul>
                </div>
              ) : null}
            </section>

            {inv.creditNotes.length ? (
              <section className="card p-6 md:p-8" aria-labelledby="cn-h">
                <h2 id="cn-h" className="text-xl font-semibold">Credit notes</h2>
                <ul className="mt-4 grid gap-2">
                  {inv.creditNotes.map((n) => { const v = n.document?.versions[0]; return (
                    <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4">
                      <span><span className="font-semibold">{n.number}</span> · {formatMoney(n.amountMinor, c)} · {formatDate(n.createdAt)}<span className="block text-sm text-slate">{n.reason}</span></span>
                      {v?.pdfStatus === "READY" ? <a href={`/api/documents/${v.id}/pdf`} className="btn btn-light btn-sm">PDF</a> : null}
                    </li>
                  ); })}
                </ul>
              </section>
            ) : null}

            {snapshot ? <section className="card p-6 md:p-10" aria-label="Invoice as issued"><div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(invoiceMarkup(snapshot)) }} /></section> : null}
          </div>

          <aside className="grid content-start gap-6">
            <section className="card p-6" aria-labelledby="act-h">
              <h2 id="act-h" className="text-lg font-semibold">Invoice</h2>
              {pdf?.pdfStatus === "READY" ? (
                <div className="mt-3 grid gap-2"><a href={`/api/documents/${pdf.id}/pdf`} className="btn btn-orange btn-sm">Download PDF</a><a href={`/api/documents/${pdf.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light btn-sm">View it</a></div>
              ) : <p className="mt-2 text-sm text-slate">Making the PDF</p>}
              {open ? <RecordPaymentForm action={recordPaymentAction.bind(null, id)} today={todayIST().ymd} balance={balance > 0n ? moneyInput(balance) : ""} /> : null}
              {open && balance > 0n ? <CreditNoteForm action={creditNoteAction.bind(null, id)} max={moneyInput(balance)} /> : null}
              {inv.status === "ISSUED" && inv.creditedMinor === 0n ? <CancelInvoiceForm action={cancelInvoiceAction.bind(null, id)} /> : null}
              {inv.cancelReason ? <p className="mt-3 text-sm text-slate">Cancelled: {inv.cancelReason}</p> : null}
            </section>
            {inv.status !== "CANCELLED" ? (
              <section className="card p-6" aria-labelledby="set-h">
                <h2 id="set-h" className="text-lg font-semibold">Payment options</h2>
                <InvoiceSettingsForm action={invoiceSettingsAction.bind(null, id)} razorpay={options.razorpay} values={{ internalNotes: inv.internalNotes ?? "", allowManual: inv.allowManual, allowRazorpay: inv.allowRazorpay, repeatMonthly: inv.repeatMonthly }} />
                {inv.repeatMonthly && inv.nextRepeatOn ? <p className="hint mt-2">Next copy drafted on {formatDate(inv.nextRepeatOn)}.</p> : null}
              </section>
            ) : null}
            <section className="card p-6" aria-labelledby="tl-h">
              <h2 id="tl-h" className="text-lg font-semibold">History</h2>
              <ol className="mt-4 grid gap-4 border-l border-line pl-5">
                {timeline.map((t) => (
                  <li key={String(t.id)} className="relative">
                    <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                    <p className="text-[.95rem] font-medium">{ACTION_LABEL[t.action] ?? t.action}</p>
                    <p className="text-xs text-slate">{formatDate(t.at, true)}</p>
                  </li>
                ))}
              </ol>
            </section>
          </aside>
        </div>
      )}
    </>
  );
}
