import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { amcFormOptions, getAgreement } from "@/portal/server/care/amc";
import { today as careToday } from "@/portal/server/care/common";
import { amcStatusLabel, amcStatusTone, renewalStatusLabel, renewalStatusTone } from "@/portal/server/care/types";
import { invoiceState, invoiceStateLabel, invoiceStateTone } from "@/portal/server/billing/types";
import { formatMoney } from "@/portal/server/money";
import { Stat, StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { adjustAllowanceAction, cancelAgreementAction, invoiceTermAction, newVersionAction, offerAgreementAction } from "../../actions";
import { AssetPicker, amcFields } from "../../AmcFields";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "AMC" };
const DAY = 86_400_000;
const DONE: Record<string, string> = {
  created: "Draft saved. Check the terms, then send it to the client.",
  offered: "Sent. The client has been emailed a secure link to the plan. Draft the first year's invoice when ready.",
  version: "New terms saved. They apply to the next year that is not invoiced yet; paid years keep their terms.",
  adjusted: "Allowance corrected and recorded with your reason.",
  cancelled: "Cancelled. A paid year runs to its end; nothing else is billed.",
};
const KIND: Record<string, string> = { GRANT: "Granted for the year", RESERVE: "Reserved for a request", RELEASE: "Returned", CONSUME: "Used", ADJUST: "Correction" };
const TERM: Record<string, string> = { PENDING: "Not started", ACTIVE: "Confirmed", ENDED: "Ended", CANCELLED: "Cancelled" };

