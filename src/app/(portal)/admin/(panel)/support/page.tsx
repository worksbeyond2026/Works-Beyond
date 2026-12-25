import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listRequests } from "@/portal/server/support/service";
import { supportCategoryLabel, supportStatusAdminLabel, supportStatusTone } from "@/portal/server/deliverables/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Support" };
const views = [["", "Open"], ["closed", "Resolved and closed"], ["all", "All"]] as const;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] ?? "";
  const rows = await listRequests(admin, { view: view || undefined });
  return (
    <>
      <PageHead eyebrow="Clients" title="Support" intro="Questions, issues and requests from clients. Replies are emailed to them and kept here as one conversation." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Status">
        {views.map(([v, l]) => <Link key={l} href={v ? `/admin/support?view=${v}` : "/admin/support"} role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/support/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center md:gap-6">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference} · {supportCategoryLabel[r.category]}</span>
                  <span className="mt-1 block truncate text-lg font-semibold">{r.subject}</span>
                  <span className="block text-sm text-slate">{r.client.companyName}{r.project ? ` · ${r.project.name}` : ""} · {r._count.messages} {r._count.messages === 1 ? "message" : "messages"} · last {formatDate(r.lastMessageAt, true)}</span>
                </span>
                <span className="md:justify-self-end"><StatusBadge status={supportStatusTone[r.status]!} label={supportStatusAdminLabel[r.status]} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card"><EmptyState title={view ? "Nothing here" : "No open requests"} body="When a client asks a question or reports an issue in their portal, it appears here and you are emailed." /></div>}
    </>
  );
}
