import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { careAnalytics } from "@/portal/server/care/analytics";
import { formatMoney } from "@/portal/server/money";
import { PageHead, Stat, formatDate } from "@/portal/components/ui";
import { CareNav } from "./CareNav";

export const metadata: Metadata = { title: "Client care" };

export default async function CarePage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const admin = await requireAdmin();
  const { period: p } = await searchParams;
  const period = p === "fy" ? "fy" : "12m";
  const a = await careAnalytics(admin, period);
  return (
    <>
      <PageHead eyebrow="Client care" title="Website care" intro="AMC agreements, renewals and maintenance across all clients. Expected money is not income until it is invoiced and paid." />
      <CareNav active="overview" />
      <div className="mb-4 flex flex-wrap items-center gap-2" role="tablist" aria-label="Period">
        <Link href="/admin/care" role="tab" aria-selected={period === "12m"} className={`btn btn-sm ${period === "12m" ? "btn-dark" : "btn-light"}`}>Last 12 months</Link>
        <Link href="/admin/care?period=fy" role="tab" aria-selected={period === "fy"} className={`btn btn-sm ${period === "fy" ? "btn-dark" : "btn-light"}`}>This financial year</Link>
        <span className="text-sm text-slate">From {formatDate(a.from)}</span>
      </div>

      <h2 className="mb-3 mt-6 text-lg font-semibold">Clients</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="With an active AMC" value={a.activeClients} href="/admin/care/amc?status=ACTIVE" dark />
        <Stat label="Without an AMC" value={a.withoutAmc} note="Active clients with no current maintenance year" />
        <Stat label="AMC renewals this month" value={a.dueThisMonth} href="/admin/renewals?category=AMC&within=31" />
        <Stat label="Renewals overdue" value={a.overdue} href="/admin/renewals?view=overdue" />
        <Stat label="Domains due in 30 days" value={a.domains30} href="/admin/renewals?category=DOMAIN&within=30" />
        <Stat label="Hosting due in 30 days" value={a.hosting30} href="/admin/renewals?category=HOSTING&within=30" />
        <Stat label="AMC renewal rate" value={a.renewalRate === null ? "No data" : `${a.renewalRate}%`} note={a.endedTerms ? `${a.renewedTerms} of ${a.endedTerms} years that ended were renewed` : "No AMC year has ended yet"} />
        <Stat label="AMCs cancelled" value={a.cancelled} />
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">AMC money</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Expected (next 12 months)" value={formatMoney(a.expectedMinor)} note={`${a.expectedCount} AMC renewal${a.expectedCount === 1 ? "" : "s"} not yet paid. Not guaranteed.`} />
        <Stat label="Invoiced" value={formatMoney(a.invoicedMinor)} note={`${a.invoicedCount} AMC invoice${a.invoicedCount === 1 ? "" : "s"} issued, with tax`} />
        <Stat label="Collected" value={formatMoney(a.collectedMinor)} note="Confirmed payments, less refunds" dark />
        <Stat label="Outstanding" value={formatMoney(a.outstandingMinor)} note="Issued AMC invoices not yet paid" />
        <Stat label="Current yearly value" value={formatMoney(a.runRateMinor)} note="Fees of the AMC years running today, before tax" />
        <Stat label="Paid quoted updates" value={formatMoney(a.quotedMinor)} note="Collected for major updates quoted from requests" />
      </div>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Update requests</h2>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Received" value={a.received} href="/admin/care/requests?view=all" />
        <Stat label="Completed" value={a.completed} />
        <Stat label="Complimentary updates used" value={a.used} />
        <Stat label="Major updates quoted" value={a.majors} />
      </div>
    </>
  );
}
