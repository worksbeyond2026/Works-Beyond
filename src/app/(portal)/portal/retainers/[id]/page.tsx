import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnRetainer } from "@/portal/server/retainers/service";
import { AppError } from "@/portal/server/errors";
import { formatMoney } from "@/portal/server/money";
import { frequencyLabel, retainerServiceLabel, retainerStatusLabel, retainerStatusTone } from "@/portal/server/deliverables/types";
import { Stat, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Monthly service" };
const DAY = 86_400_000;

export default async function PortalRetainer({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  let r;
  try { r = await getOwnRetainer(me, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const issued = r.periods.filter((p) => p.invoice?.number);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/retainers" className="hover:text-ink">Monthly services</Link> <span aria-hidden>/</span> {r.reference}</nav>
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{r.reference} · {retainerServiceLabel[r.service] ?? r.service}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{r.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3"><StatusBadge status={retainerStatusTone[r.status]!} label={retainerStatusLabel[r.status]} /><span className="font-semibold">{formatMoney(r.amountMinor, r.currency)} <span className="font-normal text-mist">{frequencyLabel[r.frequency]!.toLowerCase()}, plus GST if any</span></span></div>
      </header>
      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <Stat label="This period" value={r.period ? `${r.used}${r.unitsIncluded ? ` of ${r.unitsIncluded}` : ""} ${r.unitLabel ?? "delivered"}` : "Not started"} note={r.period ? `${formatDate(r.period.periodStart)} to ${formatDate(new Date(r.period.periodEnd.getTime() - DAY))}` : undefined} dark />
        <Stat label="Started" value={formatDate(r.startDate)} />
        <Stat label="Runs" value={r.endDate ? `Until ${formatDate(r.endDate)}` : "Until cancelled"} note={r.status === "CANCELLED" && r.cancelReason ? `Ended: ${r.cancelReason}` : undefined} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          {r.scope ? <section className="card p-6 md:p-8"><h2 className="text-xl font-semibold">What is included</h2><p className="mt-3 whitespace-pre-wrap">{r.scope}</p></section> : null}
          <section className="card p-6 md:p-8">
            <h2 className="text-xl font-semibold">Work delivered</h2>
            {r.usage.length ? <ul className="mt-4 grid gap-2">{r.usage.map((u) => <li key={u.id} className="flex items-start justify-between gap-4 rounded-2xl bg-panel p-4 text-[.95rem]"><span className="min-w-0"><span className="block font-medium">{u.description}</span><span className="text-sm text-slate">{formatDate(u.usedOn)}</span></span><span className="shrink-0 font-semibold">{u.units > 0 ? "+" : ""}{u.units}</span></li>)}</ul> : <p className="mt-3 text-slate">Nothing recorded yet.</p>}
          </section>
        </div>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Invoices</h2>
            {issued.length ? <ul className="mt-3 grid gap-2">{issued.map((p) => <li key={p.id}><Link href={`/portal/invoices/${p.invoice!.id}`} className="block rounded-2xl bg-panel p-3 text-sm hover:bg-[#f1f1f3]"><span className="block font-semibold">{p.invoice!.number}</span><span className="text-slate">{formatDate(p.periodStart)} to {formatDate(new Date(p.periodEnd.getTime() - DAY))}</span></Link></li>)}</ul> : <p className="mt-3 text-sm text-slate">Invoices appear here once issued.</p>}
          </section>
          {r.agreement ? <section className="card p-6"><h2 className="text-lg font-semibold">Agreement</h2><p className="mt-3 text-sm">{r.agreement.title}</p><Link href="/portal/documents" className="mt-2 inline-block text-sm font-semibold text-ember hover:underline">Open your documents</Link></section> : null}
        </aside>
      </div>
    </>
  );
}
