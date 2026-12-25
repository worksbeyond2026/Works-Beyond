import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { RENEWAL_VIEWS, listRenewals } from "@/portal/server/care/renewals";
import { renewalCategoryLabel, renewalStatusLabel, renewalStatusTone, responsibilityLabel } from "@/portal/server/care/types";
import { formatMoney } from "@/portal/server/money";
import { db } from "@/portal/server/db";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Renewals" };
const CATS = [["", "All types"], ["AMC", "AMC"], ["DOMAIN", "Domains"], ["HOSTING", "Hosting"], ["SSL", "SSL"], ["BUSINESS_EMAIL", "Business email"], ["SOFTWARE", "Software"], ["OTHER", "Other"]] as const;

const when = (days: number) => (days === 0 ? "Today" : days > 0 ? `In ${days} day${days === 1 ? "" : "s"}` : `${-days} day${days === -1 ? "" : "s"} overdue`);

export default async function RenewalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const { rows, total, page, pages, filters: f, datesNeeded } = await listRenewals(admin, sp);
  const clients = await db.client.findMany({ where: { renewals: { some: {} } }, select: { id: true, companyName: true }, orderBy: { companyName: "asc" }, take: 500 });
  const keep = Object.fromEntries(Object.entries({ view: f.view, category: f.category, clientId: f.clientId, within: f.within?.toString(), from: f.from, to: f.to, payment: f.payment, reminded: f.reminded, sort: f.sort }).filter(([, v]) => v)) as Record<string, string>;
  const qs = (p: Record<string, string | undefined>) => `/admin/renewals?${new URLSearchParams(Object.entries({ ...keep, ...p }).filter(([, v]) => v) as [string, string][])}`;
  return (
    <>
      <PageHead eyebrow="Client care" title="Renewals" intro="AMC years, domains, hosting and other services, by due date. A paid invoice does not renew anything by itself: confirm each renewal once the provider shows the new date." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="View">
        {RENEWAL_VIEWS.map(([v, l]) => <Link key={v} href={qs({ view: v, page: undefined })} role="tab" aria-selected={f.view === v} className={`btn btn-sm ${f.view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      <form action="/admin/renewals" className="card mb-6 grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-4">
        <input type="hidden" name="view" value={f.view} />
        <label className="grid gap-1 text-sm font-semibold">Type<select name="category" defaultValue={f.category ?? ""} className="input !py-2">{CATS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">Client<select name="clientId" defaultValue={f.clientId ?? ""} className="input !py-2"><option value="">All clients</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">Due within<select name="within" defaultValue={f.within?.toString() ?? ""} className="input !py-2"><option value="">Any time</option>{[7, 15, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select></label>
        <label className="grid gap-1 text-sm font-semibold">Payment<select name="payment" defaultValue={f.payment ?? ""} className="input !py-2"><option value="">Any</option><option value="unpaid">Not invoiced</option><option value="invoiced">Invoiced, unpaid</option><option value="paid">Paid</option></select></label>
        <label className="grid gap-1 text-sm font-semibold">Due from<input type="date" name="from" defaultValue={f.from} className="input !py-2" /></label>
        <label className="grid gap-1 text-sm font-semibold">Due to<input type="date" name="to" defaultValue={f.to} className="input !py-2" /></label>
        <label className="grid gap-1 text-sm font-semibold">Reminder sent<select name="reminded" defaultValue={f.reminded ?? ""} className="input !py-2"><option value="">Either</option><option value="yes">Yes</option><option value="no">Not yet</option></select></label>
        <label className="grid gap-1 text-sm font-semibold">Sort<select name="sort" defaultValue={f.sort} className="input !py-2"><option value="due">Due date, soonest</option><option value="-due">Due date, latest</option><option value="client">Client name</option></select></label>
        <div className="flex gap-2 sm:col-span-2 lg:col-span-4"><button className="btn btn-dark btn-sm">Apply</button><Link href={`/admin/renewals?view=${f.view}`} className="btn btn-light btn-sm">Clear</Link></div>
      </form>

      {datesNeeded.length ? (
        <section className="card mb-6 p-6" aria-labelledby="dn-h">
          <h2 id="dn-h" className="text-lg font-semibold">Expiry dates needed</h2>
          <p className="mt-1 text-sm text-slate">These services have no expiry date on record, so no reminder can be sent. Check the provider and add the date.</p>
          <ul className="mt-4 grid gap-2">{datesNeeded.map((s) => <li key={s.id}><Link href={`/admin/care/services/${s.id}`} className="flex justify-between gap-3 rounded-2xl bg-panel p-4 hover:bg-[#ececf0]"><span className="font-medium">{s.name}</span><span className="text-sm text-slate">{s.client.companyName}</span></Link></li>)}</ul>
        </section>
      ) : null}

      {rows.length ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-[.95rem]">
            <thead className="text-xs uppercase tracking-wider text-slate"><tr className="border-b border-line">{["Client", "Renewal", "Due", "Amount", "Status", "Last reminder", "Next step"].map((h) => <th key={h} scope="col" className="px-5 py-3 font-bold">{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className="border-b border-line last:border-0 hover:bg-panel">
                  <td className="px-5 py-4"><Link href={`/admin/clients/${r.client.id}`} className="font-semibold hover:text-ember">{r.client.companyName}</Link><span className="block text-xs text-slate">{r.client.reference}</span></td>
                  <td className="px-5 py-4"><Link href={`/admin/renewals/${r.id}`} className="font-semibold text-ember hover:underline">{r.service?.name ?? r.agreement?.title}</Link><span className="block text-xs text-slate">{renewalCategoryLabel[r.category]}{r.service?.asset ? ` · ${r.service.asset.name}` : ""} · {responsibilityLabel[r.responsibility]}</span></td>
                  <td className="px-5 py-4 whitespace-nowrap">{formatDate(r.dueOn)}<span className={`block text-xs ${r.days < 0 && !["COMPLETED", "LAPSED", "CANCELLED"].includes(r.status) ? "font-semibold text-danger" : "text-slate"}`}>{["COMPLETED", "LAPSED", "CANCELLED"].includes(r.status) ? "" : when(r.days)}</span></td>
                  <td className="px-5 py-4 whitespace-nowrap">{r.amountMinor ? formatMoney(r.amountMinor, r.currency) : <span className="text-slate">Not set</span>}{r.invoice ? <Link href={`/admin/invoices/${r.invoice.id}`} className="block text-xs text-ember hover:underline">{r.invoice.number ?? "Draft invoice"}</Link> : null}</td>
                  <td className="px-5 py-4"><StatusBadge status={renewalStatusTone[r.status]!} label={renewalStatusLabel[r.status]} /></td>
                  <td className="px-5 py-4 text-sm">{r.communications[0] ? <>{r.communications[0].channel === "EMAIL" ? "Email" : "WhatsApp"}<span className="block text-xs text-slate">{formatDate(r.communications[0].createdAt)}</span></> : r.lastRemindedAt ? formatDate(r.lastRemindedAt) : <span className="text-slate">None</span>}</td>
                  <td className="px-5 py-4 text-sm">{r.next}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="card"><EmptyState title="Nothing here" body={f.view === "upcoming" ? "No renewals match. Add domains, hosting and AMC agreements on each client's page; their renewals appear here." : "No renewals match these filters."} /></div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={qs({ page: String(page - 1) })} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages} · {total} renewals</span>
          {page < pages ? <Link href={qs({ page: String(page + 1) })} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : <p className="mt-4 text-sm text-slate">{total} renewal{total === 1 ? "" : "s"}</p>}
    </>
  );
}
