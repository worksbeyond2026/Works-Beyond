import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { listActivities } from "@/portal/server/care/maintenance";
import { activityCategoryLabel, activityStatusLabel } from "@/portal/server/care/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";
import { Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { withdrawActivityAction } from "../actions";
import { CareNav } from "../CareNav";

export const metadata: Metadata = { title: "Maintenance log" };

export default async function MaintenancePage({ searchParams }: { searchParams: Promise<{ clientId?: string; page?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const clientId = sp.clientId?.slice(0, 40);
  const { rows, total, page, pages } = await listActivities(admin, { clientId, page: Number(sp.page) || 1 });
  const clients = await db.client.findMany({ where: { maintenance: { some: {} } }, select: { id: true, companyName: true }, orderBy: { companyName: "asc" } });
  const back = `/admin/care/maintenance${clientId ? `?clientId=${clientId}` : ""}`;
  const qs = (p: number) => `/admin/care/maintenance?${new URLSearchParams({ ...(clientId ? { clientId } : {}), page: String(p) })}`;
  return (
    <>
      <PageHead eyebrow="Client care" title="Maintenance log" intro="Every piece of maintenance work recorded, newest first. Entries are never deleted; a mistake is withdrawn with a reason." />
      <CareNav active="maintenance" />
      {sp.done === "activity" ? <p role="status" className="alert alert-success mb-5">Work recorded.</p> : null}
      <form action="/admin/care/maintenance" className="mb-5 flex flex-wrap gap-2"><label htmlFor="cl" className="sr-only">Client</label><select id="cl" name="clientId" defaultValue={clientId ?? ""} className="input !w-auto !py-2"><option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}</select><button className="btn btn-light btn-sm">Show</button></form>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((a) => (
            <li key={a.id} className={`card p-5 ${a.withdrawnAt ? "opacity-60" : ""}`}>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0"><p className="text-xs font-bold uppercase tracking-wider text-slate">{formatDate(a.performedOn)} · {activityCategoryLabel[a.category]}{a.request ? ` · ${a.request.reference}` : ""}</p><p className="mt-1 text-lg font-semibold">{a.title}</p><p className="text-sm text-slate">{a.client.companyName}{a.asset ? ` · ${a.asset.name}` : ""} · by {a.createdByName}{a.clientVisible ? "" : " · internal only"}</p></div>
                <StatusBadge status={a.withdrawnAt ? "WITHDRAWN" : a.status === "DONE" ? "DONE" : "ON_HOLD"} label={a.withdrawnAt ? "Withdrawn" : activityStatusLabel[a.status]} />
              </div>
              {a.found || a.action || a.outcome ? <dl className="mt-3 grid gap-2 text-[.95rem] md:grid-cols-3">{a.found ? <div><dt className="text-sm text-slate">Found</dt><dd className="whitespace-pre-wrap">{a.found}</dd></div> : null}{a.action ? <div><dt className="text-sm text-slate">Did</dt><dd className="whitespace-pre-wrap">{a.action}</dd></div> : null}{a.outcome ? <div><dt className="text-sm text-slate">Outcome</dt><dd>{a.outcome}</dd></div> : null}</dl> : null}
              {a.nextAction ? <p className="mt-2 text-sm"><span className="font-semibold">Next: </span>{a.nextAction}</p> : null}
              {a.evidenceFileId ? <a href={`/api/files/${a.evidenceFileId}`} className="mt-2 inline-block text-sm text-ember hover:underline" download>Evidence file</a> : null}
              {a.withdrawnAt ? <p className="mt-2 text-sm">Withdrawn: {a.withdrawReason}</p> : <div className="mt-3"><Reveal label="Withdraw"><SimpleForm idPrefix={`wd-${a.id}`} action={withdrawActivityAction.bind(null, a.id, back)} submit="Withdraw entry" tone="btn-danger" fields={[{ name: "reason", label: "Why it is withdrawn", required: true, maxLength: 300 }]} /></Reveal></div>}
            </li>
          ))}
        </ul>
      ) : <div className="card"><EmptyState title="Nothing recorded yet" body="Record maintenance from a client's Website care tab or a website's page. Completed update requests are added here automatically." /></div>}
      {pages > 1 ? <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">{page > 1 ? <Link href={qs(page - 1)} className="btn btn-light btn-sm">Previous</Link> : <span />}<span className="text-sm text-slate">Page {page} of {pages} · {total} entries</span>{page < pages ? <Link href={qs(page + 1)} className="btn btn-light btn-sm">Next</Link> : <span />}</nav> : null}
    </>
  );
}
