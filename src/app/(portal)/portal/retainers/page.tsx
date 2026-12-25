import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnRetainers } from "@/portal/server/retainers/service";
import { frequencyLabel, retainerServiceLabel, retainerStatusLabel, retainerStatusTone } from "@/portal/server/deliverables/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Monthly services" };

export default async function PortalRetainers() {
  const me = await requireClient();
  const rows = await listOwnRetainers(me);
  return (
    <>
      <p className="eyebrow">Ongoing work</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Monthly services</h1>
      <p className="mt-2 text-slate">What each service includes, how much has been used this period, and its invoices.</p>
      {rows.length ? (
        <ul className="mt-8 grid gap-3">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/portal/retainers/${r.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto_auto] sm:items-center sm:gap-6">
                <span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wider text-slate">{retainerServiceLabel[r.service] ?? r.service}</span><span className="mt-1 block break-words text-lg font-semibold">{r.title}</span>{r.endDate ? <span className="block text-sm text-slate">Until {formatDate(r.endDate)}</span> : null}</span>
                <span className="sm:text-right"><span className="block font-semibold">{formatMoney(r.amountMinor, r.currency)}</span><span className="text-sm text-slate">{frequencyLabel[r.frequency]}, plus GST if any</span></span>
                <span className="sm:justify-self-end"><StatusBadge status={retainerStatusTone[r.status]!} label={retainerStatusLabel[r.status]} /></span>
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="card mt-8"><EmptyState title="No monthly services" body="If you have an ongoing service with us, such as monthly video editing or website maintenance, it appears here." /></div>}
    </>
  );
}
