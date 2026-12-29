import type { ReactNode } from "react";
import type { ClientActor } from "@/portal/server/auth/policy";
import { db } from "@/portal/server/db";
import { getOwnOffer } from "@/portal/server/offers/service";
import { offerKindLabel, offerStatusLabel } from "@/portal/server/offers/types";
import { getSigningSession } from "@/portal/server/signatures/service";
import { ownCare } from "@/portal/server/care/amc";
import { amcStatusLabel, amcStatusTone } from "@/portal/server/care/types";
import { getOwnInvoice, todayIST } from "@/portal/server/billing/service";
import { invoiceState, invoiceStateLabel, invoiceStateTone, methodLabel } from "@/portal/server/billing/types";
import { getOwnDeliverable } from "@/portal/server/deliverables/service";
import { getOwnChange } from "@/portal/server/deliverables/changes";
import { changeStatusLabel, changeStatusTone, deliverableKindLabel, deliverableStatusLabel, deliverableStatusTone, formatBytes, versionStatusLabel } from "@/portal/server/deliverables/types";
import { getOwnForm } from "@/portal/server/onboarding/service";
import { ACCESS_NOTE, formFor } from "@/portal/server/onboarding/forms";
import { uploadLimit } from "@/portal/server/files/service";
import { renderMarkup } from "@/portal/server/documents/markup";
import { formatMoney, moneyInput } from "@/portal/server/money";
import { Logo, StatusBadge, formatDate } from "@/portal/components/ui";
import { SigningPanel } from "@/portal/components/signing/SigningPanel";
import { DeclineForm, RefreshWhile } from "@/portal/components/signing/SigningBits";
import { Conversation, FileList } from "@/portal/components/delivery/Bits";
import { ChangeDecision, DeliverableDecision } from "@/portal/components/delivery/Decide";
import { OpButton, SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { OnboardingFormView } from "@/portal/components/onboarding/OnboardingForm";
import { FeedbackForm, ResponseForms } from "./ResponseForms";
import { ManualPayForm, PayOnline } from "./PayPanel";
import * as A from "./actions";

export const WHATSAPP = "https://wa.me/919014621810";

type V = { token: string; actor: ClientActor; targetId: string; done?: string };
const files = (token: string) => `/api/links/${token}/files`;

/** The frame for every link page: the brand, who it is for, and a way to reach us. No navigation, no account. */
export function LinkShell({ company, children }: { company: string; children: ReactNode }) {
  return (
    <div className="min-h-dvh px-3 pb-10 pt-3 sm:px-4 sm:pt-4">
      <header className="card-dark mx-auto flex max-w-[72rem] flex-wrap items-center justify-between gap-3 !rounded-[2rem] px-4 py-3 sm:px-6">
        <span className="flex items-center gap-4"><Logo tone="dark" className="h-8 w-auto sm:h-9" /><span className="hidden border-l border-white/15 pl-4 text-sm text-mist md:block">{company}</span></span>
        <a href={WHATSAPP} rel="noopener noreferrer" className="btn btn-sm btn-light">Message us on WhatsApp</a>
      </header>
      <main id="main" className="mx-auto mt-6 max-w-[72rem]">{children}</main>
      <p className="mx-auto mt-8 max-w-[72rem] text-center text-xs text-slate">This link is only for {company}. Please do not forward it. Works Beyond · From Idea to Impact</p>
    </div>
  );
}

const Done = ({ text }: { text?: string }) => (text ? <p role="status" className="alert alert-success mb-5">{text}</p> : null);

/* ─── Quotation or proposal ─────────────────────────────────────────────── */

export async function OfferView({ token, actor, targetId }: V) {
  const o = await getOwnOffer(actor, targetId);
  const v = o.current;
  const s = v.snapshot;
  const kind = offerKindLabel[o.kind];
  const contact = await db.clientContact.findUnique({ where: { id: actor.contactId }, select: { name: true, designation: true } });
  const total = `${formatMoney(BigInt(s.oneTime.totalMinor), s.currency)}${BigInt(s.monthly.totalMinor) > 0n ? ` + ${formatMoney(BigInt(s.monthly.totalMinor), s.currency)} a month` : ""}`;
  const resp = v.response as { fullName?: string; designation?: string | null; contactName?: string; at?: string } | null;
  const pdf = v.documentVersion?.pdfStatus === "READY" ? v.documentVersion.fileId : null;
  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
      <article className="card min-w-0 p-6 md:p-10">
        <div className="mb-8 flex flex-wrap items-center gap-3 border-b border-line pb-6">
          <span className="text-xs font-bold uppercase tracking-wider text-slate">{kind} · {o.reference} · version {v.version}</span>
          <StatusBadge status={v.status === "SUPERSEDED" ? "ARCHIVED" : v.status} label={v.expired && (v.status === "SENT" || v.status === "VIEWED") ? "Expired" : offerStatusLabel[v.status]} />
        </div>
        <h1 className="mb-6 break-words text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{s.title}</h1>
        <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(v.markup) }} />
      </article>
      <aside className="grid content-start gap-6">
        <section className="card-dark p-6" aria-labelledby="dec-h">
          <p className="eyebrow">Total</p>
          <p className="mt-2 text-3xl font-semibold">{formatMoney(BigInt(s.oneTime.totalMinor), s.currency)}</p>
          {BigInt(s.monthly.totalMinor) > 0n ? <p className="text-mist">+ {formatMoney(BigInt(s.monthly.totalMinor), s.currency)} a month</p> : null}
          <p className="mt-2 text-sm text-mist">{s.taxMode === "NONE" ? "No tax added" : "Including GST"} · valid until {formatDate(v.validUntil)}</p>
          <h2 id="dec-h" className="sr-only">Your decision</h2>
          <div className="mt-5">
            {v.status === "ACCEPTED" && resp ? (
              <p className="rounded-2xl bg-white/[.08] p-4 text-sm">Accepted by <strong>{resp.fullName}</strong>{resp.designation ? `, ${resp.designation}` : ""} on {resp.at ? formatDate(resp.at, true) : ""}. Thank you.</p>
            ) : v.status === "REJECTED" ? (
              <p className="rounded-2xl bg-white/[.08] p-4 text-sm">Declined by {resp?.contactName} on {resp?.at ? formatDate(resp.at, true) : ""}. We may send you an updated version.</p>
            ) : v.canRespond ? (
              <ResponseForms respond={A.linkOfferRespond.bind(null, token)} version={v.version} contentHash={v.contentHash} kind={kind} defaultName={contact?.name ?? ""} defaultDesignation={contact?.designation ?? ""} total={total} />
            ) : (
              <p className="rounded-2xl bg-white/[.08] p-4 text-sm">{v.expired ? "This has passed its validity date. Ask us below and we will send an updated version." : "This version can no longer be answered."}</p>
            )}
          </div>
        </section>
        {pdf ? (
          <section className="card flex items-center justify-between gap-3 p-5">
            <span className="text-sm font-semibold">PDF copy</span>
            <span className="flex gap-2">
              <a href={`${files(token)}/${pdf}?inline=1`} target="_blank" rel="noopener noreferrer" className="btn btn-light btn-sm">View</a>
              <a href={`${files(token)}/${pdf}`} className="btn btn-dark btn-sm">Download</a>
            </span>
          </section>
        ) : null}
        <section className="card p-6" aria-labelledby="q-h">
          <h2 id="q-h" className="text-lg font-semibold">Questions and changes</h2>
          {o.feedback.length ? (
            <ul className="mt-4 grid gap-3">
              {o.feedback.map((f) => (
                <li key={f.id} className={`rounded-2xl p-4 text-sm ${f.fromClient ? "bg-panel" : "bg-[#fff8f3]"}`}>
                  <p className="font-semibold">{f.fromClient ? f.authorName : `${f.authorName}, Works Beyond`}</p>
                  <p className="mt-1 whitespace-pre-wrap">{f.body}</p>
                  <p className="mt-1 text-xs text-slate">{formatDate(f.createdAt, true)}</p>
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-sm text-slate">Not quite right? Tell us what to change and we will send an updated version.</p>}
          {o.status !== "ACCEPTED" && v.canRespond ? <FeedbackForm action={A.linkOfferFeedback.bind(null, token)} /> : null}
        </section>
      </aside>
    </div>
  );
}

/* ─── Signing ───────────────────────────────────────────────────────────── */

export async function SignView({ token, actor, targetId }: V) {
  const s = await getSigningSession(actor, targetId);
  const { request: r, document: d, signatory: me } = s;
  const canSign = r.status === "PENDING" && me.status === "PENDING";
  return (
    <>
      <RefreshWhile when={r.status === "COMPLETED" && r.pdfStatus !== "READY" && r.pdfStatus !== "FAILED"} />
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <article className="card min-w-0 p-6 md:p-10" aria-labelledby="doc-h">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-slate">{d.label} · {d.reference} · version {d.version}{d.pageCount ? ` · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}` : ""}</span>
            {d.fileId ? <a href={`${files(token)}/${d.fileId}?inline=1`} target="_blank" rel="noopener noreferrer" className="btn btn-light btn-sm">Open the PDF</a> : null}
          </div>
          <h1 id="doc-h" className="mb-6 break-words text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{d.title}</h1>
          <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(d.body) }} />
        </article>
        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="sign-h">
            <h2 id="sign-h" className="text-xl font-semibold">{canSign ? "Sign this document" : r.status === "COMPLETED" ? "Signed by everyone" : me.status === "SIGNED" ? "You have signed" : me.status === "DECLINED" ? "Declined" : "Signing closed"}</h2>
            {r.message && canSign ? <p className="mt-2 whitespace-pre-wrap text-sm text-slate">{r.message}</p> : null}
            {r.dueDate && canSign ? <p className="mt-2 text-sm text-slate">Please sign by {formatDate(r.dueDate)}.</p> : null}
            <div className="mt-5">
              {canSign ? (
                <>
                  <SigningPanel start={A.linkSignStart.bind(null, token)} sign={A.linkSign.bind(null, token)} defaultName={me.name} defaultDesignation={me.designation ?? ""}
                    askEffectiveDate={r.askEffectiveDate} consentText={s.consent.text} consentVersion={s.consent.version} documentLabel={d.label} />
                  <div className="mt-5 border-t border-line pt-4"><DeclineForm action={A.linkSignDecline.bind(null, token)} /></div>
                </>
              ) : r.status === "COMPLETED" ? (
                r.pdfStatus === "READY" && r.signedFileId
                  ? <div className="grid gap-2"><a href={`${files(token)}/${r.signedFileId}`} className="btn btn-orange">Download the signed copy</a><a href={`${files(token)}/${r.signedFileId}?inline=1`} target="_blank" rel="noopener noreferrer" className="btn btn-light">View it</a></div>
                  : <p className="text-sm text-slate">Preparing the signed copy with its signature certificate. This takes a few seconds.</p>
              ) : me.status === "SIGNED" ? (
                <p className="text-sm text-slate">Thank you. Signed on {me.record ? formatDate(me.record.signedAt, true) : ""}. We will email you when everyone has signed.</p>
              ) : me.status === "DECLINED" ? (
                <p className="text-sm text-slate">You declined to sign this. We have been told and will be in touch with an updated version.</p>
              ) : r.status === "CANCELLED" ? (
                <p className="text-sm text-slate">This request was cancelled{r.cancelReason ? `: ${r.cancelReason}` : "."}</p>
              ) : <p className="text-sm text-slate">This request is closed. We will be in touch.</p>}
            </div>
          </section>
          <section className="card p-6" aria-labelledby="who-h">
            <h2 id="who-h" className="text-lg font-semibold">Signers</h2>
            <ul className="mt-3 grid gap-2 text-sm">
              {s.others.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-3">
                  <span>{o.name}{o.kind === "WORKS_BEYOND" ? ", Works Beyond" : o.designation ? `, ${o.designation}` : ""}</span>
                  <span className={o.status === "SIGNED" ? "font-semibold text-[#1f7a4d]" : "text-slate"}>{o.status === "SIGNED" ? "Signed" : o.status === "DECLINED" ? "Declined" : "Waiting"}</span>
                </li>
              ))}
            </ul>
            <p className="hint mt-4 break-all">Document fingerprint (SHA-256): {r.documentSha256}</p>
          </section>
        </aside>
      </div>
    </>
  );
}

