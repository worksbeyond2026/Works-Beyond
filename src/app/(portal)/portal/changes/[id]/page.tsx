import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnChange } from "@/portal/server/deliverables/changes";
import { AppError } from "@/portal/server/errors";
import { db } from "@/portal/server/db";
import { formatMoney } from "@/portal/server/money";
import { changeStatusLabel, changeStatusTone } from "@/portal/server/deliverables/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { ChangeDecision } from "@/portal/components/delivery/Decide";
import { decideChangeAction } from "../../delivery-actions";

export const metadata: Metadata = { title: "Change request" };

export default async function PortalChange({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  const { done } = await searchParams;
  let c;
  try { c = await getOwnChange(me, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const s = c.snapshot;
  const company = await db.client.findUniqueOrThrow({ where: { id: me.clientId }, select: { companyName: true } });
  const total = formatMoney(BigInt(s.totalMinor), s.currency)!;
  const pdf = c.document?.versions[0];
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/deliverables" className="hover:text-ink">Deliverables</Link> <span aria-hidden>/</span> {c.reference}</nav>
      {done === "accepted" ? <p role="status" className="alert alert-success mb-5">Approved. We have updated the project plan and will send the invoice for this change.</p> : done === "declined" ? <p role="status" className="alert alert-success mb-5">Declined. The project continues as agreed.</p> : null}
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{c.reference} · change to {c.project.name}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{c.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3"><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /><span className="text-lg font-semibold">{total}</span></div>
      </header>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <section className="card min-w-0 p-6 md:p-8">
          <h2 className="text-xl font-semibold">What changes</h2>
          <p className="mt-3 whitespace-pre-wrap">{s.description}</p>
          {s.reason ? <><h3 className="mt-6 font-semibold">Why</h3><p className="mt-2 whitespace-pre-wrap text-slate">{s.reason}</p></> : null}
          <dl className="mt-6 grid gap-2 rounded-2xl bg-panel p-5 text-[.95rem]">
            <div className="flex justify-between gap-4"><dt>Additional work</dt><dd>{formatMoney(BigInt(s.amountMinor), s.currency)}</dd></div>
            {s.tax.map((t) => <div key={t.label} className="flex justify-between gap-4"><dt>{t.label}</dt><dd>{formatMoney(BigInt(t.amountMinor), s.currency)}</dd></div>)}
            <div className="flex justify-between gap-4 border-t border-line pt-2 font-semibold"><dt>Total</dt><dd>{total}</dd></div>
            <div className="flex justify-between gap-4 text-slate"><dt>Timeline</dt><dd className="text-right">{s.extraDays ? `${Math.abs(s.extraDays)} days ${s.extraDays > 0 ? "later" : "earlier"}${s.project.newDueDate ? `, new target ${formatDate(s.project.newDueDate)}` : ""}` : "No change"}</dd></div>
          </dl>
          {c.status === "SENT" ? (
            <div className="mt-6 border-t border-line pt-6">
              <h3 className="text-lg font-semibold">Your decision</h3>
              <p className="mt-1 text-sm text-slate">Nothing changes unless you approve. If you decline, the project continues as agreed.</p>
              <div className="mt-4"><ChangeDecision action={decideChangeAction.bind(null, c.id)} contentHash={c.contentHash!} total={total} companyName={company.companyName} /></div>
            </div>
          ) : c.decidedAt ? <p className="mt-6 text-[.95rem]">{changeStatusLabel[c.status]} by {c.decidedByName} on {formatDate(c.decidedAt, true)}.</p> : c.status === "WITHDRAWN" ? <p className="mt-6 text-slate">We withdrew this change request. Nothing changes.</p> : null}
        </section>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Document</h2>
            <p className="mt-2 text-sm text-slate">Sent on {formatDate(s.sentOn)}. A copy is kept in your documents.</p>
            {pdf?.pdfStatus === "READY" ? <a href={`/api/documents/${pdf.id}/pdf`} className="btn btn-light btn-sm mt-4">Download PDF</a> : <p className="hint">The PDF is being prepared.</p>}
          </section>
        </aside>
      </div>
    </>
  );
}
