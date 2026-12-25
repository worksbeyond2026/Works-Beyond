import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { db } from "@/portal/server/db";
import { getOwnOffer } from "@/portal/server/offers/service";
import { offerKindLabel, offerStatusLabel } from "@/portal/server/offers/types";
import { renderMarkup } from "@/portal/server/documents/markup";
import { formatMoney } from "@/portal/server/money";
import { AppError } from "@/portal/server/errors";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { feedbackAction, respondAction } from "../actions";
import { FeedbackForm, ResponseForms } from "./ResponseForms";

export const metadata: Metadata = { title: "Review" };

export default async function PortalOffer({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  let o;
  try {
    o = await getOwnOffer(me, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const v = o.current;
  const s = v.snapshot;
  const kind = offerKindLabel[o.kind];
  const contact = await db.clientContact.findFirst({ where: { userId: me.userId, clientId: me.clientId }, select: { name: true, designation: true } });
  const total = `${formatMoney(BigInt(s.oneTime.totalMinor), s.currency)}${BigInt(s.monthly.totalMinor) > 0n ? ` + ${formatMoney(BigInt(s.monthly.totalMinor), s.currency)} a month` : ""}`;
  const resp = v.response as { fullName?: string; designation?: string | null; contactName?: string; at?: string; reason?: string | null } | null;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/offers" className="hover:text-ink">Proposals and quotations</Link> <span aria-hidden>/</span> {o.reference}</nav>
      <div className="grid gap-6 xl:grid-cols-[1fr_22rem]">
        <article className="card min-w-0 p-6 md:p-10">
          <div className="mb-8 flex flex-wrap items-center gap-3 border-b border-line pb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-slate">{kind} · {o.reference} · version {v.version}</span>
            <StatusBadge status={v.status === "SUPERSEDED" ? "ARCHIVED" : v.status} label={v.expired && (v.status === "SENT" || v.status === "VIEWED") ? "Expired" : offerStatusLabel[v.status]} />
          </div>
          <h1 className="mb-6 break-words text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{s.title}</h1>
          <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(v.markup) }} />
        </article>
        <aside className="grid content-start gap-6">
          <section className="card-dark p-6" aria-labelledby="dec-h">
            <p className="eyebrow">Total</p>
            <p className="mt-2 text-3xl font-semibold">{formatMoney(BigInt(s.oneTime.totalMinor), s.currency)}</p>
            {BigInt(s.monthly.totalMinor) > 0n ? <p className="text-mist">+ {formatMoney(BigInt(s.monthly.totalMinor), s.currency)} a month</p> : null}
            <p className="mt-2 text-sm text-mist">{s.taxMode === "NONE" ? "No tax added" : "Including GST"} · valid until {formatDate(v.validUntil)}</p>
            <h2 id="dec-h" className="sr-only">Your decision</h2>
            <div className="mt-5">
              {v.status === "ACCEPTED" && resp ? (
                <p className="rounded-2xl bg-white/[.08] p-4 text-sm">Accepted by <strong>{resp.fullName}</strong>{resp.designation ? `, ${resp.designation}` : ""} on {resp.at ? formatDate(resp.at, true) : ""}. Thank you.</p>
              ) : v.status === "REJECTED" ? (
                <p className="rounded-2xl bg-white/[.08] p-4 text-sm">Declined by {resp?.contactName} on {resp?.at ? formatDate(resp.at, true) : ""}. We may send you an updated version.</p>
              ) : v.canRespond ? (
                <ResponseForms respond={respondAction.bind(null, o.id)} version={v.version} contentHash={v.contentHash} kind={kind} defaultName={contact?.name ?? ""} defaultDesignation={contact?.designation ?? ""} total={total} />
              ) : (
                <p className="rounded-2xl bg-white/[.08] p-4 text-sm">{v.expired ? "This has passed its validity date. Ask us below and we will send an updated version." : "This version can no longer be answered."}</p>
              )}
            </div>
          </section>
          {v.documentVersion?.pdfStatus === "READY" ? (
            <section className="card flex items-center justify-between gap-3 p-5">
              <span className="text-sm font-semibold">PDF copy</span>
              <span className="flex gap-2">
                <a href={`/api/documents/${v.documentVersion.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light btn-sm">View</a>
                <a href={`/api/documents/${v.documentVersion.id}/pdf`} className="btn btn-dark btn-sm">Download</a>
              </span>
            </section>
          ) : null}
          <section className="card p-6" aria-labelledby="q-h">
            <h2 id="q-h" className="text-lg font-semibold">Questions and changes</h2>
            {o.feedback.length ? (
              <ul className="mt-4 grid gap-3">
                {o.feedback.map((f) => (
                  <li key={f.id} className={`rounded-2xl p-4 text-sm ${f.fromClient ? "bg-panel" : "bg-[#fff8f3]"}`}>
                    <p className="font-semibold">{f.fromClient ? f.authorName : `${f.authorName}, Works Beyond`}</p>
                    <p className="mt-1 whitespace-pre-wrap">{f.body}</p>
                    <p className="mt-1 text-xs text-slate">{formatDate(f.createdAt, true)}</p>
                  </li>
                ))}
              </ul>
            ) : <p className="mt-2 text-sm text-slate">Not quite right? Tell us what to change and we will send an updated version.</p>}
            {o.status !== "ACCEPTED" ? <FeedbackForm action={feedbackAction.bind(null, o.id)} /> : null}
          </section>
        </aside>
      </div>
    </>
  );
}