/* ─── AMC (website maintenance) terms ───────────────────────────────────── */

export async function AmcView({ token, actor, targetId }: V) {
  const a = (await ownCare(actor)).find((x) => x.id === targetId);
  if (!a) return <p className="card p-6">This maintenance plan is no longer available. Message us and we will help.</p>;
  const latest = a.versions[0]!;
  const needsAccept = a.status === "OPEN" && latest.needsAcceptance && !latest.acceptedAt;
  return (
    <section className="card mx-auto max-w-3xl p-6 md:p-8" aria-labelledby="amc-h">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div><p className="eyebrow">Website maintenance plan</p><h1 id="amc-h" className="mt-2 text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{a.title}</h1><p className="text-sm text-slate">{a.reference} · {latest.planName} · covers {a.coverage.map((c) => c.asset.name).join(", ")}</p></div>
        <StatusBadge status={amcStatusTone[a.display]!} label={amcStatusLabel[a.display]} />
      </div>
      <p className="mt-4 text-lg font-semibold">{formatMoney(latest.feeMinor - latest.discountMinor, latest.currency)} <span className="text-sm font-normal text-slate">a year, plus GST if any. {latest.allowance} complimentary minor updates a year.</span></p>
      <div className="mt-5 grid gap-4 rounded-2xl bg-panel p-5 md:grid-cols-2">
        <div><p className="text-sm font-semibold">Included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{latest.inclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <div><p className="text-sm font-semibold">Not included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{latest.exclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
        <p className="text-sm md:col-span-2"><span className="font-semibold">One minor update: </span>{latest.minorDefinition}</p>
      </div>
      {needsAccept ? (
        <div className="mt-5 rounded-2xl bg-[#fff8f3] p-5">
          <h2 className="font-semibold">Accept the terms</h2>
          <p className="mt-1 text-sm text-slate">Your acceptance is recorded with your name and the time.</p>
          <div className="mt-4"><SimpleForm idPrefix="amc" action={A.linkAmcAccept.bind(null, token)} submit="Accept terms" tone="btn-orange" fields={[{ name: "contentHash", label: "", type: "hidden", value: latest.contentHash }, { name: "agree", label: "I have read these maintenance terms and accept them for my company", type: "checkbox" }]} /></div>
        </div>
      ) : latest.acceptedAt ? <p className="mt-5 rounded-2xl bg-panel p-4 text-sm">Accepted by {latest.acceptedByName} on {formatDate(latest.acceptedAt)}. Thank you.</p> : null}
    </section>
  );
}

/* ─── Invoice ───────────────────────────────────────────────────────────── */

export async function InvoiceView({ token, actor, targetId, done }: V) {
  const inv = await getOwnInvoice(actor, targetId);
  const st = invoiceState(inv, inv.today);
  const pdf = inv.document?.versions[0];
  const c = inv.currency;
  const waiting = inv.payments.filter((p) => p.status === "SUBMITTED");
  const making = pdf?.pdfStatus !== "READY" || inv.payments.some((p) => p.receipt && p.receipt.document?.versions[0]?.pdfStatus !== "READY");
  const doc = (v: { pdfStatus: string; fileId: string | null } | undefined) => (v?.pdfStatus === "READY" && v.fileId ? `${files(token)}/${v.fileId}` : null);
  const pay = { start: A.linkPayStart.bind(null, token), confirm: A.linkPayConfirm.bind(null, token), note: A.linkPayNote.bind(null, token) };
  return (
    <>
      <RefreshWhile when={making} />
      <Done text={done === "paid" ? "Payment received. Thank you. Your receipt is on its way by email." : undefined} />
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <article className="card min-w-0 p-6 md:p-10">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-5">
            <p className="text-xs font-bold uppercase tracking-wider text-slate">Invoice {inv.number}</p>
            {doc(pdf) ? <a href={doc(pdf)!} className="btn btn-light btn-sm">Download PDF</a> : <span className="text-sm text-slate">Preparing the PDF</span>}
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
              <div className="mt-3"><PayOnline id={inv.id} balanceMinor={Number(inv.balanceMinor)} allowPartial={inv.allowPartial} balanceInput={moneyInput(inv.balanceMinor)} act={pay} /></div>
            </section>
          ) : null}
          {inv.canPayManually ? (
            <section className="card p-6" aria-labelledby="manual-h">
              <h2 id="manual-h" className="text-lg font-semibold">Pay by bank transfer or UPI</h2>
              <dl className="mt-3 grid gap-2 text-sm">
                {inv.manual.upiId ? <div><dt className="text-slate">UPI ID</dt><dd className="font-semibold">{inv.manual.upiId}</dd></div> : null}
                {inv.manual.bank?.accountName ? <div><dt className="text-slate">Account name</dt><dd className="font-semibold">{inv.manual.bank.accountName}</dd></div> : null}
                {inv.manual.bank?.bankName ? <div><dt className="text-slate">Bank</dt><dd className="font-semibold">{inv.manual.bank.bankName}</dd></div> : null}
                {inv.manual.bank?.accountNumber ? <div><dt className="text-slate">Account number</dt><dd className="font-semibold">{inv.manual.bank.accountNumber}</dd></div> : null}
                {inv.manual.bank?.ifsc ? <div><dt className="text-slate">IFSC</dt><dd className="font-semibold">{inv.manual.bank.ifsc}</dd></div> : null}
                <div><dt className="text-slate">Reference to quote</dt><dd className="font-semibold">{inv.number}</dd></div>
              </dl>
              {/* eslint-disable-next-line @next/next/no-img-element -- served by the link's own route, not the image optimizer */}
              {inv.manual.hasQr ? <img src={`/api/links/${token}/upi-qr`} alt="UPI QR code for Works Beyond" className="mt-4 w-44 rounded-2xl border border-line bg-white p-2" /> : null}
              {inv.manual.instructions ? <p className="mt-3 whitespace-pre-line text-sm text-slate">{inv.manual.instructions}</p> : null}
              {!inv.manual.upiId && !inv.manual.bank ? <p className="mt-2 text-sm text-slate">Message us for our bank details, then tell us about the payment here.</p> : null}
              <h3 className="mt-6 font-semibold">Already paid?</h3>
              <div className="mt-3"><ManualPayForm action={A.linkPayManual.bind(null, token)} balance={moneyInput(inv.balanceMinor)} today={todayIST().ymd} /></div>
            </section>
          ) : null}
          <section className="card p-6" aria-labelledby="hist-h">
            <h2 id="hist-h" className="text-lg font-semibold">Payment history</h2>
            {inv.payments.length || inv.creditNotes.length ? (
              <ul className="mt-3 grid gap-3">
                {inv.payments.map((p) => {
                  const receipt = doc(p.receipt?.document?.versions[0]);
                  return (
                    <li key={p.id} className="rounded-2xl bg-panel p-4 text-sm">
                      <div className="flex items-start justify-between gap-3">
                        <span><span className="block font-semibold">{formatMoney(p.amountMinor, c)} by {methodLabel[p.method]}</span><span className="block text-slate">{formatDate(p.paidOn)}{p.reference ? ` · ${p.reference}` : ""}</span></span>
                        <span className={`badge ${p.status === "CONFIRMED" ? "bg-[#e9f6ef] text-[#1f7a4d]" : p.status === "REJECTED" ? "bg-[#fff1f0] text-danger" : "bg-[#fff3e6] text-[#a4520a]"}`}>{p.status === "CONFIRMED" ? "Confirmed" : p.status === "REJECTED" ? "Not confirmed" : "Being checked"}</span>
                      </div>
                      {p.rejectReason ? <p className="mt-2 text-slate">{p.rejectReason}</p> : null}
                      {p.refundedMinor > 0n ? <p className="mt-2 text-slate">{formatMoney(p.refundedMinor, c)} refunded</p> : null}
                      {p.receipt ? (receipt ? <a href={receipt} className="mt-2 inline-block font-semibold hover:text-orange">Receipt {p.receipt.number}</a> : <span className="mt-2 block text-slate">Receipt {p.receipt.number} is being prepared</span>) : null}
                    </li>
                  );
                })}
                {inv.creditNotes.map((n) => { const href = doc(n.document?.versions[0]); return (
                  <li key={n.number} className="rounded-2xl bg-panel p-4 text-sm">
                    <span className="block font-semibold">Credit note {n.number}: {formatMoney(n.amountMinor, c)}</span><span className="block text-slate">{n.reason}</span>
                    {href ? <a href={href} className="mt-2 inline-block font-semibold hover:text-orange">Download</a> : null}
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

/* ─── Work to review ────────────────────────────────────────────────────── */

const DELIVERABLE_DONE: Record<string, string> = { received: "Thank you. We have recorded that you received the files." };

export async function DeliverableView({ token, actor, targetId, done }: V) {
  const d = await getOwnDeliverable(actor, targetId);
  const current = d.versions[0];
  const older = d.versions.slice(1);
  const company = await db.client.findUniqueOrThrow({ where: { id: actor.clientId }, select: { companyName: true } });
  const approved = d.versions.find((v) => v.id === d.approvedVersionId);
  const base = files(token);
  return (
    <>
      <Done text={done ? DELIVERABLE_DONE[done] : undefined} />
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{deliverableKindLabel[d.kind]} · {d.project.name}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{d.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3"><StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} />{d.milestone ? <span className="text-sm text-mist">Part of {d.milestone.title}</span> : null}</div>
        {d.description ? <p className="mt-4 max-w-3xl whitespace-pre-wrap text-mist">{d.description}</p> : null}
      </header>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          {current ? (
            <section className="card p-6 md:p-8" aria-labelledby="cv-h">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="cv-h" className="text-xl font-semibold">Version {current.version}</h2>
                <StatusBadge status={current.status === "APPROVED" ? "COMPLETED" : current.status === "IN_REVIEW" ? "ONBOARDING" : "IN_REVIEW"} label={versionStatusLabel[current.status]} />
              </div>
              <p className="mt-1 text-sm text-slate">Sent {current.submittedAt ? formatDate(current.submittedAt, true) : ""}</p>
              {current.note ? <p className="mt-4 whitespace-pre-wrap">{current.note}</p> : null}
              <FileList files={current.files.map((f) => f.file)} previewUrl={current.previewUrl} base={base} />
              {current.status === "IN_REVIEW" && current.contentHash ? (
                <div className="mt-6 border-t border-line pt-6">
                  <h3 className="text-lg font-semibold">Your decision</h3>
                  <p className="mt-1 text-sm text-slate">Approving covers version {current.version} exactly as shown here.{d.includedRevisions !== null ? ` Your scope includes ${d.includedRevisions} ${d.includedRevisions === 1 ? "revision" : "revisions"}; ${d.revisionCount} used so far.` : ""}</p>
                  <div className="mt-4"><DeliverableDecision action={A.linkDeliverableDecide.bind(null, token)} versionId={current.id} contentHash={current.contentHash} version={current.version} companyName={company.companyName} /></div>
                </div>
              ) : current.decidedAt ? <p className="mt-5 rounded-2xl bg-panel p-4 text-[.95rem]">{versionStatusLabel[current.status]} by {current.decidedByName} on {formatDate(current.decidedAt, true)}.</p> : null}
            </section>
          ) : null}
          {d.status === "DELIVERED" ? (
            <section className="card p-6 md:p-8">
              <h2 className="text-xl font-semibold">Final files</h2>
              <p className="mt-2 text-slate">{d.deliveredAt ? `Delivered ${formatDate(d.deliveredAt)}. ` : ""}{approved ? `Approved version ${approved.version}.` : ""}</p>
              {approved ? <FileList files={approved.files.map((f) => f.file)} previewUrl={approved.previewUrl} base={base} /> : null}
              <div className="mt-5">{d.receivedAt ? <p className="text-sm text-success">You confirmed receipt on {formatDate(d.receivedAt)}.</p> : <OpButton action={A.linkDeliverableReceived.bind(null, token)} tone="btn-orange" label="I have received the files" />}</div>
            </section>
          ) : null}
          <section className="card p-6 md:p-8" aria-labelledby="cm-h">
            <h2 id="cm-h" className="text-xl font-semibold">Comments</h2>
            <Conversation comments={d.comments} viewer="CLIENT" />
            <div className="mt-5"><SimpleForm idPrefix="cm" action={A.linkDeliverableComment.bind(null, token)} submit="Send comment" tone="btn-light" fields={[{ name: "body", label: "Ask a question or leave a comment", type: "textarea", maxLength: 4000, rows: 3 }]} /></div>
          </section>
        </div>
        <aside className="grid content-start gap-6">
          {older.length ? (
            <section className="card p-6" aria-labelledby="old-h">
              <h2 id="old-h" className="text-lg font-semibold">Earlier versions</h2>
              <ol className="mt-3 grid gap-3">
                {older.map((v) => (
                  <li key={v.id} className="rounded-2xl bg-panel p-4">
                    <p className="font-semibold">Version {v.version}</p>
                    <p className="text-sm text-slate">{versionStatusLabel[v.status]}{v.decidedAt ? `, ${formatDate(v.decidedAt)}` : ""}</p>
                    {v.decisionNote ? <p className="mt-2 line-clamp-3 text-sm">{v.decisionNote}</p> : null}
                    {v.files.length ? <ul className="mt-2 grid gap-1 text-sm">{v.files.map((f) => <li key={f.file.id}><a href={`${base}/${f.file.id}`} download className="block truncate text-ember hover:underline">{f.file.filename}</a></li>)}</ul> : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {d.changeRequests.length ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Changes to the scope</h2>
              <ul className="mt-3 grid gap-2">{d.changeRequests.map((c) => <li key={c.id} className="flex items-center justify-between gap-2 rounded-2xl bg-panel p-3 text-sm"><span className="min-w-0 truncate font-medium">{c.title}</span><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></li>)}</ul>
              <p className="hint">We send each change by its own link.</p>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

/* ─── Change to the scope ───────────────────────────────────────────────── */

export async function ChangeView({ token, actor, targetId }: V) {
  const c = await getOwnChange(actor, targetId);
  const s = c.snapshot;
  const company = await db.client.findUniqueOrThrow({ where: { id: actor.clientId }, select: { companyName: true } });
  const total = formatMoney(BigInt(s.totalMinor), s.currency)!;
  const pdf = c.document?.versions[0];
  return (
    <>
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{c.reference} · change to {c.project.name}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{c.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3"><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /><span className="text-lg font-semibold">{total}</span></div>
      </header>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="card min-w-0 p-6 md:p-8">
          <h2 className="text-xl font-semibold">What changes</h2>
          <p className="mt-3 whitespace-pre-wrap">{s.description}</p>
          {s.reason ? <><h3 className="mt-6 font-semibold">Why</h3><p className="mt-2 whitespace-pre-wrap text-slate">{s.reason}</p></> : null}
          <dl className="mt-6 grid gap-2 rounded-2xl bg-panel p-5 text-[.95rem]">
            <div className="flex justify-between gap-4"><dt>Additional work</dt><dd>{formatMoney(BigInt(s.amountMinor), s.currency)}</dd></div>
            {s.tax.map((t) => <div key={t.label} className="flex justify-between gap-4"><dt>{t.label}</dt><dd>{formatMoney(BigInt(t.amountMinor), s.currency)}</dd></div>)}
            <div className="flex justify-between gap-4 border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{total}</dd></div>
            <div className="flex justify-between gap-4 text-slate"><dt>Timeline</dt><dd className="text-right">{s.extraDays ? `${Math.abs(s.extraDays)} days ${s.extraDays > 0 ? "later" : "earlier"}${s.project.newDueDate ? `, new target ${formatDate(s.project.newDueDate)}` : ""}` : "No change"}</dd></div>
          </dl>
          {c.status === "SENT" ? (
            <div className="mt-6 border-t border-line pt-6">
              <h3 className="text-lg font-semibold">Your decision</h3>
              <p className="mt-1 text-sm text-slate">Nothing changes unless you approve. If you decline, the project continues as agreed.</p>
              <div className="mt-4"><ChangeDecision action={A.linkChangeDecide.bind(null, token)} contentHash={c.contentHash!} total={total} companyName={company.companyName} /></div>
            </div>
          ) : c.decidedAt ? <p className="mt-6 text-[.95rem]">{changeStatusLabel[c.status]} by {c.decidedByName} on {formatDate(c.decidedAt, true)}.</p> : c.status === "WITHDRAWN" ? <p className="mt-6 text-slate">We withdrew this change request. Nothing changes.</p> : null}
        </section>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Document</h2>
            <p className="mt-2 text-sm text-slate">Sent on {formatDate(s.sentOn)}.</p>
            {pdf?.pdfStatus === "READY" && pdf.fileId ? <a href={`${files(token)}/${pdf.fileId}`} className="btn btn-light btn-sm mt-4">Download PDF</a> : <p className="hint">The PDF is being prepared.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}

/* ─── Onboarding form ───────────────────────────────────────────────────── */

type Answers = Record<string, string | string[]>;

export async function OnboardingView({ token, actor, targetId, done }: V) {
  const form = await db.onboardingForm.findFirst({ where: { id: targetId, clientId: actor.clientId }, select: { service: true } });
  const def = form ? formFor(form.service) : undefined;
  if (!form || !def) return <p className="card p-6">This form is no longer available. Message us and we will help.</p>;
  const f = await getOwnForm(actor, form.service);
  const answers = (f.answers ?? {}) as Answers;
  const list = f.files.map((x) => x.file);
  const base = files(token);
  const fileList = (removable: boolean) => list.length ? (
    <ul className="grid gap-2">
      {list.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel px-4 py-3">
          <span className="min-w-0"><span className="block truncate font-medium">{x.filename}</span><span className="text-sm text-slate">{formatBytes(Number(x.sizeBytes))}</span></span>
          <span className="flex gap-2"><a href={`${base}/${x.id}`} className="btn btn-sm btn-light">Download</a>{removable ? <OpButton action={A.linkOnboardingRemoveFile.bind(null, token, x.id)} label="Remove" tone="btn-danger" confirmText={`Remove ${x.filename}?`} pendingText="Removing" /> : null}</span>
        </li>
      ))}
    </ul>
  ) : null;
  return (
    <section className="mx-auto max-w-3xl">
      <Done text={done === "removed" ? "File removed." : done === "sent" && f.status !== "PENDING" ? "Thank you. Your answers are with us and we will be in touch." : undefined} />
      <p className="eyebrow">Onboarding</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">{def.title}</h1>
      <p className="mt-2 max-w-[60ch] text-slate">{def.intro}</p>
      {f.requestNote && f.status === "PENDING" ? (
        <div role="note" className="mt-6 rounded-2xl border-l-4 border-orange bg-[#fff6f2] p-5"><p className="font-semibold">We need a little more detail</p><p className="mt-1 whitespace-pre-line text-[.95rem]">{f.requestNote}</p></div>
      ) : null}
      {f.status === "PENDING" ? (
        <div className="card mt-6 p-6 md:p-8">
          <p className="mb-6 rounded-2xl bg-panel p-4 text-sm text-slate">{ACCESS_NOTE}</p>
          <OnboardingFormView action={A.linkOnboardingSave.bind(null, token)} questions={def.questions} answers={answers} version={f.version}
            files={<div className="grid gap-3">{fileList(true)}<FileUploader purpose="onboarding" targetId={f.id} maxMb={Math.round(uploadLimit("onboarding") / 1024 / 1024)} label="Add files" request={A.linkUploadRequest.bind(null, token)} complete={A.linkUploadComplete.bind(null, token)} /></div>} />
        </div>
      ) : (
        <div className="card mt-6 p-6 md:p-8">
          <p className="text-slate">Sent in by {f.submittedByName} on {f.submittedAt ? formatDate(f.submittedAt, true) : ""}. Thank you. If something has changed, message us on WhatsApp.</p>
          <dl className="mt-6 grid gap-5">
            {def.questions.map((q) => {
              if (q.type === "files") return list.length ? <div key={q.key}><dt className="label">{q.label}</dt><dd className="mt-2">{fileList(false)}</dd></div> : null;
              const v = answers[q.key];
              return <div key={q.key}><dt className="label">{q.label}</dt><dd className="whitespace-pre-line break-words text-[.97rem]">{Array.isArray(v) ? v.join(", ") : v ? (q.type === "date" ? formatDate(v) : v) : <span className="text-slate">Not answered</span>}</dd></div>;
            })}
          </dl>
        </div>
      )}
    </section>
  );
}
