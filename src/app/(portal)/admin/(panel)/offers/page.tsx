import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listOffers } from "@/portal/server/offers/service";
import { offerKindLabel, offerStatusLabel } from "@/portal/server/offers/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, PageHead, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Proposals and quotations" };
const kinds = [["", "All"], ["PROPOSAL", "Proposals"], ["QUOTATION", "Quotations"]] as const;
const statuses = ["DRAFT", "SENT", "VIEWED", "ACCEPTED", "REJECTED", "EXPIRED", "WITHDRAWN"] as const;

export default async function OffersPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const kind = sp.kind === "PROPOSAL" || sp.kind === "QUOTATION" ? sp.kind : undefined;
  const status = statuses.find((s) => s === sp.status);
  const { rows, total, page, pages } = await listOffers(admin, { kind, status, q: sp.q || undefined, page: sp.page });
  const qs = (p: Record<string, string | number | undefined>) => {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries({ kind, status, q: sp.q, ...p })) if (v) u.set(k, String(v));
    return `/admin/offers${u.size ? `?${u}` : ""}`;
  };
  return (
    <>
      <PageHead eyebrow="Sales" title="Proposals and quotations" intro={`${total} ${total === 1 ? "record" : "records"}. Totals are calculated on the server and frozen when sent.`}
        actions={<div className="flex flex-wrap gap-2"><Link href="/admin/offers/new?kind=PROPOSAL" className="btn btn-light">New proposal</Link><Link href="/admin/offers/new?kind=QUOTATION" className="btn btn-orange">New quotation</Link></div>} />
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="flex flex-wrap gap-2" role="tablist" aria-label="Kind">
          {kinds.map(([k, l]) => <Link key={l} href={qs({ kind: k || undefined, page: undefined })} role="tab" aria-selected={(kind ?? "") === k} className={`btn btn-sm ${(kind ?? "") === k ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
        </div>
        <form className="flex flex-wrap gap-2" action="/admin/offers">
          {kind ? <input type="hidden" name="kind" value={kind} /> : null}
          <label htmlFor="status" className="sr-only">Status</label>
          <select id="status" name="status" defaultValue={status ?? ""} className="input !w-auto">
            <option value="">Open and closed</option>
            {statuses.map((s) => <option key={s} value={s}>{offerStatusLabel[s]}</option>)}
          </select>
          <label htmlFor="q" className="sr-only">Search</label>
          <input id="q" name="q" defaultValue={sp.q ?? ""} placeholder="Search title, client or reference" className="input !w-64" maxLength={100} />
          <button className="btn btn-dark btn-sm">Filter</button>
        </form>
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((o) => {
            const v = o.versions[0];
            return (
              <li key={o.id}>
                <Link href={`/admin/offers/${o.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[1fr_auto_auto] md:items-center md:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{o.reference} · {offerKindLabel[o.kind]}</span>
                    <span className="mt-1 block truncate text-lg font-semibold">{o.title}</span>
                    <span className="block text-sm text-slate">{o.client.companyName} · {o.sentVersion ? `v${o.sentVersion}, valid until ${formatDate(o.validUntil)}` : `updated ${formatDate(o.updatedAt)}`}{o.draftChanged && o.sentVersion && o.status !== "ACCEPTED" ? " · unsent changes" : ""}</span>
                  </span>
                  <span className="text-lg font-semibold md:text-right">{v ? formatMoney(v.oneTimeTotalMinor) : <span className="text-sm font-normal text-slate">Not sent</span>}{v && v.monthlyTotalMinor > 0n ? <span className="block text-sm font-normal text-slate">+ {formatMoney(v.monthlyTotalMinor)} a month</span> : null}</span>
                  <span className="md:justify-self-end"><StatusBadge status={o.status} label={offerStatusLabel[o.status]} /></span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title="Nothing here yet" body="Create a proposal for narrative scope and pricing, or a quotation for itemised pricing. Clients review and accept them in their portal." action={<Link href="/admin/offers/new?kind=QUOTATION" className="btn btn-dark">New quotation</Link>} /></div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={qs({ page: page - 1 })} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages}</span>
          {page < pages ? <Link href={qs({ page: page + 1 })} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
