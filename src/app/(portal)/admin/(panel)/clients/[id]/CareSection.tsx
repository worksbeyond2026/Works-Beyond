import Link from "next/link";
import { randomUUID } from "node:crypto";
import { db } from "@/portal/server/db";
import type { Actor } from "@/portal/server/auth/policy";
import { clientCare } from "@/portal/server/care/assets";
import { listAgreements } from "@/portal/server/care/amc";
import { composeMessage, communicationsFor } from "@/portal/server/care/renewals";
import { listReports } from "@/portal/server/care/maintenance";
import { amcStatusLabel, amcStatusTone, assetKindLabel, healthLabel, healthTone, renewalStatusLabel, renewalStatusTone, reportKindLabel, serviceKindLabel } from "@/portal/server/care/types";
import { formatMoney } from "@/portal/server/money";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { MessagePanel } from "@/portal/components/care/MessagePanel";
import { CommHistory } from "@/portal/components/care/CommHistory";
import { createAssetAction, createReportAction, createServiceAction } from "../../care/actions";
import { ActivityForm, assetFields, serviceFields } from "../../care/CareForms";

const DAY = 86_400_000;

/** Websites, renewable services, AMC, maintenance, reports and messages for one client. */
const DONE: Record<string, string> = { activity: "Work recorded in the maintenance history.", emailed: "Email queued. Its delivery status shows under Messages." };

