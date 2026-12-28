import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listRequests } from "@/portal/server/care/requests";
import { whatsappContacts } from "@/portal/server/support/service";
import { db } from "@/portal/server/db";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { recordUpdateAction } from "../actions";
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
  const [rows, contacts, sites] = await Promise.all([
    listRequests(admin, { view: view || undefined }),
    whatsappContacts(admin),
    db.digitalAsset.findMany({ where: { archivedAt: null, client: { archivedAt: null } }, orderBy: [{ client: { companyName: "asc" } }, { name: "asc" }], take: 500, select: { id: true, name: true, client: { select: { companyName: true } } } }),
  ]);
  return (
    <>
      <PageHead eyebrow="Client care" title="Website update requests" intro="Changes clients ask for, recorded from WhatsApp. You decide whether each is a complimentary minor update, included work, or a major update to quote." />
      <CareNav active="requests" />
      {contacts.length ? (
        <details className="card mb-6 p-6" open={!rows.length && !view}>
          <summary className="cursor-pointer text-lg font-semibold">Record a request from WhatsApp</summary>
          <p className="mt-2 text-sm text-slate">Paste what the client asked for. It goes through the same review as any request and is marked as recorded from WhatsApp.</p>
          <div className="mt-4">
            <SimpleForm idPrefix="wu" action={recordUpdateAction} submit="Record request" tone="btn-orange" pendingText="Recording" columns={2}
              fields={[
                { name: "contactId", label: "From", type: "select", required: true, options: [["", "Choose who asked"], ...contacts.map((c) => [c.id, `${c.client.companyName} · ${c.name}`] as const)] },
                { name: "assetId", label: "Website", type: "select", options: [["", "Not sure or not listed"], ...sites.map((a) => [a.id, `${a.client.companyName} · ${a.name}`] as const)] },
                { name: "title", label: "Short title", required: true, maxLength: 160 },
                { name: "priority", label: "Priority", type: "select", value: "NORMAL", options: [["LOW", "Low"], ["NORMAL", "Normal"], ["HIGH", "High"]] },
                { name: "description", label: "What they asked for", type: "textarea", required: true, maxLength: 6000, rows: 5, wide: true },
                { name: "pageUrl", label: "Page address (optional)", type: "url", wide: true },
              ]} />
          </div>
        </details>
      ) : null}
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
      ) : <div className="card"><EmptyState title={view ? "Nothing here" : "No open requests"} body="When a client asks for a website change on WhatsApp, record it above." /></div>}
    </>
  );
}
