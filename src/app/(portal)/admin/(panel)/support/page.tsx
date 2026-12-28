import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listRequests, whatsappContacts } from "@/portal/server/support/service";
import { SimpleForm } from "@/portal/components/delivery/Forms";
import { recordSupportAction } from "./actions";
import { supportCategoryLabel, supportStatusAdminLabel, supportStatusTone } from "@/portal/server/deliverables/types";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Support" };
const views = [["", "Open"], ["closed", "Resolved and closed"], ["all", "All"]] as const;

export default async function SupportPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] ?? "";
  const [rows, contacts] = await Promise.all([listRequests(admin, { view: view || undefined }), whatsappContacts(admin)]);
  return (
    <>
      <PageHead eyebrow="Clients" title="Support" intro="Questions, issues and requests from clients. When a client writes on WhatsApp, record it here so nothing is lost." />
      {contacts.length ? (
        <details className="card mb-6 p-6" open={!rows.length && !view}>
          <summary className="cursor-pointer text-lg font-semibold">Record a request from WhatsApp</summary>
          <p className="mt-2 text-sm text-slate">Paste what the client wrote. It is kept under their name and marked as recorded from WhatsApp.</p>
          <div className="mt-4">
            <SimpleForm idPrefix="wa" action={recordSupportAction} submit="Record request" tone="btn-orange" pendingText="Recording" columns={2}
              fields={[
                { name: "contactId", label: "From", type: "select", required: true, options: [["", "Choose who wrote"], ...contacts.map((c) => [c.id, `${c.client.companyName} · ${c.name}`] as const)] },
                { name: "category", label: "Type", type: "select", value: "QUESTION", options: [["QUESTION", "Question"], ["SUPPORT", "Support"], ["ISSUE", "Issue"], ["CLARIFICATION", "Clarification"], ["OTHER", "Other"]] },
                { name: "subject", label: "Subject", required: true, maxLength: 160, wide: true },
                { name: "body", label: "What they said", type: "textarea", required: true, maxLength: 8000, rows: 5, wide: true },
              ]} />
          </div>
        </details>
      ) : null}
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
      ) : <div className="card"><EmptyState title={view ? "Nothing here" : "No open requests"} body="When a client asks something on WhatsApp, record it above to keep track of it." /></div>}
    </>
  );
}
