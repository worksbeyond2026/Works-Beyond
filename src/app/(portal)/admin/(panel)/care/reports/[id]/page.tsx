import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { getReport } from "@/portal/server/care/maintenance";
import { reportKindLabel } from "@/portal/server/care/types";
import { renderMarkup } from "@/portal/server/documents/markup";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, SimpleForm } from "@/portal/components/delivery/Forms";
import { publishReportAction, updateReportAction } from "../../actions";

export const metadata: Metadata = { title: "Care report" };
const DONE: Record<string, string> = { created: "Draft created from the recorded work and checks. Add a summary, then publish.", saved: "Saved.", published: "Published. The PDF is being prepared. Once it is ready, send it to the client by link from their page." };

export default async function ReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let r;
  try { r = await getReport(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const draft = r.status === "DRAFT";
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/care/reports" className="hover:text-ink">Care reports</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div><p className="eyebrow">{r.reference} · {reportKindLabel[r.kind]}</p><h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold leading-[1.05]"><Link href={`/admin/clients/${r.client.id}`} className="hover:text-ember">{r.client.companyName}</Link></h1><p className="mt-2 text-slate">{formatDate(r.periodStart)} to {formatDate(r.periodEnd)}</p></div>
        <StatusBadge status={draft ? "DRAFT" : "SENT"} label={draft ? "Draft" : `Published ${r.publishedAt ? formatDate(r.publishedAt) : ""}`} />
      </div>
      <div className="grid gap-6 xl:grid-cols-[1fr_24rem]">
        <section className="card min-w-0 p-6 md:p-10"><div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(r.markup) }} /></section>
        <aside className="grid content-start gap-6">
          {draft ? (
            <>
              <section className="card p-6">
                <h2 className="text-lg font-semibold">Your words</h2>
                <div className="mt-4"><SimpleForm idPrefix="rp" action={updateReportAction.bind(null, r.id)} submit="Save" fields={[
                  { name: "summary", label: "Summary", type: "textarea", rows: 5, value: r.summary ?? "", maxLength: 4000 },
                  { name: "recommendations", label: "Recommendations", type: "textarea", rows: 4, value: r.recommendations ?? "", maxLength: 4000 },
                  { name: "refresh", label: "Also refresh the figures from the latest records", type: "checkbox" },
                ]} /></div>
              </section>
              <section className="card p-6">
                <h2 className="text-lg font-semibold">Publish</h2>
                <p className="mt-2 text-sm text-slate">Publishing freezes the report, files it with the client&apos;s documents and makes the PDF.</p>
                <div className="mt-4 grid gap-3">
                  <OpButton action={publishReportAction.bind(null, r.id, true)} tone="btn-orange" label="Publish and tell the client" confirmText="Publish this report? It cannot be changed afterwards." />
                  <OpButton action={publishReportAction.bind(null, r.id, false)} label="Publish quietly" confirmText="Publish without emailing the client?" />
                </div>
              </section>
            </>
          ) : r.document ? (
            <section className="card p-6"><h2 className="text-lg font-semibold">Document</h2><Link href={`/admin/documents/${r.document.id}`} className="mt-3 inline-block text-ember hover:underline">Open the document and PDF</Link></section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
