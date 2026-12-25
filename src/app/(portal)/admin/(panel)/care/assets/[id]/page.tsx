import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { db } from "@/portal/server/db";
import { getAsset } from "@/portal/server/care/assets";
import { activityCategoryLabel, activityStatusLabel, assetKindLabel, checkResultLabel, healthLabel, healthTone, serviceKindLabel } from "@/portal/server/care/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { archiveAssetAction, checkNowAction, updateAssetAction } from "../../actions";
import { ActivityForm, assetFields } from "../../CareForms";

export const metadata: Metadata = { title: "Website" };
const DONE: Record<string, string> = { created: "Saved.", saved: "Changes saved.", archived: "Archived. It is no longer monitored.", restored: "Restored.", checked: "Checked now. The result is below.", activity: "Work recorded." };

export default async function AssetPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let a;
  try { a = await getAsset(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const projects = await db.project.findMany({ where: { clientId: a.clientId }, select: { id: true, name: true } });
  const back = `/admin/care/assets/${a.id}`;
  const last = a.checks[0];
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href={`/admin/clients/${a.client.id}`} className="hover:text-ink">{a.client.companyName}</Link> <span aria-hidden>/</span> {a.name}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{assetKindLabel[a.kind]}{a.archivedAt ? " · archived" : ""}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{a.name}</h1>
            {a.url ? <a href={a.url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block break-all text-mist hover:text-orange">{a.url}</a> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            {a.monitor ? <StatusBadge status={healthTone[a.health]!} label={healthLabel[a.health]} /> : <span className="text-sm text-mist">Not monitored</span>}
            {a.lastCheckedAt ? <p className="text-sm text-mist">Last checked {formatDate(a.lastCheckedAt, true)}</p> : null}
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          {a.monitor ? (
            <section className="card p-6 md:p-8" aria-labelledby="hc-h">
              <div className="flex flex-wrap items-center justify-between gap-3"><h2 id="hc-h" className="text-xl font-semibold">Availability checks</h2><OpButton action={checkNowAction.bind(null, a.id)} label="Check now" tone="btn-dark" pendingText="Checking" /></div>
              <p className="mt-1 text-sm text-slate">Checks only whether the website answers. An alert needs two failed rounds in a row. &quot;Check failed&quot; means the check itself could not be done, not that the website is down.</p>
              {last?.tlsValidTo ? <p className="mt-3 text-sm">SSL certificate valid until {formatDate(last.tlsValidTo)}</p> : null}
              {a.checks.length ? (
                <ul className="mt-4 grid gap-2 text-[.95rem]">{a.checks.map((c) => <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-panel p-3"><span>{formatDate(c.checkedAt, true)}{c.httpStatus ? ` · HTTP ${c.httpStatus}` : ""}{c.responseMs !== null ? ` · ${c.responseMs} ms` : ""}{c.detail ? <span className="block text-sm text-slate">{c.detail}</span> : null}</span><StatusBadge status={c.result === "AVAILABLE" ? "ACTIVE" : c.result === "UNAVAILABLE" ? "CANCELLED" : "ON_HOLD"} label={checkResultLabel[c.result]} /></li>)}</ul>
              ) : <p className="mt-4 text-slate">No checks yet. The first runs within a few hours, or check now.</p>}
            </section>
          ) : null}

          <section className="card p-6 md:p-8" aria-labelledby="ac-h">
            <h2 id="ac-h" className="text-xl font-semibold">Maintenance history</h2>
            {a.activities.length ? (
              <ul className="mt-4 grid gap-2">{a.activities.map((x) => <li key={x.id} className={`rounded-2xl bg-panel p-4 ${x.withdrawnAt ? "opacity-60" : ""}`}><span className="flex flex-wrap justify-between gap-2"><span className="font-semibold">{x.title}</span><span className="text-sm text-slate">{formatDate(x.performedOn)}</span></span><span className="block text-sm text-slate">{activityCategoryLabel[x.category]} · {activityStatusLabel[x.status]}{x.clientVisible ? "" : " · internal"}{x.withdrawnAt ? ` · withdrawn: ${x.withdrawReason}` : ""}</span>{x.outcome ? <span className="mt-1 block text-sm">{x.outcome}</span> : null}</li>)}</ul>
            ) : <p className="mt-3 text-slate">Nothing recorded yet.</p>}
            {!a.archivedAt ? <div className="mt-5"><Reveal label="Record work" tone="btn-dark"><ActivityForm clientId={a.clientId} assets={[]} assetId={a.id} back={back} /></Reveal></div> : null}
          </section>

          {!a.archivedAt ? (
            <section className="card p-6 md:p-8" aria-labelledby="ed-h">
              <h2 id="ed-h" className="text-xl font-semibold">Details</h2>
              <div className="mt-4"><Reveal label="Edit details"><SimpleForm idPrefix="as" action={updateAssetAction.bind(null, a.id)} submit="Save" columns={2} fields={assetFields(projects, a)} /></Reveal></div>
            </section>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Summary</h2>
            <dl className="mt-4 grid gap-3 text-[.95rem]">
              {a.project ? <div><dt className="text-sm text-slate">Project</dt><dd><Link href={`/admin/projects/${a.project.id}`} className="text-ember hover:underline">{a.project.name}</Link></dd></div> : null}
              {a.launchedOn ? <div><dt className="text-sm text-slate">Launched</dt><dd>{formatDate(a.launchedOn)}</dd></div> : null}
              {a.techStack ? <div><dt className="text-sm text-slate">Technology</dt><dd>{a.techStack}</dd></div> : null}
              {a.deploymentPlatform ? <div><dt className="text-sm text-slate">Hosted on</dt><dd>{a.deploymentPlatform}{a.deploymentStatus ? ` · ${a.deploymentStatus}` : ""}</dd></div> : null}
              <div><dt className="text-sm text-slate">Last maintenance</dt><dd>{a.lastMaintenanceOn ? formatDate(a.lastMaintenanceOn) : "None recorded"}</dd></div>
              <div><dt className="text-sm text-slate">Last backup</dt><dd>{a.lastBackupOn ? formatDate(a.lastBackupOn) : "None recorded"}</dd></div>
              <div><dt className="text-sm text-slate">Last update</dt><dd>{a.lastUpdateOn ? formatDate(a.lastUpdateOn) : "None recorded"}</dd></div>
              {a.coverage.length ? <div><dt className="text-sm text-slate">AMC</dt><dd>{a.coverage.map((c) => <Link key={c.agreement.id} href={`/admin/care/amc/${c.agreement.id}`} className="block text-ember hover:underline">{c.agreement.reference}</Link>)}</dd></div> : <div><dt className="text-sm text-slate">AMC</dt><dd>Not covered</dd></div>}
            </dl>
            {a.internalNotes ? <p className="mt-4 whitespace-pre-wrap rounded-2xl bg-[#fff8f3] p-4 text-sm">{a.internalNotes}</p> : null}
          </section>
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Services</h2>
            {a.services.length ? <ul className="mt-3 grid gap-2">{a.services.map((s) => <li key={s.id}><Link href={`/admin/care/services/${s.id}`} className="block rounded-2xl bg-panel p-3 hover:bg-[#ececf0]"><span className="block font-medium">{s.name}</span><span className="text-sm text-slate">{serviceKindLabel[s.kind]}{s.expiresOn ? ` · expires ${formatDate(s.expiresOn)}` : " · expiry not recorded"}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-slate">None linked. Add domains and hosting on the client page.</p>}
          </section>
          <OpButton action={archiveAssetAction.bind(null, a.id, !a.archivedAt)} label={a.archivedAt ? "Restore" : "Archive"} confirmText={a.archivedAt ? undefined : "Archive this asset? Monitoring stops; its history stays."} />
        </aside>
      </div>
    </>
  );
}