export async function CareSection({ admin, clientId, done }: { admin: Actor; clientId: string; done?: string }) {
  const [{ assets, services, projects }, agreements, reports, comms, draft, client] = await Promise.all([
    clientCare(admin, clientId),
    listAgreements(admin, {}).then((r) => r.filter((a) => a.clientId === clientId)),
    listReports(admin, clientId),
    communicationsFor(admin, { clientId }),
    composeMessage(db, { clientId, template: "software" }),
    db.client.findUniqueOrThrow({ where: { id: clientId }, select: { preferredChannel: true } }),
  ]);
  const live = assets.filter((a) => !a.archivedAt);
  const back = `/admin/clients/${clientId}?tab=care`;
  return (
    <>
      {done && DONE[done] ? <p role="status" className="alert alert-success">{DONE[done]}</p> : null}
      <section className="card p-6 md:p-8" aria-labelledby="amc-h">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="amc-h" className="text-xl font-semibold">Annual maintenance (AMC)</h2><Link href={`/admin/care/amc/new?clientId=${clientId}`} className="btn btn-dark btn-sm">New AMC</Link></div>
        {agreements.length ? (
          <ul className="mt-5 grid gap-2">{agreements.map((a) => { const v = a.current?.termVersion ?? a.versions[0]!; return <li key={a.id}><Link href={`/admin/care/amc/${a.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span><span className="block font-semibold">{a.reference} · {v.planName}</span><span className="text-sm text-slate">{formatMoney(v.feeMinor - v.discountMinor, v.currency)} a year · {v.allowance} updates{a.current ? ` · until ${formatDate(new Date(a.current.endsOn.getTime() - DAY))}` : ""}</span></span><StatusBadge status={amcStatusTone[a.display]!} label={amcStatusLabel[a.display]} /></Link></li>; })}</ul>
        ) : <p className="mt-3 text-slate">No AMC yet. Add the website below first, then create the AMC.</p>}
      </section>

      <section className="card p-6 md:p-8" aria-labelledby="as-h">
        <h2 id="as-h" className="text-xl font-semibold">Websites and assets</h2>
        {assets.length ? (
          <ul className="mt-5 grid gap-2">{assets.map((a) => <li key={a.id}><Link href={`/admin/care/assets/${a.id}`} className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0] ${a.archivedAt ? "opacity-60" : ""}`}><span className="min-w-0"><span className="block font-semibold">{a.name}</span><span className="block truncate text-sm text-slate">{assetKindLabel[a.kind]}{a.url ? ` · ${a.url}` : ""}{a.archivedAt ? " · archived" : ""}</span></span>{a.monitor ? <StatusBadge status={healthTone[a.health]!} label={healthLabel[a.health]} /> : null}</Link></li>)}</ul>
        ) : <p className="mt-3 text-slate">No websites recorded yet.</p>}
        <div className="mt-5"><Reveal label="Add website or asset" tone="btn-dark"><SimpleForm idPrefix="na" action={createAssetAction.bind(null, clientId)} submit="Add" columns={2} fields={assetFields(projects)} /></Reveal></div>
      </section>

      <section className="card p-6 md:p-8" aria-labelledby="sv-h">
        <h2 id="sv-h" className="text-xl font-semibold">Domains, hosting and services</h2>
        {services.length ? (
          <ul className="mt-5 grid gap-2">{services.map((s) => { const r = s.renewals[0]; return <li key={s.id}><Link href={`/admin/care/services/${s.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span className="min-w-0"><span className="block font-semibold">{s.name}</span><span className="text-sm text-slate">{serviceKindLabel[s.kind]}{s.asset ? ` · ${s.asset.name}` : ""}{s.provider ? ` · ${s.provider}` : ""} · {s.expiresOn ? `expires ${formatDate(s.expiresOn)}` : "expiry not recorded"}</span></span>{r ? <StatusBadge status={renewalStatusTone[r.status]!} label={renewalStatusLabel[r.status]} /> : null}</Link></li>; })}</ul>
        ) : <p className="mt-3 text-slate">No domains or hosting recorded yet.</p>}
        <div className="mt-5"><Reveal label="Add domain, hosting or service" tone="btn-dark"><SimpleForm idPrefix="ns" action={createServiceAction.bind(null, clientId)} submit="Add" columns={2} fields={serviceFields(live)} /></Reveal></div>
      </section>

      <section className="card p-6 md:p-8" aria-labelledby="mt-h">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="mt-h" className="text-xl font-semibold">Maintenance</h2><Link href={`/admin/care/maintenance?clientId=${clientId}`} className="text-sm font-semibold text-ember hover:underline">Full log</Link></div>
        <div className="mt-4"><Reveal label="Record work" tone="btn-dark"><ActivityForm clientId={clientId} assets={live} back={back} /></Reveal></div>
      </section>

      <section className="card p-6 md:p-8" aria-labelledby="rp-h">
        <h2 id="rp-h" className="text-xl font-semibold">Care reports</h2>
        {reports.length ? <ul className="mt-4 grid gap-2">{reports.map((r) => <li key={r.id}><Link href={`/admin/care/reports/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span>{r.reference} · {reportKindLabel[r.kind]} · {formatDate(r.periodStart)} to {formatDate(r.periodEnd)}</span><StatusBadge status={r.status === "PUBLISHED" ? "SENT" : "DRAFT"} label={r.status === "PUBLISHED" ? "Published" : "Draft"} /></Link></li>)}</ul> : <p className="mt-3 text-slate">No reports yet.</p>}
        <div className="mt-4"><Reveal label="Draft a report"><SimpleForm idPrefix="cr" action={createReportAction.bind(null, clientId)} submit="Draft report" columns={2} fields={[{ name: "kind", label: "Kind", type: "select", value: "MONTHLY", options: [["MONTHLY", "Monthly"], ["QUARTERLY", "Quarterly"], ["ANNUAL", "Annual"], ["RENEWAL", "AMC renewal summary"]] }, { name: "periodEnd", label: "Period ends", type: "date", hint: "Empty means yesterday." }]} /></Reveal></div>
      </section>

      <section className="card p-6 md:p-8" aria-labelledby="ms-h">
        <h2 id="ms-h" className="text-xl font-semibold">Message the client</h2>
        <div className="mt-4"><Reveal label="Write a message"><MessagePanel target={{ clientId }} draft={draft} back={back} nonce={randomUUID()} preferred={client.preferredChannel} /></Reveal></div>
        <h3 className="mt-6 font-semibold">Messages</h3>
        <div className="mt-3"><CommHistory items={comms} back={back} /></div>
      </section>
    </>
  );
}
