import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnOffers } from "@/portal/server/offers/service";
import { offerKindLabel, offerStatusLabel } from "@/portal/server/offers/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Proposals and quotations" };

export default async function PortalOffers() {
  const me = await requireClient();
  const offers = await listOwnOffers(me);
  const waiting = offers.filter((o) => o.status === "SENT" || o.status === "VIEWED");
  return (
    <>
      <p className="eyebrow">Proposals</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Proposals and quotations</h1>
      <p className="mt-2 text-slate">{waiting.length ? `${waiting.length} waiting for your review.` : "Everything we have sent you, with what was agreed."}</p>
      {offers.length ? (
        <ul className="mt-8 grid gap-3">
          {offers.map((o) => (
            <li key={o.id}>
              <Link href={`/portal/offers/${o.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                <span className="min-w-0">
                  <span className="block text-xs font-bold uppercase tracking-wider text-slate">{offerKindLabel[o.kind]} · {o.reference}</span>
                  <span className="mt-1 block break-words text-lg font-semibold">{o.title}</span>
                  {o.latest ? <span className="block text-sm text-slate">{formatMoney(o.latest.oneTimeTotalMinor)}{o.latest.monthlyTotalMinor > 0n ? ` + ${formatMoney(o.latest.monthlyTotalMinor)} a month` : ""} · valid until {formatDate(o.latest.validUntil)}</span> : null}
                </span>
                <span className="flex items-center gap-3 sm:justify-self-end">
                  {o.status === "SENT" || o.status === "VIEWED" ? <span className="badge bg-orange text-white">Review</span> : <StatusBadge status={o.status} label={offerStatusLabel[o.status]} />}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="card mt-8"><EmptyState title="Nothing to review yet" body="When we send you a proposal or quotation it appears here, and you can accept it, decline it or ask for changes." /></div>
      )}
    </>
  );
}
