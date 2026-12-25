import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { ownCare } from "@/portal/server/care/amc";
import { ownCareRecords } from "@/portal/server/care/maintenance";
import { listOwnRequests } from "@/portal/server/care/requests";
import { activityCategoryLabel, amcStatusLabel, amcStatusTone, healthLabel, healthTone, renewalCategoryLabel, reportKindLabel, requestStatusLabel, requestStatusTone, serviceKindLabel } from "@/portal/server/care/types";
import { invoiceState, invoiceStateLabel, invoiceStateTone } from "@/portal/server/billing/types";
import { today as careToday } from "@/portal/server/care/common";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, Stat, StatusBadge, formatDate } from "@/portal/components/ui";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { acceptTermsAction } from "./actions";

export const metadata: Metadata = { title: "Website care" };
const DAY = 86_400_000;
const DONE: Record<string, string> = { accepted: "Thank you. Your acceptance is recorded. Your maintenance year starts once its invoice is paid." };

export default async function PortalCare({ searchParams }: { searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const { done } = await searchParams;
  const [agreements, rec, requests] = await Promise.all([ownCare(me), ownCareRecords(me), listOwnRequests(me)]);
  const t = careToday();
  const main = agreements.find((a) => a.current) ?? agreements.find((a) => a.status === "OPEN") ?? agreements[0] ?? null;
  const open = requests.filter((r) => !["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status));
  return (
    <>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div><p className="eyebrow">Your website</p><h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Website care</h1><p className="mt-2 max-w-[60ch] text-slate">Your maintenance plan, the updates left this year, what we have done and what renews next.</p></div>
        {main?.current ? <Link href="/portal/care/requests/new" className="btn btn-orange">Request an update</Link> : null}
      </div>
      {done && DONE[done] ? <p role="status" className="alert alert-success mt-6">{DONE[done]}</p> : null}

      {main ? (
        <>
          <div className="mt-8 grid gap-4 sm:grid-cols-3">
            <Stat dark label="Maintenance plan" value={<span className="text-[1.6rem]">{amcStatusLabel[main.display]}</span>} note={main.current ? `Until ${formatDate(new Date(main.current.endsOn.getTime() - DAY))}` : main.reference} />
            <Stat label="Updates left this year" value={main.balance ? main.balance.remaining : "None"} note={main.balance ? `${main.balance.used} used${main.balance.reserved ? `, ${main.balance.reserved} in progress` : ""}, of ${main.balance.granted}` : "Starts with your maintenance year"} />
            <Stat label="Open requests" value={open.length} href={open.length ? "#requests" : undefined} />
          </div>
          {agreements.map((a) => {
            const latest = a.versions[0]!;
            const pending = a.terms.find((x) => x.status === "PENDING");
            const needsAccept = a.status === "OPEN" && latest.needsAcceptance && !latest.acceptedAt;
            return (
              <section key={a.id} className="card mt-6 p-6 md:p-8" aria-labelledby={`a-${a.id}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div><h2 id={`a-${a.id}`} className="text-xl font-semibold">{a.title}</h2><p className="text-sm text-slate">{a.reference} · {latest.planName} · covers {a.coverage.map((c) => c.asset.name).join(", ")}</p></div>
                  <StatusBadge status={amcStatusTone[a.display]!} label={amcStatusLabel[a.display]} />
                </div>
                <p className="mt-4 text-lg font-semibold">{formatMoney(latest.feeMinor - latest.discountMinor, latest.currency)} <span className="text-sm font-normal text-slate">a year, plus GST if any. {latest.allowance} complimentary minor updates a year.</span></p>
                {a.terms.filter((x) => x.invoice && x.invoice.status !== "CANCELLED" && x.invoice.status !== "DRAFT").map((x) => { const st = invoiceState(x.invoice!, t); return <p key={x.id} className="mt-3 flex flex-wrap items-center gap-3 text-[.95rem]">Year {x.number}, from {formatDate(x.startsOn)}: <Link href={`/portal/invoices/${x.invoice!.id}`} className="font-semibold text-ember hover:underline">{x.invoice!.number}</Link><StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} /></p>; })}
                {pending && !pending.invoice ? <p className="mt-3 text-sm text-slate">Your next year starts {formatDate(pending.startsOn)}. We will send its invoice.</p> : null}
                <details className="mt-5 rounded-2xl bg-panel p-5" open={needsAccept}>
                  <summary className="cursor-pointer font-semibold">What is included</summary>
                  <div className="mt-3 grid gap-4 md:grid-cols-2">
                    <div><p className="text-sm font-semibold">Included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{latest.inclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
                    <div><p className="text-sm font-semibold">Not included</p><ul className="mt-2 grid list-disc gap-1 pl-5 text-sm">{latest.exclusions.map((x) => <li key={x}>{x}</li>)}</ul></div>
                  </div>
                  <p className="mt-3 text-sm"><span className="font-semibold">One minor update: </span>{latest.minorDefinition}</p>
                </details>
                {needsAccept ? (
                  <div className="mt-5 rounded-2xl bg-[#fff8f3] p-5">
                    <h3 className="font-semibold">Accept the terms</h3>
                    <p className="mt-1 text-sm text-slate">Your acceptance is recorded with your name and the time.</p>
                    <div className="mt-4"><SimpleForm idPrefix={`ac-${a.id}`} action={acceptTermsAction.bind(null, a.id)} submit="Accept terms" tone="btn-orange" fields={[{ name: "contentHash", label: "", type: "hidden", value: latest.contentHash }, { name: "agree", label: "I have read these maintenance terms and accept them for my company", type: "checkbox" }]} /></div>
                  </div>
                ) : latest.acceptedAt ? <p className="mt-4 text-sm text-slate">Accepted by {latest.acceptedByName} on {formatDate(latest.acceptedAt)}.</p> : null}
                {a.document ? <Link href={`/portal/documents/${a.document.id}`} className="mt-3 inline-block text-sm text-ember hover:underline">Agreement: {a.document.title}</Link> : null}
              </section>
            );
          })}
        </>
      ) : <div className="card mt-8"><EmptyState title="No maintenance plan yet" body="When we look after your website under an annual maintenance plan, its details, your update allowance and renewals appear here." /></div>}

      {rec.assets.length ? (
        <section className="card mt-6 p-6 md:p-8" aria-labelledby="ws-h">
          <h2 id="ws-h" className="text-xl font-semibold">Your websites</h2>
          <ul className="mt-4 grid gap-2">{rec.assets.map((x) => { const counts = rec.checks.filter((c) => c.assetId === x.id); const total = counts.reduce((s, c) => s + c._count, 0); const ok = counts.find((c) => c.result === "AVAILABLE")?._count ?? 0; return <li key={x.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4"><span className="min-w-0"><span className="block font-semibold">{x.name}</span>{x.url ? <a href={x.url} target="_blank" rel="noopener noreferrer" className="block break-all text-sm text-ember hover:underline">{x.url}</a> : null}{x.monitor && x.lastCheckedAt ? <span className="block text-sm text-slate">Last checked {formatDate(x.lastCheckedAt, true)}{total ? ` · answered ${ok} of ${total} checks in 30 days` : ""}{x.tlsValidTo ? ` · SSL valid until ${formatDate(x.tlsValidTo)}` : ""}</span> : null}</span>{x.monitor ? <StatusBadge status={healthTone[x.health]!} label={healthLabel[x.health]} /> : <span className="text-sm text-slate">Not monitored</span>}</li>; })}</ul>
        </section>
      ) : null}

      <section id="requests" className="card mt-6 p-6 md:p-8" aria-labelledby="rq-h">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="rq-h" className="text-xl font-semibold">Update requests</h2>{main?.current || requests.length ? <Link href="/portal/care/requests/new" className="btn btn-dark btn-sm">New request</Link> : null}</div>
        {requests.length ? <ul className="mt-4 grid gap-2">{requests.map((r) => <li key={r.id}><Link href={`/portal/care/requests/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span className="min-w-0"><span className="block font-semibold">{r.title}</span><span className="text-sm text-slate">{r.reference} · {formatDate(r.createdAt)}{r.complimentary ? " · complimentary" : ""}</span></span><StatusBadge status={requestStatusTone[r.status]!} label={requestStatusLabel[r.status]} /></Link></li>)}</ul> : <p className="mt-3 text-slate">No requests yet. Ask for a website change any time.</p>}
      </section>

      {rec.renewals.length || rec.services.length ? (
        <section className="card mt-6 p-6 md:p-8" aria-labelledby="rn-h">
          <h2 id="rn-h" className="text-xl font-semibold">Domains, hosting and renewals</h2>
          {rec.renewals.length ? <ul className="mt-4 grid gap-2">{rec.renewals.map((r) => <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4"><span><span className="block font-semibold">{r.service?.name ?? r.agreement?.title}</span><span className="text-sm text-slate">{renewalCategoryLabel[r.category]} · {r.category === "AMC" ? "next year starts" : "renews"} {formatDate(r.dueOn)} · {r.responsibility === "CLIENT" ? "you renew it" : "we renew it"}{r.amountMinor ? ` · ${formatMoney(r.amountMinor, r.currency)}` : ""}</span></span>{r.invoice && r.invoice.status !== "DRAFT" && r.invoice.status !== "CANCELLED" ? <Link href={`/portal/invoices/${r.invoice.id}`} className="btn btn-light btn-sm">{r.invoice.status === "PAID" ? "Paid invoice" : "View and pay"}</Link> : null}</li>)}</ul> : null}
          {rec.services.length ? (
            <div className="mt-5 overflow-x-auto">
              <table className="w-full min-w-[36rem] text-left text-[.95rem]"><thead className="text-xs uppercase tracking-wider text-slate"><tr className="border-b border-line">{["Service", "Type", "Valid until", "Renewed by"].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-bold">{h}</th>)}</tr></thead>
                <tbody>{rec.services.map((s) => <tr key={s.id} className="border-b border-line last:border-0"><td className="py-3 pr-4 font-medium">{s.name}{s.provider ? <span className="block text-xs text-slate">{s.provider}</span> : null}</td><td className="py-3 pr-4">{serviceKindLabel[s.kind]}</td><td className="py-3 pr-4">{s.expiresOn ? formatDate(s.expiresOn) : "To be confirmed"}{s.lastVerifiedOn ? <span className="block text-xs text-slate">Verified {formatDate(s.lastVerifiedOn)}</span> : null}</td><td className="py-3 pr-4">{s.responsibility === "CLIENT" ? "You" : "Works Beyond"}</td></tr>)}</tbody>
              </table>
            </div>
          ) : null}
        </section>
      ) : null}

      <section className="card mt-6 p-6 md:p-8" aria-labelledby="mh-h">
        <h2 id="mh-h" className="text-xl font-semibold">Maintenance history</h2>
        {rec.activities.length ? <ul className="mt-4 grid gap-2">{rec.activities.map((x) => <li key={x.id} className="rounded-2xl bg-panel p-4"><span className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{x.title}</span><span className="text-sm text-slate">{formatDate(x.performedOn)}</span></span><span className="block text-sm text-slate">{activityCategoryLabel[x.category]}{x.asset ? ` · ${x.asset.name}` : ""}</span>{x.outcome ? <span className="mt-1 block text-sm">{x.outcome}</span> : null}{x.evidenceFileId ? <a href={`/api/files/${x.evidenceFileId}`} download className="mt-1 inline-block text-sm text-ember hover:underline">Evidence</a> : null}</li>)}</ul> : <p className="mt-3 text-slate">No maintenance recorded yet. Work we do on your website is listed here as it happens.</p>}
      </section>

      {rec.reports.length ? (
        <section className="card mt-6 p-6 md:p-8" aria-labelledby="cr-h">
          <h2 id="cr-h" className="text-xl font-semibold">Care reports</h2>
          <ul className="mt-4 grid gap-2">{rec.reports.map((r) => <li key={r.id}>{r.documentId ? <Link href={`/portal/documents/${r.documentId}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span className="font-semibold">{reportKindLabel[r.kind]} report</span><span className="text-sm text-slate">{formatDate(r.periodStart)} to {formatDate(r.periodEnd)}</span></Link> : null}</li>)}</ul>
        </section>
      ) : null}
    </>
  );
}
