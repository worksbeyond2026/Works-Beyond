import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listProjects } from "@/portal/server/projects/service";
import { progressOf, projectStatusLabel, projectStatuses } from "@/portal/server/projects/rules";
import { EmptyState, PageHead, ProgressBar, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Projects" };

export default async function ProjectsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = projectStatuses.find((s) => s === sp.status);
  const q = sp.q?.slice(0, 100) ?? "";
  const { rows, total, page, pages } = await listProjects(admin, { q: q || undefined, status, page: sp.page });
  const qs = (p: number) => `/admin/projects?${new URLSearchParams({ ...(q ? { q } : {}), ...(status ? { status } : {}), page: String(p) })}`;
  return (
    <>
      <PageHead eyebrow="Projects" title="Projects" intro={`${total} ${status ? projectStatusLabel[status].toLowerCase() : "open"} project${total === 1 ? "" : "s"}.`} actions={<Link href="/admin/projects/new" className="btn btn-orange">New project</Link>} />
      <form className="card mb-4 flex flex-col gap-3 p-4 sm:flex-row" role="search">
        <label htmlFor="q" className="sr-only">Search projects</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search by project, reference or client" className="input flex-1" />
        <label htmlFor="status" className="sr-only">Status</label>
        <select id="status" name="status" defaultValue={status ?? ""} className="input sm:w-48">
          <option value="">All open</option>
          {projectStatuses.map((s) => <option key={s} value={s}>{projectStatusLabel[s]}</option>)}
        </select>
        <button className="btn btn-dark">Search</button>
      </form>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((p) => {
            const progress = progressOf(p.milestones);
            return (
              <li key={p.id}>
                <Link href={`/admin/projects/${p.id}`} className="card grid gap-4 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_12rem_9rem] md:items-center">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{p.name}</span>
                    <span className="block text-sm text-slate">{p.reference} · {p.client.companyName}{p.dueDate ? ` · due ${formatDate(p.dueDate)}` : ""}</span>
                  </span>
                  <ProgressBar value={progress} />
                  <span className="md:justify-self-end"><StatusBadge status={p.status} label={projectStatusLabel[p.status]} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title={q || status ? "No projects match" : "No projects yet"} body={q || status ? "Try a different search or status." : "Create a project for a client to plan milestones and share updates."} action={<Link href="/admin/projects/new" className="btn btn-dark">New project</Link>} /></div>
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
