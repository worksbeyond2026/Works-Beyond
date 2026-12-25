import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listRequests } from "@/portal/server/care/requests";
import { classLabel, priorityLabel, requestStatusLabel, requestStatusTone } from "@/portal/server/care/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";
import { CareNav } from "../CareNav";

export const metadata: Metadata = { title: "Update requests" };
const views = [["", "Open"], ["closed", "Closed"], ["all", "All"]] as const;
const ADMIN_STATUS: Record<string, string> = { NEEDS_INFO: "Waiting for the client", READY_FOR_REVIEW: "Client to review", AWAITING_QUOTE_APPROVAL: "Quotation with client" };

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] || "";
  const rows = await listRequests(admin, { view: view || undefined });
  return (
    <>
      <PageHead eyebrow="Client care" title="Website update requests" intro="Changes clients ask for from their portal. You decide whether each is a complimentary minor update, included work, or a major update to quote." />
      <CareNav active="requests" />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="View">{views.map(([v, l]) => <Link key={l} href={v ? `/admin/care/requests?view=${v}` : "/admin/care/requests"} role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}</div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/care/requests/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center md:gap-6">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference}{r.priority !== "NORMAL" ? ` · ${priorityLabel[r.priority]} priority` : ""}{r.classification ? ` · ${classLabel[r.classification]}` : ""}</span>
                  <span className="mt-1 block truncate text-lg font-semibold">{r.title}</span>
                  <span className="block text-sm text-slate">{r.client.companyName}{r.asset ? ` · ${r.asset.name}` : ""} · {formatDate(r.createdAt)}</span>
                </span>
                <span className="md:justify-self-end"><StatusBadge status={requestStatusTone[r.status]!} label={ADMIN_STATUS[r.status] ?? requestStatusLabel[r.status]} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card"><EmptyState title={view ? "Nothing here" : "No open requests"} body="Clients send website update requests from their portal. New ones show here and on your overview." /></div>}
    </>
  );
}
