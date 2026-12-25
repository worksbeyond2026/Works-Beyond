import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { ENTITY_TYPES, listActivity, type ActivityFilter } from "@/portal/server/system/service";
import { ACTION_LABEL, PageHead, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Activity log" };

const ROLE: Record<string, string> = { ADMIN: "Works Beyond", CLIENT: "Client", SYSTEM: "System" };

/** The audit log. Rows are append only in the database (a trigger refuses edits and deletes). */
export default async function ActivityPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const role = sp.role === "ADMIN" || sp.role === "CLIENT" || sp.role === "SYSTEM" ? sp.role : undefined;
  const f: ActivityFilter = { clientId: sp.client || undefined, entityType: sp.type || undefined, action: sp.action || undefined, role, from: sp.from || undefined, to: sp.to || undefined, page: Number(sp.page) || 1 };
  const [clients, { rows, page, hasNext }] = await Promise.all([
    db.client.findMany({ orderBy: { companyName: "asc" }, take: 300, select: { id: true, companyName: true } }),
    listActivity(admin, f),
  ]);
  const params = (extra: Record<string, string>) => new URLSearchParams(Object.fromEntries(Object.entries({ client: f.clientId, type: f.entityType, action: f.action, role, from: f.from, to: f.to, ...extra }).filter(([, v]) => v)) as Record<string, string>).toString();
  return (
    <>
      <PageHead eyebrow="Security" title="Activity log" intro="Every important change, sign in and download, newest first. Entries cannot be edited or deleted." actions={<a href={`/api/admin/activity?${params({})}`} className="btn btn-light">Export Excel</a>} />
      <form action="/admin/activity" className="card mb-6 grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-6 lg:items-end" aria-label="Filter the activity log">
        <div className="lg:col-span-2"><label htmlFor="a-client" className="label">Client</label><select id="a-client" name="client" defaultValue={f.clientId ?? ""} className="input"><option value="">All</option>{clients.map((c) => <option key={c.id} value={c.id}>{c.companyName}</option>)}</select></div>
        <div><label htmlFor="a-type" className="label">Record</label><select id="a-type" name="type" defaultValue={f.entityType ?? ""} className="input"><option value="">All</option>{ENTITY_TYPES.map((t) => <option key={t} value={t}>{t.replace(/([a-z])([A-Z])/g, "$1 $2")}</option>)}</select></div>
        <div><label htmlFor="a-role" className="label">By</label><select id="a-role" name="role" defaultValue={role ?? ""} className="input"><option value="">Anyone</option>{Object.entries(ROLE).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
        <div><label htmlFor="a-from" className="label">From</label><input id="a-from" name="from" type="date" defaultValue={f.from} className="input" /></div>
        <div><label htmlFor="a-to" className="label">To</label><input id="a-to" name="to" type="date" defaultValue={f.to} className="input" /></div>
        <div className="lg:col-span-2"><label htmlFor="a-action" className="label">Action starts with</label><input id="a-action" name="action" defaultValue={f.action} placeholder="For example payment. or auth." className="input" maxLength={60} /></div>
        <div className="flex gap-2 lg:col-span-4"><button className="btn btn-dark">Apply</button><Link href="/admin/activity" className="btn btn-light">Reset</Link></div>
      </form>
      <section className="card overflow-hidden">
        {rows.length ? (
          <ul className="divide-y divide-line">
            {rows.map((r) => (
              <li key={String(r.id)} className="grid gap-1 px-5 py-4 md:grid-cols-[11rem_1fr_auto] md:items-center md:gap-6">
                <span className="text-sm text-slate">{formatDate(r.at, true)}</span>
                <span className="min-w-0">
                  <span className="block font-semibold">{ACTION_LABEL[r.action] ?? r.action}</span>
                  <span className="block break-words text-sm text-slate">{r.actorName} ({ROLE[r.actorRole ?? "SYSTEM"] ?? r.actorRole}){r.companyName ? <> · <Link href={`/admin/clients/${r.clientId}`} className="hover:text-ember">{r.companyName}</Link></> : null}{r.entityType ? ` · ${r.entityType}` : ""}{r.ip ? ` · ${r.ip}` : ""}</span>
                </span>
                <code className="truncate text-xs text-slate md:max-w-[16rem]" title={r.action}>{r.action}</code>
              </li>
            ))}
          </ul>
        ) : <p className="p-6 text-slate">No entries match these filters.</p>}
      </section>
      {page > 1 || hasNext ? (
        <nav aria-label="Pages" className="mt-6 flex items-center justify-between">
          {page > 1 ? <Link href={`/admin/activity?${params({ page: String(page - 1) })}`} className="btn btn-light btn-sm">Newer</Link> : <span />}
          <span className="text-sm text-slate">Page {page}</span>
          {hasNext ? <Link href={`/admin/activity?${params({ page: String(page + 1) })}`} className="btn btn-light btn-sm">Older</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
