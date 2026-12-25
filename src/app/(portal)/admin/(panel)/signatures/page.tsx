import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listSignatureRequests } from "@/portal/server/signatures/service";
import { documentTypeLabel, type DocumentTypeValue } from "@/portal/server/documents/types";
import { requestStatusLabel as statusLabel, requestStatusTone as statusTone } from "@/portal/server/signatures/shared";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Signatures" };
const views = [["", "All"], ["PENDING", "Waiting"], ["COMPLETED", "Signed"], ["DECLINED", "Declined"], ["CANCELLED", "Cancelled"]] as const;

export default async function SignaturesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = views.find(([v]) => v && v === sp.status)?.[0] || undefined;
  const { rows, total, page, pages } = await listSignatureRequests(admin, { status, page: sp.page });
  return (
    <>
      <PageHead eyebrow="Signatures" title="Signatures" intro={`${total} request${total === 1 ? "" : "s"}. Send a document for signature from its page in Documents.`} actions={<Link href="/admin/documents" className="btn btn-orange">Choose a document</Link>} />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Status">
        {views.map(([v, l]) => <Link key={l} href={v ? `/admin/signatures?status=${v}` : "/admin/signatures"} role="tab" aria-selected={(status ?? "") === v} className={`btn btn-sm ${(status ?? "") === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const signed = r.signatories.filter((s) => s.status === "SIGNED").length;
            return (
              <li key={r.id}>
                <Link href={`/admin/signatures/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference} · {documentTypeLabel[r.document.type as DocumentTypeValue]}</span>
                    <span className="mt-1 block truncate text-lg font-semibold">{r.document.title}</span>
                    <span className="block text-sm text-slate">{r.document.client.companyName} · sent {formatDate(r.createdAt)}{r.dueDate && r.status === "PENDING" ? ` · due ${formatDate(r.dueDate)}` : ""}</span>
                  </span>
                  <span className="text-sm font-semibold md:text-right">{signed} of {r.signatories.length} signed</span>
                  <span className="md:justify-self-end"><StatusBadge status={statusTone(r.status)} label={statusLabel[r.status]} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title="No signature requests" body="Open an issued document, such as a service agreement, and choose Request signatures. Clients sign in their portal with a typed, drawn or uploaded signature." action={<Link href="/admin/documents" className="btn btn-dark">Go to documents</Link>} /></div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={`/admin/signatures?${status ? `status=${status}&` : ""}page=${page - 1}`} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages}</span>
          {page < pages ? <Link href={`/admin/signatures?${status ? `status=${status}&` : ""}page=${page + 1}`} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
