import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listDeliverables } from "@/portal/server/deliverables/service";
import { listChanges } from "@/portal/server/deliverables/changes";
import { changeStatusLabel, changeStatusTone, deliverableKindLabel, deliverableStatusLabel, deliverableStatusTone } from "@/portal/server/deliverables/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Deliverables" };
const views = [["", "All"], ["review", "With the client"], ["changes", "Changes asked"], ["draft", "Drafts"], ["approved", "Approved"], ["requests", "Change requests"]] as const;

export default async function DeliverablesPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] ?? "";
  return (
    <>
      <PageHead eyebrow="Delivery" title="Deliverables" intro="Work you send for review, version by version. Clients approve one exact version; new versions need their own approval. Create deliverables and change requests from a project." />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Status">
        {views.map(([v, l]) => <Link key={l} href={v ? `/admin/deliverables?view=${v}` : "/admin/deliverables"} role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      {view === "requests" ? <ChangeList admin={admin} /> : <DeliverableList admin={admin} view={view} />}
    </>
  );
}

async function DeliverableList({ admin, view }: { admin: Awaited<ReturnType<typeof requireAdmin>>; view: string }) {
  const rows = await listDeliverables(admin, { view: view || undefined });
  if (!rows.length) return <div className="card"><EmptyState title={view ? "Nothing here" : "No deliverables yet"} body="Open a project and add a deliverable: a design, a video, a document or a website preview to send for approval." action={<Link href="/admin/projects" className="btn btn-dark">Go to projects</Link>} /></div>;
  return (
    <ul className="grid gap-3">
      {rows.map((d) => {
        const v = d.versions[0];
        return (
          <li key={d.id}>
            <Link href={`/admin/deliverables/${d.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto] md:items-center md:gap-6">
              <span className="min-w-0">
                <span className="block text-xs font-bold uppercase tracking-wider text-slate">{d.reference} · {deliverableKindLabel[d.kind]}</span>
                <span className="mt-1 block truncate text-lg font-semibold">{d.title}</span>
                <span className="block text-sm text-slate">{d.client.companyName} · {d.project.name}{v ? ` · version ${v.version}` : ""}{d.revisionCount ? ` · ${d.revisionCount}${d.includedRevisions !== null ? ` of ${d.includedRevisions}` : ""} revisions` : ""} · updated {formatDate(d.updatedAt)}</span>
              </span>
              <span className="md:justify-self-end"><StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} /></span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

async function ChangeList({ admin }: { admin: Awaited<ReturnType<typeof requireAdmin>> }) {
  const rows = await listChanges(admin, {});
  if (!rows.length) return <div className="card"><EmptyState title="No change requests yet" body="When a client asks for work outside the agreed scope, open the project and create a change request with the price and timeline for them to approve." /></div>;
  return (
    <ul className="grid gap-3">
      {rows.map((c) => (
        <li key={c.id}>
          <Link href={`/admin/changes/${c.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
            <span className="min-w-0">
              <span className="block text-xs font-bold uppercase tracking-wider text-slate">{c.reference}</span>
              <span className="mt-1 block truncate text-lg font-semibold">{c.title}</span>
              <span className="block text-sm text-slate">{c.client.companyName} · {c.project.name} · updated {formatDate(c.updatedAt)}</span>
            </span>
            <span className="text-sm md:text-right"><span className="block font-semibold">{formatMoney(c.amountMinor, c.currency)} before tax</span><span className="text-slate">{c.extraDays ? `${c.extraDays > 0 ? "+" : ""}${c.extraDays} days` : "No timeline change"}</span></span>
            <span className="md:justify-self-end"><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
