import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listClients } from "@/portal/server/clients/service";
import { clientStatusValues } from "@/portal/server/clients/schema";
import { EmptyState, PageHead, StatusBadge, formatDate, statusLabel } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = clientStatusValues.find((s) => s === sp.status);
  const q = sp.q?.slice(0, 100) ?? "";
  const { rows, total, page, pages } = await listClients(admin, { q: q || undefined, status, page: sp.page });
  const qs = (p: number) => `/admin/clients?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) })}`;

  return (
    <>
      <PageHead eyebrow="Clients" title="Client directory" intro={`${total} ${status ? statusLabel(status).toLowerCase() : "current"} client${total === 1 ? "" : "s"}.`} actions={<Link href="/admin/clients/new" className="btn btn-orange">Register a client</Link>} />

      <form className="card mb-4 flex flex-col gap-3 p-4 sm:flex-row" role="search">
        <label htmlFor="q" className="sr-only">Search clients</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search by company, reference, email or contact" className="input flex-1" />
        <label htmlFor="status" className="sr-only">Status</label>
        <select id="status" name="status" defaultValue={status ?? ""} className="input sm:w-48">
          <option value="">All current</option>
          {clientStatusValues.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <button className="btn btn-dark">Search</button>
      </form>

      <div className="card overflow-hidden">
        {rows.length ? (
          <>
          <ul className="divide-y divide-line md:hidden">
            {rows.map((c) => (
              <li key={c.id}>
                <Link href={`/admin/clients/${c.id}`} className="flex items-start justify-between gap-3 px-5 py-4 active:bg-panel">
                  <span className="min-w-0">
                    <span className="block font-semibold">{c.companyName}</span>
                    <span className="block text-sm text-slate">{c.reference} · {formatDate(c.createdAt)}</span>
                    {c.contacts[0] ? <span className="mt-1 block truncate text-sm text-slate">{c.contacts[0].name}</span> : null}
                  </span>
                  <StatusBadge status={c.status} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="hidden md:block">
            <table className="table">
              <thead><tr><th scope="col">Client</th><th scope="col">Primary contact</th><th scope="col">Status</th><th scope="col">Registered</th></tr></thead>
              <tbody>
                {rows.map((c) => {
                  const p = c.contacts[0];
                  return (
                    <tr key={c.id}>
                      <td><Link href={`/admin/clients/${c.id}`} className="font-semibold hover:text-ember">{c.companyName}</Link><span className="block text-sm text-slate">{c.reference}{c.industry ? ` · ${c.industry}` : ""}</span></td>
                      <td>{p ? <><span className="block">{p.name}</span><span className="block text-sm text-slate">{p.email}</span></> : <span className="text-slate">None</span>}</td>
                      <td><StatusBadge status={c.status} /></td>
                      <td className="text-sm text-slate">{formatDate(c.createdAt)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          </>
        ) : (
          <EmptyState title={q || status ? "No clients match" : "No clients yet"} body={q || status ? "Try a different search or status." : "Register your first client. They will receive a branded invitation to their private portal."} action={<Link href="/admin/clients/new" className="btn btn-dark">Register a client</Link>} />
        )}
      </div>

      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={qs(page - 1)} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages}</span>
          {page < pages ? <Link href={qs(page + 1)} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
