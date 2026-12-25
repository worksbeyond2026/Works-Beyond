import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/server/auth/session";
import { adminOverview } from "@/server/clients/service";
import { ACTION_LABEL, PageHead, Stat, formatDate } from "@/components/ui";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminHome() {
  const admin = await requireAdmin();
  const o = await adminOverview(admin);
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  return (
    <>
      <PageHead eyebrow="Overview" title={`${greet}, ${admin.name.split(" ")[0]}`} intro="Everything here comes straight from your live records." actions={<Link href="/admin/clients/new" className="btn btn-orange">Register a client</Link>} />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat dark label="Clients" value={o.total} note={`${o.newClients} new in the last 30 days`} href="/admin/clients" />
        <Stat label="Active" value={o.counts.ACTIVE ?? 0} note="Working with us now" href="/admin/clients?status=ACTIVE" />
        <Stat label="Onboarding" value={(o.counts.ONBOARDING ?? 0) + (o.counts.NEW ?? 0)} note="New or setting up" href="/admin/clients?status=ONBOARDING" />
        <Stat label="Open projects" value={o.openProjects} note={o.pendingInvites ? `${o.pendingInvites} invitation${o.pendingInvites === 1 ? "" : "s"} awaiting activation` : "Planning, in progress or in review"} href="/admin/projects" />
      </div>

      {o.deadJobs || o.failedEmails ? (
        <div role="alert" className="alert alert-error mt-4">
          {o.failedEmails ? `${o.failedEmails} email${o.failedEmails === 1 ? "" : "s"} failed to send. ` : ""}
          {o.deadJobs ? `${o.deadJobs} automation job${o.deadJobs === 1 ? "" : "s"} stopped after repeated failures. ` : ""}
          Check the client pages for details.
        </div>
      ) : null}

      {o.dueSoon.length ? (
        <section className="card mt-6 p-6 md:p-8" aria-labelledby="due">
          <h2 id="due" className="text-xl font-semibold">Due in the next two weeks</h2>
          <ul className="mt-4 divide-y divide-line">
            {o.dueSoon.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <span><Link href={`/admin/projects/${p.id}`} className="font-semibold hover:text-ember">{p.name}</Link><span className="text-slate"> · {p.client.companyName}</span></span>
                <span className={`text-sm font-semibold ${p.dueDate && p.dueDate < new Date() ? "text-danger" : "text-slate"}`}>{p.dueDate && p.dueDate < new Date() ? "Overdue · " : ""}{p.dueDate ? formatDate(p.dueDate) : ""}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="card mt-6 p-6 md:p-8" aria-labelledby="recent">
        <h2 id="recent" className="text-xl font-semibold">Recent client activity</h2>
        {o.recent.length ? (
          <ul className="mt-5 divide-y divide-line">
            {o.recent.map((r) => (
              <li key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <span><Link href={`/admin/clients/${r.clientId}`} className="font-semibold hover:text-ember">{r.companyName}</Link><span className="text-slate"> · {ACTION_LABEL[r.action] ?? r.action}</span></span>
                <span className="text-sm text-slate">{formatDate(r.at, true)}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-4 text-slate">No activity yet. Register your first client to get started.</p>
        )}
      </section>
    </>
  );
}