export default async function AmcPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let a;
  try { a = await getAgreement(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const today = careToday();
  const current = a.terms.find((t) => t.status === "ACTIVE" && t.startsOn <= today && t.endsOn > today) ?? null;
  const latest = a.versions[0]!;
  const b = current ? a.balances[current.id] : null;
  const o = a.status === "CANCELLED" ? null : await amcFormOptions(admin, a.clientId);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/care/amc" className="hover:text-ink">AMC</Link> <span aria-hidden>/</span> {a.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{a.reference} · {latest.planName}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{a.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${a.client.id}`} className="font-semibold text-white hover:text-orange">{a.client.companyName}</Link> · covers {a.coverage.map((c) => c.asset.name).join(", ") || "nothing yet"}</p>
            {a.status === "OPEN" ? <SendByLink clientId={a.client.id} purpose="AMC" id={a.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={amcStatusTone[a.display]!} label={amcStatusLabel[a.display]} />
            <p className="text-lg font-semibold">{formatMoney((current?.termVersion ?? latest).feeMinor - (current?.termVersion ?? latest).discountMinor, latest.currency)} <span className="text-sm font-normal text-mist">a year, before tax</span></p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Stat label="Current year" value={current ? `Year ${current.number}` : "None"} note={current ? `${formatDate(current.startsOn)} to ${formatDate(new Date(current.endsOn.getTime() - DAY))}` : a.status === "DRAFT" ? "Send the AMC, then invoice the first year." : "Starts once its invoice is paid."} />
        <Stat label="Updates left" value={b ? b.remaining : "None"} note={b ? `${b.used} used, ${b.reserved} in progress, of ${b.granted}` : undefined} />
        <Stat label="Maintenance recorded" value={a.activities} note="Across all years" href={`/admin/care/maintenance?clientId=${a.clientId}`} />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-6 md:p-8" aria-labelledby="yr-h">
            <h2 id="yr-h" className="text-xl font-semibold">Maintenance years</h2>
            <ul className="mt-5 grid gap-2">
              {a.terms.map((t) => {
                const st = t.invoice ? invoiceState(t.invoice, today) : null;
                return (
                  <li key={t.id} className="grid gap-3 rounded-2xl bg-panel p-4 sm:grid-cols-[1fr_auto] sm:items-center">
                    <span>
                      <span className="block font-semibold">Year {t.number}: {formatDate(t.startsOn)} to {formatDate(new Date(t.endsOn.getTime() - DAY))}</span>
                      <span className="block text-sm text-slate">{TERM[t.status]} · terms v{t.termVersion.number} · {formatMoney(t.termVersion.feeMinor - t.termVersion.discountMinor, t.termVersion.currency)} · {t.termVersion.allowance} updates{t.activatedAt ? ` · confirmed ${formatDate(t.activatedAt)}` : ""}</span>
                      {t.invoice ? <Link href={`/admin/invoices/${t.invoice.id}`} className="text-sm text-ember hover:underline">{t.invoice.number ? `Invoice ${t.invoice.number}` : "Draft invoice, check and issue"}</Link> : null}
                    </span>
                    <span className="flex flex-wrap items-center gap-2 sm:justify-end">
                      {st ? <StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} /> : null}
                      {t.status === "PENDING" && a.status === "OPEN" && (!t.invoice || t.invoice.status === "CANCELLED") ? <OpButton action={invoiceTermAction.bind(null, t.id)} tone="btn-orange" label="Draft invoice" /> : null}
                      {t.status === "PENDING" && t.termVersion.needsAcceptance && !t.termVersion.acceptedAt ? <span className="text-sm text-slate">Waiting for the client to accept</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          </section>

          {current ? (
            <section className="card p-6 md:p-8" aria-labelledby="al-h">
              <h2 id="al-h" className="text-xl font-semibold">Allowance this year</h2>
              <ul className="mt-4 grid gap-2 text-[.95rem]">
                {current.allowance.map((e) => <li key={e.id} className="flex items-start justify-between gap-3 rounded-2xl bg-panel p-4"><span><span className="block font-medium">{KIND[e.kind]}{e.request ? `: ${e.request.reference}, ${e.request.title}` : ""}</span>{e.reason ? <span className="text-sm text-slate">{e.reason}</span> : null}<span className="block text-xs text-slate">{formatDate(e.createdAt, true)}</span></span><span className="shrink-0 font-semibold tabular-nums">{e.kind === "GRANT" || e.kind === "ADJUST" ? (e.units > 0 ? `+${e.units}` : e.units) : e.kind === "RELEASE" ? "returned" : e.kind === "RESERVE" ? "held" : "used"}</span></li>)}
              </ul>
              <div className="mt-4"><Reveal label="Correct the allowance"><SimpleForm idPrefix="adj" action={adjustAllowanceAction.bind(null, a.id, current.id)} submit="Save correction" columns={2} fields={[{ name: "units", label: "Change (like 1 or -1)", required: true }, { name: "reason", label: "Reason, for the record", required: true, maxLength: 300 }]} /></Reveal></div>
            </section>
          ) : null}

          <section className="card p-6 md:p-8" aria-labelledby="tv-h">
            <h2 id="tv-h" className="text-xl font-semibold">Terms</h2>
            <p className="mt-1 text-sm text-slate">Each version is frozen once saved. Changing the price makes a new version for future years only.</p>
            {a.versions.map((v, i) => (
              <details key={v.id} open={i === 0} className="mt-4 rounded-2xl bg-panel p-5">
                <summary className="cursor-pointer font-semibold">Version {v.number} · {formatMoney(v.feeMinor - v.discountMinor, v.currency)} · {v.allowance} updates{v.acceptedAt ? ` · accepted by ${v.acceptedByName} on ${formatDate(v.acceptedAt)}` : v.needsAcceptance ? " · not accepted yet" : ""}</summary>
                {v.discountMinor > 0n ? <p className="mt-3 text-sm">Fee {formatMoney(v.feeMinor, v.currency)} less {formatMoney(v.discountMinor, v.currency)}: {v.discountReason}</p> : null}
                <div className="mt-3 grid gap-4 md:grid-cols-2">
                  <div><p className="text-sm font-semibold">Included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{v.inclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
                  <div><p className="text-sm font-semibold">Not included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{v.exclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
                </div>
                <p className="mt-3 text-sm"><span className="font-semibold">Minor update: </span>{v.minorDefinition}</p>
              </details>
            ))}
          </section>

          {a.renewals.length ? (
            <section className="card p-6 md:p-8" aria-labelledby="rn-h">
              <h2 id="rn-h" className="text-xl font-semibold">Renewals</h2>
              <ul className="mt-4 grid gap-2">{a.renewals.map((r) => <li key={r.id}><Link href={`/admin/renewals/${r.id}`} className="flex items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span>{formatDate(r.dueOn)}</span><StatusBadge status={renewalStatusTone[r.status]!} label={renewalStatusLabel[r.status]} /></Link></li>)}</ul>
            </section>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Actions</h2>
            <div className="mt-4 grid gap-3">
              {a.status === "DRAFT" ? <OpButton action={offerAgreementAction.bind(null, a.id)} tone="btn-orange" label="Send to client" confirmText="Send this AMC to the client? They get an email with a secure link to it." /> : null}
              {o ? <Reveal label="New terms for next year"><SimpleForm idPrefix="nv" action={newVersionAction.bind(null, a.id)} submit="Save new terms" fields={amcFields(o, { ...latest, planId: a.planId, documentId: a.documentId, version: a.version }, false)} extra={<AssetPicker assets={o.assets} chosen={a.coverage.map((c) => c.asset.id)} />} /></Reveal> : null}
              {a.status !== "CANCELLED" ? <Reveal label="Cancel AMC"><SimpleForm idPrefix="cx" action={cancelAgreementAction.bind(null, a.id)} submit="Cancel AMC" tone="btn-danger" confirmText="Cancel this AMC? Pending years and their draft invoices stop." fields={[{ name: "reason", label: "Reason, for the record", type: "textarea", rows: 2, required: true, maxLength: 500 }]} /></Reveal> : <p className="text-sm text-slate">Cancelled {a.cancelledAt ? formatDate(a.cancelledAt) : ""}{a.cancelReason ? `: ${a.cancelReason}` : ""}</p>}
            </div>
          </section>
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Details</h2>
            <dl className="mt-4 grid gap-3 text-[.95rem]">
              <div><dt className="text-sm text-slate">Covers</dt><dd>{a.coverage.map((c) => <Link key={c.asset.id} href={`/admin/care/assets/${c.asset.id}`} className="block text-ember hover:underline">{c.asset.name}</Link>)}</dd></div>
              {a.document ? <div><dt className="text-sm text-slate">Agreement</dt><dd><Link href={`/admin/documents/${a.document.id}`} className="text-ember hover:underline">{a.document.reference} · {a.document.title}</Link></dd></div> : null}
              <div><dt className="text-sm text-slate">Created</dt><dd>{formatDate(a.createdAt)}</dd></div>
            </dl>
            {a.internalNotes ? <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-[#fff8f3] p-4 text-sm">{a.internalNotes}</p> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
