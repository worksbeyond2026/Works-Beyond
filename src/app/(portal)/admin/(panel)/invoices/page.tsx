import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listInvoices } from "@/portal/server/billing/service";
import { balanceOf, invoiceKindLabel, invoiceState, invoiceStateLabel, invoiceStateTone } from "@/portal/server/billing/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, PageHead, Stat, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Invoices" };
const views = [["", "All"], ["REVIEW", "To verify"], ["DRAFT", "Drafts"], ["UNPAID", "Unpaid"], ["OVERDUE", "Overdue"], ["PARTIAL", "Part paid"], ["PAID", "Paid"], ["CANCELLED", "Cancelled"]] as const;

export default async function InvoicesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v && v === sp.view)?.[0] || undefined;
  const q = sp.q?.slice(0, 100);
  const { rows, total, page, pages, outstandingMinor, awaitingReview, today } = await listInvoices(admin, { view, q, page: sp.page });
  const qs = (p: number) => `/admin/invoices?${new URLSearchParams({ ...(view ? { view } : {}), ...(q ? { q } : {}), page: String(p) })}`;
  return (
    <>
      <PageHead eyebrow="Billing" title="Invoices" intro="Drafts stay private. Issued invoices are frozen; correct them with a credit note or a cancellation." actions={<Link href="/admin/invoices/new" className="btn btn-orange">New invoice</Link>} />
      <div className="mb-6 grid gap-4 sm:grid-cols-2">
        <Stat label="Outstanding on open invoices" value={formatMoney(outstandingMinor)} dark />
        <Stat label="Payments to verify" value={awaitingReview} note={awaitingReview ? "Check your bank records, then confirm or reject." : "Nothing waiting."} href={awaitingReview ? "/admin/invoices?view=REVIEW" : undefined} />
      </div>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Status">
          {views.map(([v, l]) => <Link key={l} href={v ? `/admin/invoices?view=${v}` : "/admin/invoices"} role="tab" aria-selected={(view ?? "") === v} className={`btn btn-sm ${(view ?? "") === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
        </div>
        <form className="flex gap-2" action="/admin/invoices">
          {view ? <input type="hidden" name="view" value={view} /> : null}
          <label htmlFor="q" className="sr-only">Search invoices</label>
          <input id="q" name="q" className="input !py-2" placeholder="Number, title or client" defaultValue={q} />
          <button className="btn btn-light btn-sm">Search</button>
        </form>
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((r) => {
            const st = invoiceState(r, today);
            const bal = balanceOf(r);
            return (
              <li key={r.id}>
                <Link href={`/admin/invoices/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{r.number ?? "Draft"} · {invoiceKindLabel[r.kind]}</span>
                    <span className="mt-1 block truncate text-lg font-semibold">{r.title}</span>
                    <span className="block text-sm text-slate">{r.client.companyName}{r.issueDate ? ` · issued ${formatDate(r.issueDate)}` : ""} · due {formatDate(r.dueDate)}{r._count.payments ? ` · ${r._count.payments} to verify` : ""}</span>
                  </span>
                  <span className="md:text-right"><span className="block text-lg font-semibold">{formatMoney(r.status === "DRAFT" ? null : r.totalMinor, r.currency) ?? "Not priced yet"}</span>{r.status !== "DRAFT" && bal !== 0n && st !== "CANCELLED" ? <span className="block text-sm text-slate">{bal > 0n ? `${formatMoney(bal, r.currency)} due` : `${formatMoney(-bal, r.currency)} overpaid`}</span> : null}</span>
                  <span className="md:justify-self-end"><StatusBadge status={invoiceStateTone[st]} label={invoiceStateLabel[st]} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title={view || q ? "No invoices here" : "No invoices yet"} body="Create one from scratch, or from an accepted quotation to bill its advance, milestones or the full amount." action={<Link href="/admin/invoices/new" className="btn btn-dark">New invoice</Link>} /></div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={qs(page - 1)} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages} · {total} invoices</span>
          {page < pages ? <Link href={qs(page + 1)} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
