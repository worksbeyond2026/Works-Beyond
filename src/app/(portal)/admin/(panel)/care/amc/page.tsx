import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listAgreements } from "@/portal/server/care/amc";
import { amcStatusLabel, amcStatusTone } from "@/portal/server/care/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";
import { CareNav } from "../CareNav";

export const metadata: Metadata = { title: "AMC agreements" };
const DAY = 86_400_000;
const views = [["", "All"], ["ACTIVE", "Active"], ["RENEWAL_UPCOMING", "Renewal upcoming"], ["RENEWAL_DUE", "Renewal due"], ["PAYMENT_OVERDUE", "Payment overdue"], ["AWAITING_ACTIVATION", "Awaiting activation"], ["DRAFT", "Drafts"], ["EXPIRED", "Expired"], ["CANCELLED", "Cancelled"]] as const;

export default async function AmcListPage({ searchParams }: { searchParams: Promise<{ status?: string; q?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const status = views.find(([v]) => v && v === sp.status)?.[0] || undefined;
  const q = sp.q?.slice(0, 100);
  const rows = await listAgreements(admin, { status, q });
  return (
    <>
      <PageHead eyebrow="Client care" title="AMC agreements" intro="Each client's yearly maintenance: its terms, its current year and the updates left. Create one from the client's page." />
      <CareNav active="amc" />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Status">{views.map(([v, l]) => <Link key={l} href={v ? `/admin/care/amc?status=${v}` : "/admin/care/amc"} role="tab" aria-selected={(status ?? "") === v} className={`btn btn-sm ${(status ?? "") === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}</div>
        <form className="flex gap-2" action="/admin/care/amc">{status ? <input type="hidden" name="status" value={status} /> : null}<label htmlFor="q" className="sr-only">Search</label><input id="q" name="q" className="input !py-2" placeholder="Reference or client" defaultValue={q} /><button className="btn btn-light btn-sm">Search</button></form>
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((a) => {
            const v = a.current?.termVersion ?? a.versions[0]!;
            return (
              <li key={a.id}>
                <Link href={`/admin/care/amc/${a.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{a.reference} · {v.planName}</span>
                    <span className="mt-1 block truncate text-lg font-semibold">{a.client.companyName}</span>
                    <span className="block text-sm text-slate">{a.coverage.map((c) => c.asset.name).join(", ") || "No assets"}{a.current ? ` · until ${formatDate(new Date(a.current.endsOn.getTime() - DAY))}` : ""}</span>
                  </span>
                  <span className="md:text-right"><span className="block text-lg font-semibold">{formatMoney(v.feeMinor - v.discountMinor, v.currency)}</span><span className="block text-sm text-slate">a year, {v.allowance} updates</span></span>
                  <span className="md:justify-self-end"><StatusBadge status={amcStatusTone[a.display]!} label={amcStatusLabel[a.display]} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <div className="card"><EmptyState title="No AMC agreements here" body="Open a client and choose New AMC to set up their yearly maintenance." action={<Link href="/admin/clients" className="btn btn-dark">Clients</Link>} /></div>}
    </>
  );
}
