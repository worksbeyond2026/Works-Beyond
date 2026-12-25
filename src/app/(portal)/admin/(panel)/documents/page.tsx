import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listDocuments } from "@/portal/server/documents/service";
import { documentTypeLabel, documentTypes } from "@/portal/server/documents/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Documents" };

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const type = documentTypes.find((t) => t === sp.type);
  const status = (["DRAFT", "ISSUED", "ARCHIVED"] as const).find((s) => s === sp.status);
  const q = sp.q?.slice(0, 100) ?? "";
  const { rows, total, page, pages } = await listDocuments(admin, { q: q || undefined, type, status, page: sp.page });
  const qs = (p: number) => `/admin/documents?${new URLSearchParams({ ...(q ? { q } : {}), ...(type ? { type } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  return (
    <>
      <PageHead eyebrow="Documents" title="Documents" intro={`${total} document${total === 1 ? "" : "s"}. Each one keeps every version and its PDF.`}
        actions={<><Link href="/admin/templates" className="btn btn-light">Templates</Link><Link href="/admin/documents/new" className="btn btn-orange">New document</Link></>} />
      <form className="card mb-4 flex flex-col gap-3 p-4 lg:flex-row" role="search">
        <label htmlFor="q" className="sr-only">Search documents</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search by title, reference or client" className="input flex-1" />
        <label htmlFor="type" className="sr-only">Type</label>
        <select id="type" name="type" defaultValue={type ?? ""} className="input lg:w-56">
          <option value="">All types</option>
          {documentTypes.map((t) => <option key={t} value={t}>{documentTypeLabel[t]}</option>)}
        </select>
        <label htmlFor="status" className="sr-only">Status</label>
        <select id="status" name="status" defaultValue={status ?? ""} className="input lg:w-40">
          <option value="">Current</option><option value="DRAFT">Draft</option><option value="ISSUED">Shared</option><option value="ARCHIVED">Archived</option>
        </select>
        <button className="btn btn-dark">Search</button>
      </form>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((d) => {
            const latest = d.versions[0];
            const unshared = d.sharedVersion !== null && latest && latest.version > d.sharedVersion;
            return (
              <li key={d.id}>
                <Link href={`/admin/documents/${d.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{d.title}</span>
                    <span className="block text-sm text-slate">{d.reference} · {documentTypeLabel[d.type]} · {d.client.companyName} · v{latest?.version ?? 1} · updated {formatDate(d.updatedAt)}</span>
                  </span>
                  <span className="flex flex-wrap gap-2 md:justify-end">
                    {latest?.pdfStatus === "FAILED" ? <StatusBadge status="FAILED" label="PDF failed" /> : null}
                    {unshared ? <span className="badge bg-[#fff3e6] text-[#a4520a]">New version not shared</span> : null}
                    <StatusBadge status={d.status} label={d.status === "ISSUED" ? "Shared" : undefined} />
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title={q || type || status ? "No documents match" : "No documents yet"} body={q || type || status ? "Try a different search." : "Create a document from a template, or record a meeting's notes to make its summary."} action={<Link href="/admin/documents/new" className="btn btn-dark">New document</Link>} /></div>
      )}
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
