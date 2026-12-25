import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listTemplates } from "@/portal/server/documents/service";
import { documentTypeLabel, legalTypes } from "@/portal/server/documents/types";
import { EmptyState, PageHead, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Templates" };

export default async function TemplatesPage() {
  const admin = await requireAdmin();
  const templates = await listTemplates(admin);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/documents" className="hover:text-ink">Documents</Link> <span aria-hidden>/</span> Templates</nav>
      <PageHead eyebrow="Documents" title="Templates" intro="Editing a template creates a new version. Documents already made keep the exact wording they were made from." actions={<Link href="/admin/templates/new" className="btn btn-orange">New template</Link>} />
      {templates.length ? (
        <ul className="grid gap-3">
          {templates.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/templates/${t.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center">
                <span className="min-w-0">
                  <span className="block truncate text-lg font-semibold">{t.name}</span>
                  <span className="block text-sm text-slate">{documentTypeLabel[t.type]} · version {t.versions[0]?.version ?? 1} · updated {formatDate(t.versions[0]?.createdAt ?? t.updatedAt)}</span>
                </span>
                <span className="flex flex-wrap gap-2 md:justify-end">
                  {legalTypes.includes(t.type) ? (t.legalReviewedAt ? <span className="badge bg-[#e9f6ef] text-[#1f7a4d]">Legally reviewed</span> : <span className="badge bg-[#fdeceb] text-[#b42318]">Needs legal review</span>) : null}
                  {!t.active ? <span className="badge bg-[#f1f1f3] text-[#7b7b82]">Inactive</span> : null}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card"><EmptyState title="No templates yet" body="Create a template to start making documents." /></div>}
    </>
  );
}
