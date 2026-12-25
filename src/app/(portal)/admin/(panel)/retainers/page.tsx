import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listRetainers } from "@/portal/server/retainers/service";
import { frequencyLabel, retainerServiceLabel, retainerStatusLabel, retainerStatusTone } from "@/portal/server/deliverables/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Retainers" };
const views = [["", "Running"], ["ended", "Ended"], ["all", "All"]] as const;

export default async function RetainersPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] ?? "";
  const rows = await listRetainers(admin, { view: view || undefined });
  return (
    <>
      <PageHead eyebrow="Billing" title="Retainers" intro="Monthly and recurring services. Each period's invoice is drafted for you to check and issue; nothing is charged automatically." actions={<Link href="/admin/retainers/new" className="btn btn-orange">New retainer</Link>} />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Status">
        {views.map(([v, l]) => <Link key={l} href={v ? `/admin/retainers?view=${v}` : "/admin/retainers"} role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/admin/retainers/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.reference} · {retainerServiceLabel[r.service] ?? r.service}</span>
                  <span className="mt-1 block truncate text-lg font-semibold">{r.title}</span>
                  <span className="block text-sm text-slate">{r.client.companyName}{r.nextBillingOn && r.status === "ACTIVE" ? ` · next invoice ${formatDate(r.nextBillingOn)}` : ""}{r.endDate ? ` · ends ${formatDate(r.endDate)}` : ""}</span>
                </span>
                <span className="md:text-right"><span className="block text-lg font-semibold">{formatMoney(r.amountMinor, r.currency)}</span><span className="text-sm text-slate">{frequencyLabel[r.frequency]}, before tax</span></span>
                <span className="md:justify-self-end"><StatusBadge status={retainerStatusTone[r.status]!} label={retainerStatusLabel[r.status]} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card"><EmptyState title={view ? "Nothing here" : "No retainers yet"} body="Set up an ongoing service such as monthly video editing or website maintenance, with what is included and the amount per period." action={<Link href="/admin/retainers/new" className="btn btn-dark">New retainer</Link>} /></div>}
    </>
  );
}
