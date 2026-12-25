import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnDeliverables } from "@/portal/server/deliverables/service";
import { listOwnChanges, type ChangeSnapshot } from "@/portal/server/deliverables/changes";
import { changeStatusLabel, changeStatusTone, deliverableKindLabel, deliverableStatusLabel, deliverableStatusTone } from "@/portal/server/deliverables/types";
import { formatMoney } from "@/portal/server/money";
import { EmptyState, StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Deliverables" };

export default async function PortalDeliverables() {
  const me = await requireClient();
  const [rows, changes] = await Promise.all([listOwnDeliverables(me), listOwnChanges(me)]);
  const waiting = rows.filter((r) => r.status === "IN_REVIEW").length;
  const pendingChanges = changes.filter((c) => c.status === "SENT");
  return (
    <>
      <p className="eyebrow">Your work</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Deliverables</h1>
      <p className="mt-2 text-slate">{waiting ? `${waiting} waiting for your review.` : "Everything we send for review appears here, with each version and your feedback."}</p>

      {pendingChanges.length ? (
        <section className="mt-8" aria-labelledby="pc-h">
          <h2 id="pc-h" className="text-lg font-semibold">Changes waiting for your approval</h2>
          <ul className="mt-3 grid gap-3">
            {pendingChanges.map((c) => {
              const s = c.snapshot as unknown as ChangeSnapshot;
              return <li key={c.id}><Link href={`/portal/changes/${c.id}`} className="card grid gap-2 border-2 border-orange p-5 sm:grid-cols-[1fr_auto] sm:items-center"><span className="min-w-0"><span className="block text-xs font-bold uppercase tracking-wider text-slate">{c.reference} · {c.project.name}</span><span className="mt-1 block break-words text-lg font-semibold">{c.title}</span></span><span className="font-semibold sm:text-right">{formatMoney(BigInt(s.totalMinor), c.currency)}<span className="block text-sm font-normal text-ember">Review</span></span></Link></li>;
            })}
          </ul>
        </section>
      ) : null}

      {rows.length ? (
        <ul className="mt-8 grid gap-3">
          {rows.map((d) => {
            const v = d.versions[0];
            return (
              <li key={d.id}>
                <Link href={`/portal/deliverables/${d.id}`} className="card grid gap-3 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold uppercase tracking-wider text-slate">{deliverableKindLabel[d.kind]} · {d.project.name}</span>
                    <span className="mt-1 block break-words text-lg font-semibold">{d.title}</span>
                    <span className="block text-sm text-slate">{v ? `Version ${v.version}${v.submittedAt ? `, sent ${formatDate(v.submittedAt)}` : ""}` : ""}</span>
                  </span>
                  <span className="sm:justify-self-end">{d.status === "IN_REVIEW" ? <span className="badge bg-orange text-white">Review</span> : <StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} />}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : <div className="card mt-8"><EmptyState title="Nothing to review yet" body="When we send designs, videos, documents or website previews for your review, they appear here. You can approve them, ask for changes or leave comments." /></div>}

      {changes.filter((c) => c.status !== "SENT").length ? (
        <section className="mt-10" aria-labelledby="ch-h">
          <h2 id="ch-h" className="text-lg font-semibold">Past change requests</h2>
          <ul className="mt-3 grid gap-2">
            {changes.filter((c) => c.status !== "SENT").map((c) => <li key={c.id}><Link href={`/portal/changes/${c.id}`} className="card flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"><span className="min-w-0"><span className="block truncate font-semibold">{c.title}</span><span className="text-sm text-slate">{c.reference}</span></span><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></Link></li>)}
          </ul>
        </section>
      ) : null}
    </>
  );
}
