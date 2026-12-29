import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { RANGES, adminDashboard, isRange } from "@/portal/server/dashboard/service";
import { formatMoney } from "@/portal/server/money";
import { actionLabel, PageHead, Stat, formatDate } from "@/portal/components/ui";
import { Icon } from "@/portal/components/icons";

export const metadata: Metadata = { title: "Overview" };

export default async function AdminHome({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const range = isRange(sp.range) ? sp.range : "30";
  const clients = await db.client.findMany({ where: { archivedAt: null }, orderBy: { companyName: "asc" }, take: 300, select: { id: true, companyName: true } });
  const clientId = clients.some((c) => c.id === sp.client) ? sp.client : undefined;
  const o = await adminDashboard(admin, { range, clientId });
  const hour = Number(new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", hour: "numeric", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  const period = RANGES[range].toLowerCase();
  const attention = [
    o.pendingVerifications ? { n: o.pendingVerifications, text: o.pendingVerifications === 1 ? "payment to verify" : "payments to verify", href: "/admin/invoices?view=REVIEW" } : null,
    o.invoices.overdueCount ? { n: o.invoices.overdueCount, text: `overdue ${o.invoices.overdueCount === 1 ? "invoice" : "invoices"}, ${formatMoney(o.invoices.overdue)}`, href: "/admin/invoices?view=OVERDUE" } : null,
    o.onboarding.length ? { n: o.onboarding.reduce((a, c) => a + c._count.onboardingForms, 0), text: o.onboarding.reduce((a, c) => a + c._count.onboardingForms, 0) === 1 ? "onboarding form to review" : "onboarding forms to review", href: `/admin/clients/${o.onboarding[0]!.id}#onboarding` } : null,
    o.care.sitesDown ? { n: o.care.sitesDown, text: o.care.sitesDown === 1 ? "website not answering" : "websites not answering", href: "/admin/care" } : null,
    o.care.requests ? { n: o.care.requests, text: o.care.requests === 1 ? "website update request to review" : "website update requests to review", href: "/admin/care/requests" } : null,
    o.care.renewalsSoon ? { n: o.care.renewalsSoon, text: o.care.renewalsSoon === 1 ? "renewal due within a week or overdue" : "renewals due within a week or overdue", href: "/admin/renewals?view=open&within=7" } : null,
    o.care.renewalsVerify ? { n: o.care.renewalsVerify, text: o.care.renewalsVerify === 1 ? "paid renewal to carry out and confirm" : "paid renewals to carry out and confirm", href: "/admin/renewals?view=verify" } : null,
    o.deadJobs || o.failedEmails ? { n: o.deadJobs + o.failedEmails, text: o.deadJobs + o.failedEmails === 1 ? "failed automation or email" : "failed automations or emails", href: "/admin/system" } : null,
  ].filter((x): x is { n: number; text: string; href: string } => !!x);

  return (
    <>
      <PageHead eyebrow="Overview" title={`${greet}, ${admin.name.split(" ")[0]}`} intro={`${new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", weekday: "long", day: "numeric", month: "long" }).format(new Date())}. Every figure comes straight from your live records.`} actions={<><form className="flex flex-wrap items-center gap-2" action="/admin" aria-label="Filter the overview">
        <label htmlFor="d-range" className="sr-only">Period</label>
        <select id="d-range" name="range" defaultValue={range} className="input !h-10 !min-h-10 !w-auto !py-0 text-sm">{Object.entries(RANGES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
        <label htmlFor="d-client" className="sr-only">Client</label>
        <select id="d-client" name="client" defaultValue={clientId ?? ""} className="input !h-10 !min-h-10 !w-auto max-w-52 !py-0 text-sm"><option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}</select>
        <button className="btn btn-dark btn-sm !h-10">Apply</button>
        {range !== "30" || clientId ? <Link href="/admin" className="btn btn-light btn-sm !h-10">Reset</Link> : null}
      </form><Link href="/admin/clients/new" className="btn btn-orange btn-sm !h-10">Register a client</Link></>} />


      {attention.length ? (
        <ul className="mb-5 grid gap-2 sm:grid-cols-2 xl:grid-cols-3" aria-label="Needs your attention">
          {attention.map((a) => (
            <li key={a.text}><Link href={a.href} className="flex items-center gap-3 rounded-xl bg-white px-4 py-2.5 shadow-[0_1px_2px_rgb(13_13_15/.04)] ring-1 ring-[rgb(242_82_29/.28)] transition-shadow hover:ring-orange"><span className="grid h-7 min-w-7 place-items-center rounded-lg bg-orange px-1.5 text-xs font-bold text-white">{a.n}</span><span className="flex-1 text-sm font-semibold first-letter:uppercase">{a.text}</span><Icon name="arrow" className="h-4 w-4 text-ember" /></Link></li>
          ))}
        </ul>
      ) : null}

      <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat dark label="Outstanding" value={formatMoney(o.invoices.outstanding)} note={`${o.invoices.open} open ${o.invoices.open === 1 ? "invoice" : "invoices"}${o.invoices.overdueCount ? `, ${o.invoices.overdueCount} overdue` : ""}`} href="/admin/invoices?view=UNPAID" />
        <Stat label="Received" value={formatMoney(o.received.amount)} note={`${o.received.count} confirmed ${o.received.count === 1 ? "payment" : "payments"}, ${period}`} href="/admin/invoices?view=PAID" />
        <Stat label="Active projects" value={o.projects.active} note={`${o.projects.completed} completed, ${period}`} href="/admin/projects" />
        <Stat label="Clients" value={o.clients.total} note={`${o.clients.active} active, ${o.clients.new} new, ${period}`} href="/admin/clients" />
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 xl:grid-cols-4">
        <Stat label="Awaiting client approval" value={o.projects.awaitingApproval} note="Deliverables in review" href="/admin/deliverables" />
        <Stat label="Quotes and proposals" value={o.pendingQuotes} note="Sent, waiting for a decision" href="/admin/offers" />
        <Stat label="Signatures" value={o.pendingSignatures} note="Requests still open" href="/admin/signatures" />
        <Stat label="Onboarding" value={o.clients.onboarding} note="New or setting up" href="/admin/clients?status=ONBOARDING" />
      </div>

      <div className="mt-5 grid items-start gap-5 lg:grid-cols-2">
        <section className="card p-5 md:p-6" aria-labelledby="up">
          <h2 id="up" className="text-lg font-semibold">Next two weeks</h2>
          {o.meetings.length || o.deadlines.length || o.milestones.length ? (
            <ul className="mt-4 divide-y divide-line">
              {o.meetings.map((m) => <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><Link href={`/admin/meetings/${m.id}`} className="font-semibold hover:text-ember">{m.title}</Link><span className="text-slate"> · {m.client.companyName}</span></span><span className="text-sm text-slate">Meeting · {formatDate(m.startsAt, true)}</span></li>)}
              {o.deadlines.map((p) => { const late = p.dueDate! < new Date(); return <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><Link href={`/admin/projects/${p.id}`} className="font-semibold hover:text-ember">{p.name}</Link><span className="text-slate"> · {p.client.companyName}</span></span><span className={`text-sm font-semibold ${late ? "text-danger" : "text-slate"}`}>{late ? "Overdue" : "Project due"} · {formatDate(p.dueDate!)}</span></li>; })}
              {o.milestones.map((m) => { const late = m.dueDate! < new Date(); return <li key={m.id} className="flex flex-wrap items-center justify-between gap-2 py-3"><span><Link href={`/admin/projects/${m.project.id}`} className="font-semibold hover:text-ember">{m.title}</Link><span className="text-slate"> · {m.project.name}</span></span><span className={`text-sm font-semibold ${late ? "text-danger" : "text-slate"}`}>{late ? "Milestone overdue" : "Milestone"} · {formatDate(m.dueDate!)}</span></li>; })}
            </ul>
          ) : <p className="mt-4 text-slate">No meetings or deadlines in the next two weeks.</p>}
        </section>

        <section className="card p-5 md:p-6" aria-labelledby="imp">
          <div className="flex items-baseline justify-between gap-3"><h2 id="imp" className="text-lg font-semibold">Unread notifications</h2><Link href="/admin/notifications" className="text-sm font-semibold text-ember hover:underline">See all</Link></div>
          {o.important.length ? (
            <ul className="mt-4 divide-y divide-line">
              {o.important.map((n) => <li key={n.id} className="py-3">{n.href ? <Link href={n.href} className="font-semibold hover:text-ember">{n.title}</Link> : <span className="font-semibold">{n.title}</span>}<span className="block text-sm text-slate">{n.body ? `${n.body} · ` : ""}{formatDate(n.createdAt, true)}</span></li>)}
            </ul>
          ) : <p className="mt-4 text-slate">You are all caught up.</p>}
        </section>
      </div>

      <section className="card mt-6 p-6 md:p-8" aria-labelledby="recent">
        <div className="flex items-baseline justify-between gap-3"><h2 id="recent" className="text-lg font-semibold">Recent client activity</h2><Link href={`/admin/activity${clientId ? `?client=${clientId}` : ""}`} className="text-sm font-semibold text-ember hover:underline">Full activity log</Link></div>
        {o.recent.length ? (
          <ul className="mt-5 divide-y divide-line">
            {o.recent.map((r) => (
              <li key={String(r.id)} className="flex flex-wrap items-center justify-between gap-2 py-3.5">
                <span><Link href={`/admin/clients/${r.clientId}`} className="font-semibold hover:text-ember">{r.companyName}</Link><span className="text-slate"> · {actionLabel(r.action)}{r.actorRole === "CLIENT" ? " by the client" : ""}</span></span>
                <span className="text-sm text-slate">{formatDate(r.at, true)}</span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-4 text-slate">No activity yet. Register your first client to get started.</p>}
      </section>
    </>
  );
}
