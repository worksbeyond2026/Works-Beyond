import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { db } from "@/portal/server/db";
import { getService } from "@/portal/server/care/assets";
import { autoRenewLabel, renewalStatusLabel, renewalStatusTone, responsibilityLabel, serviceKindLabel, serviceStatusLabel } from "@/portal/server/care/types";
import { formatMoney } from "@/portal/server/money";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { rdapAction, updateServiceAction } from "../../actions";
import { serviceFields } from "../../CareForms";

export const metadata: Metadata = { title: "Service" };
const DONE: Record<string, string> = { created: "Saved. Its renewal is on the renewals calendar if the expiry date is known.", saved: "Changes saved. The renewal follows the new expiry date." };

export default async function ServicePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let s;
  try { s = await getService(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const assets = await db.digitalAsset.findMany({ where: { clientId: s.clientId, archivedAt: null }, select: { id: true, name: true } });
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href={`/admin/clients/${s.client.id}`} className="hover:text-ink">{s.client.companyName}</Link> <span aria-hidden>/</span> {s.name}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0"><p className="eyebrow">{serviceKindLabel[s.kind]} · {responsibilityLabel[s.responsibility]}</p><h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{s.name}</h1>{s.provider ? <p className="mt-3 text-mist">{s.provider}{s.plan ? ` · ${s.plan}` : ""}</p> : null}</div>
          <div className="grid gap-2 md:justify-items-end"><StatusBadge status={s.status === "ACTIVE" ? "ACTIVE" : "CANCELLED"} label={serviceStatusLabel[s.status]} /><p className="text-lg font-semibold">{s.expiresOn ? `Expires ${formatDate(s.expiresOn)}` : "Expiry not recorded"}</p></div>
        </div>
      </header>
      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-6 md:p-8" aria-labelledby="rn-h">
            <h2 id="rn-h" className="text-xl font-semibold">Renewals</h2>
            {s.renewals.length ? <ul className="mt-4 grid gap-2">{s.renewals.map((r) => <li key={r.id}><Link href={`/admin/renewals/${r.id}`} className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span><span className="block font-medium">Due {formatDate(r.dueOn)}</span><span className="text-sm text-slate">{r.amountMinor ? formatMoney(r.amountMinor, r.currency) : "Amount not set"}{r.invoice?.number ? ` · ${r.invoice.number}` : ""}{r.newExpiresOn ? ` · renewed to ${formatDate(r.newExpiresOn)}` : ""}</span></span><StatusBadge status={renewalStatusTone[r.status]!} label={renewalStatusLabel[r.status]} /></Link></li>)}</ul> : <p className="mt-3 text-slate">Add the expiry date and the renewal appears here and on the renewals calendar.</p>}
          </section>
          <section className="card p-6 md:p-8" aria-labelledby="ed-h">
            <h2 id="ed-h" className="text-xl font-semibold">Details</h2>
            <div className="mt-4"><Reveal label="Edit details"><SimpleForm idPrefix="sv" action={updateServiceAction.bind(null, s.id)} submit="Save" columns={2} fields={serviceFields(assets, s)} /></Reveal></div>
          </section>
        </div>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Summary</h2>
            <dl className="mt-4 grid gap-3 text-[.95rem]">
              {s.asset ? <div><dt className="text-sm text-slate">For</dt><dd><Link href={`/admin/care/assets/${s.asset.id}`} className="text-ember hover:underline">{s.asset.name}</Link></dd></div> : null}
              <div><dt className="text-sm text-slate">Auto renew</dt><dd>{autoRenewLabel[s.autoRenew]}</dd></div>
              <div><dt className="text-sm text-slate">Works Beyond authorised to renew</dt><dd>{s.wbMayRenew ? "Yes" : "No"}</dd></div>
              {s.estimatedMinor ? <div><dt className="text-sm text-slate">Estimated renewal</dt><dd>{formatMoney(s.estimatedMinor)}</dd></div> : null}
              {s.registeredOwner ? <div><dt className="text-sm text-slate">Registered owner</dt><dd>{s.registeredOwner}</dd></div> : null}
              {s.nameservers.length ? <div><dt className="text-sm text-slate">Nameservers</dt><dd className="break-all">{s.nameservers.join(", ")}</dd></div> : null}
              <div><dt className="text-sm text-slate">Last verified</dt><dd>{s.lastVerifiedOn ? `${formatDate(s.lastVerifiedOn)}${s.verificationSource ? `, ${s.verificationSource}` : ""}` : "Not verified"}</dd></div>
              {s.manageUrl ? <div><dt className="text-sm text-slate">Dashboard</dt><dd><a href={s.manageUrl} target="_blank" rel="noopener noreferrer" className="break-all text-ember hover:underline">{s.manageUrl}</a></dd></div> : null}
            </dl>
            {s.internalNotes ? <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-[#fff8f3] p-4 text-sm">{s.internalNotes}</p> : null}
          </section>
          {s.kind === "DOMAIN" ? <section className="card p-6"><h2 className="text-lg font-semibold">Registration data</h2><p className="mt-2 text-sm text-slate">Look up the expiry in public registration data (RDAP). It is a suggestion to check, never saved by itself.</p><div className="mt-4"><OpButton action={rdapAction.bind(null, s.id)} label="Look up expiry" pendingText="Looking up" /></div></section> : null}
        </aside>
      </div>
    </>
  );
}
