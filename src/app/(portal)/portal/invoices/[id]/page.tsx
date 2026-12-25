import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnInvoice, todayIST } from "@/portal/server/billing/service";
import { invoiceState, invoiceStateLabel, invoiceStateTone, methodLabel } from "@/portal/server/billing/types";
import { renderMarkup } from "@/portal/server/documents/markup";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { AppError } from "@/portal/server/errors";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { RefreshWhile } from "@/portal/components/signing/SigningBits";
import { submitPaymentAction } from "../actions";
import { ManualPayForm, PayOnline } from "./PayPanel";

export const metadata: Metadata = { title: "Invoice" };

export default async function PortalInvoice({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ paid?: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  const { paid } = await searchParams;
  let inv;
  try {
    inv = await getOwnInvoice(me, id.slice(0, 40));
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const st = invoiceState(inv, inv.today);
  const pdf = inv.document?.versions[0];
  const c = inv.currency;
  const waiting = inv.payments.filter((p) => p.status === "SUBMITTED");
  const making = pdf?.pdfStatus !== "READY" || inv.payments.some((p) => p.receipt && p.receipt.document?.versions[0]?.pdfStatus !== "READY");
  return (
    <>
      <RefreshWhile when={making} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/invoices" className="hover:text-ink">Invoices</Link> <span aria-hidden>/</span> {inv.number}</nav>
      {paid && inv.payments.some((p) => p.method === "RAZORPAY" && p.status === "CONFIRMED") ? <p role="status" className="alert alert-success mb-5">Payment received. Thank you. Your receipt is on its way by email.</p> : null}
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <article className="card min-w-0 p-6 md:p-10">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate">Invoice {inv.number}</p>
            {pdf?.pdfStatus === "READY" ? <a href={`/api/documents/${pdf.id}/pdf`} className="btn btn-light btn-sm">Download PDF</a> : <span className="text-sm text-slate">Preparing the PDF</span>}
          </div>
          <h1 className="mb-6 break-words text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{inv.title}</h1>
          <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(inv.markup) }} />
        </article>

        <aside className="order-first grid content-start gap-6 xl:order-none">
          <section className="card-dark p-6" aria-labelledby="bal-h">
            <div className="flex items-start justify-between gap-3"><h2 id="bal-h" className="text-lg font-semibold">{st === "PAID" ? "Paid in full" : st === "CANCELLED" ? "Cancelled" : st === "CREDITED" ? "Credited" : "To pay"}</h2><StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} /></div>
            <p className="mt-3 whitespace-nowrap text-[2.4rem] font-semibold leading-none tracking-[-0.03em]">{formatMoney(inv.balanceMinor > 0n ? inv.balanceMinor : 0n, c)}</p>
            <dl className="mt-4 grid gap-1 text-sm text-mist">
              <div className="flex justify-between gap-3"><dt>Invoice total</dt><dd className="text-white">{formatMoney(inv.totalMinor, c)}</dd></div>
              {inv.creditedMinor > 0n ? <div className="flex justify-between gap-3"><dt>Credited</dt><dd className="text-white">minus {formatMoney(inv.creditedMinor, c)}</dd></div> : null}
              {inv.paidMinor > 0n ? <div className="flex justify-between gap-3"><dt>Paid</dt><dd className="text-white">minus {formatMoney(inv.paidMinor, c)}</dd></div> : null}
              <div className="flex justify-between gap-3"><dt>Due by</dt><dd className={st === "OVERDUE" ? "text-orange" : "text-white"}>{formatDate(inv.dueDate)}</dd></div>
            </dl>
            {inv.balanceMinor < 0n ? <p className="mt-3 text-sm text-mist">You paid {formatMoney(-inv.balanceMinor, c)} more than the invoice. We will be in touch to return it.</p> : null}
            {st === "CANCELLED" && inv.cancelReason ? <p className="mt-3 text-sm text-mist">{inv.cancelReason}</p> : null}
          </section>

          {waiting.length ? <p className="alert alert-info">{waiting.length === 1 ? "A payment you told us about is" : `${waiting.length} payments you told us about are`} waiting for us to confirm it against our bank records.</p> : null}

          {inv.canPayOnline ? (
            <section className="card p-6" aria-labelledby="online-h">
              <h2 id="online-h" className="text-lg font-semibold">Pay online</h2>
              <div className="mt-3"><PayOnline id={inv.id} balanceMinor={Number(inv.balanceMinor)} allowPartial={inv.allowPartial} balanceInput={moneyInput(inv.balanceMinor)} /></div>
            </section>
          ) : null}

          {inv.canPayManually ? (
            <section className="card p-6" aria-labelledby="manual-h">
              <h2 id="manual-h" className="text-lg font-semibold">Pay by bank transfer or UPI</h2>
              <dl className="mt-3 grid gap-2 text-sm">
                {inv.manual.upiId ? <div><dt className="text-slate">UPI ID</dt><dd className="font-semibold">{inv.manual.upiId}</dd></div> : null}
                {inv.manual.bank ? (
                  <>
                    {inv.manual.bank.accountName ? <div><dt className="text-slate">Account name</dt><dd className="font-semibold">{inv.manual.bank.accountName}</dd></div> : null}
                    {inv.manual.bank.bankName ? <div><dt className="text-slate">Bank</dt><dd className="font-semibold">{inv.manual.bank.bankName}</dd></div> : null}
                    {inv.manual.bank.accountNumber ? <div><dt className="text-slate">Account number</dt><dd className="font-semibold">{inv.manual.bank.accountNumber}</dd></div> : null}
                    {inv.manual.bank.ifsc ? <div><dt className="text-slate">IFSC</dt><dd className="font-semibold">{inv.manual.bank.ifsc}</dd></div> : null}
                  </>
                ) : null}
                <div><dt className="text-slate">Reference to quote</dt><dd className="font-semibold">{inv.number}</dd></div>
              </dl>
              {inv.manual.hasQr ? <img src="/api/settings/upi-qr" alt="UPI QR code for Works Beyond" className="mt-4 w-44 rounded-2xl border border-line bg-white p-2" /> : null}
              {inv.manual.instructions ? <p className="mt-3 whitespace-pre-line text-sm text-slate">{inv.manual.instructions}</p> : null}
              {!inv.manual.upiId && !inv.manual.bank ? <p className="mt-2 text-sm text-slate">Write to us for our bank details, then tell us about the payment here.</p> : null}
              <h3 className="mt-6 font-semibold">Already paid?</h3>
              <div className="mt-3"><ManualPayForm action={submitPaymentAction.bind(null, inv.id)} balance={moneyInput(inv.balanceMinor)} today={todayIST().ymd} /></div>
            </section>
          ) : null}

          <section className="card p-6" aria-labelledby="hist-h">
            <h2 id="hist-h" className="text-lg font-semibold">Payment history</h2>
            {inv.payments.length || inv.creditNotes.length ? (
              <ul className="mt-3 grid gap-3">
                {inv.payments.map((p) => {
                  const r = p.receipt?.document?.versions[0];
                  return (
                    <li key={p.id} className="rounded-2xl bg-panel p-4 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <span><span className="block font-semibold">{formatMoney(p.amountMinor, c)} by {methodLabel[p.method]}</span><span className="block text-slate">{formatDate(p.paidOn)}{p.reference ? ` · ${p.reference}` : ""}</span></span>
                        <span className={`badge ${p.status === "CONFIRMED" ? "bg-[#e9f6ef] text-[#1f7a4d]" : p.status === "REJECTED" ? "bg-[#fff1f0] text-danger" : "bg-[#fff3e6] text-[#a4520a]"}`}>{p.status === "CONFIRMED" ? "Confirmed" : p.status === "REJECTED" ? "Not confirmed" : "Being checked"}</span>
                      </div>
                      {p.rejectReason ? <p className="mt-2 text-slate">{p.rejectReason}</p> : null}
                      {p.refundedMinor > 0n ? <p className="mt-2 text-slate">{formatMoney(p.refundedMinor, c)} refunded</p> : null}
                      {p.receipt ? (r?.pdfStatus === "READY" ? <a href={`/api/documents/${r.id}/pdf`} className="mt-2 inline-block font-semibold hover:text-orange">Receipt {p.receipt.number}</a> : <span className="mt-2 block text-slate">Receipt {p.receipt.number} is being prepared</span>) : null}
                    </li>
                  );
                })}
                {inv.creditNotes.map((n) => { const v = n.document?.versions[0]; return (
                  <li key={n.number} className="rounded-2xl bg-panel p-4 text-sm">
                    <span className="block font-semibold">Credit note {n.number}: {formatMoney(n.amountMinor, c)}</span><span className="block text-slate">{n.reason}</span>
                    {v?.pdfStatus === "READY" ? <a href={`/api/documents/${v.id}/pdf`} className="mt-2 inline-block font-semibold hover:text-orange">Download</a> : null}
                  </li>
                ); })}
              </ul>
            ) : <p className="mt-2 text-sm text-slate">No payments yet.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
