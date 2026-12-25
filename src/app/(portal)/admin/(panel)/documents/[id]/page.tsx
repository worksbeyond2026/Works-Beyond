import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getDocumentForAdmin } from "@/portal/server/documents/service";
import { renderMarkup } from "@/portal/server/documents/markup";
import { commonVariables, documentTypeLabel, meetingVariables } from "@/portal/server/documents/types";
import { AppError } from "@/portal/server/errors";
import { ACTION_LABEL, StatusBadge, formatDate } from "@/portal/components/ui";
import { saveDocumentAction } from "../actions";
import { requestStatusLabel } from "@/portal/server/signatures/shared";
import { DocumentOps, EditDocumentForm, RefreshWhilePending, RetryRender } from "../DocumentForms";

export const metadata: Metadata = { title: "Document" };

const kb = (n: number) => (n < 1024 * 1024 ? `${Math.max(1, Math.round(n / 1024))} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`);

export default async function DocumentPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; created?: string; saved?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getDocumentForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { document: d, timeline } = data;
  const latest = d.versions[0]!;
  const archived = d.status === "ARCHIVED";
  const editing = sp.tab === "edit" && !archived;
  const labels = new Map([...commonVariables, ...meetingVariables]);
  const missing = (((latest.data ?? {}) as { missing?: string[] }).missing ?? []).map((k) => (labels.get(k) ?? k).toLowerCase());
  const rendering = d.versions.some((v) => v.pdfStatus === "PENDING" || v.pdfStatus === "RENDERING");
  const shareLabel = d.sharedVersion === null ? "Share with the client" : d.sharedVersion === latest.version ? `Version ${latest.version} is shared` : `Share version ${latest.version}`;
  const canShare = latest.pdfStatus === "READY" && d.sharedVersion !== latest.version;

  return (
    <>
      <RefreshWhilePending pending={rendering} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/documents" className="hover:text-ink">Documents</Link> <span aria-hidden>/</span> {d.reference}</nav>
      {sp.created ? <p role="status" className="alert alert-success mb-5">Draft {d.reference} created. Check the text, then share it with the client.</p> : null}
      {sp.saved ? <p role="status" className="alert alert-success mb-5">Saved as version {latest.version}. The earlier version and its PDF are kept.</p> : null}

      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{d.reference} · {documentTypeLabel[d.type]}</p>
            <h1 className="mt-2 break-words text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{d.title}</h1>
            <p className="mt-3 text-mist">
              <Link href={`/admin/clients/${d.client.id}`} className="font-semibold text-white hover:text-orange">{d.client.companyName}</Link>
              {d.project ? <> · <Link href={`/admin/projects/${d.project.id}`} className="hover:text-white">{d.project.name}</Link></> : null}
              {d.meeting ? <> · <Link href={`/admin/meetings/${d.meeting.id}`} className="hover:text-white">{d.meeting.reference}</Link></> : null}
            </p>
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={d.status} label={d.status === "ISSUED" ? "Shared" : undefined} />
            <p className="text-sm text-mist">Version {latest.version}{d.sharedVersion ? ` · client sees v${d.sharedVersion}` : " · not shared yet"}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Document views">
            <Link href={`/admin/documents/${d.id}`} role="tab" aria-selected={!editing} className={`btn btn-sm ${!editing ? "btn-dark" : "btn-light"}`}>Preview</Link>
            {!archived ? <Link href={`/admin/documents/${d.id}?tab=edit`} role="tab" aria-selected={editing} className={`btn btn-sm ${editing ? "btn-dark" : "btn-light"}`}>Edit text</Link> : null}
          </div>
          {missing.length && !editing ? (
            <p className="alert alert-info"><span className="font-semibold">Some details were not on record</span> and show as &ldquo;Not recorded&rdquo;: {missing.join("; ")}. Edit the text or add the details, then save a new version.</p>
          ) : null}
          <section className="card p-6 md:p-10" aria-label="Document preview">
            {editing ? (
              <EditDocumentForm action={saveDocumentAction.bind(null, d.id)} body={latest.body} />
            ) : (
              <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(latest.body) }} />
            )}
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="sh-h">
            <h2 id="sh-h" className="text-lg font-semibold">Client access</h2>
            <p className="mt-2 text-sm text-slate">{d.sharedVersion ? `Shared ${d.status === "ISSUED" ? "" : "earlier "}as version ${d.sharedVersion}. Later versions stay internal until you share them.` : "The client cannot see this until you share it. They get an email when you do."}</p>
            {latest.pdfStatus !== "READY" && !archived ? <p className="hint mt-2">Sharing unlocks when the PDF for version {latest.version} is ready.</p> : null}
            <DocumentOps id={d.id} canShare={canShare} shareLabel={shareLabel} archived={archived} />
          </section>

          {!d.offer ? (
            <section className="card p-6" aria-labelledby="sig-h">
              <h2 id="sig-h" className="text-lg font-semibold">Signatures</h2>
              {d.signatureRequests.length ? (
                <ul className="mt-3 grid gap-2 text-sm">
                  {d.signatureRequests.map((r) => <li key={r.id}><Link href={`/admin/signatures/${r.id}`} className="flex items-center justify-between gap-2 rounded-xl bg-panel px-3 py-2 font-semibold hover:text-orange"><span>{r.reference}</span><span className="text-slate">{requestStatusLabel[r.status]}</span></Link></li>)}
                </ul>
              ) : <p className="mt-2 text-sm text-slate">Ask the client to sign this version in their portal.</p>}
              {!archived && d.status === "ISSUED" && d.sharedVersion === latest.version && latest.pdfStatus === "READY" && !d.signatureRequests.some((r) => r.status === "PENDING" || r.status === "COMPLETED")
                ? <Link href={`/admin/signatures/new?documentId=${d.id}`} className="btn btn-orange btn-sm mt-3 w-full">Request signatures</Link>
                : d.signatureRequests.some((r) => r.status === "PENDING" || r.status === "COMPLETED") ? <p className="hint mt-3">Locked while out for signature or signed.</p> : <p className="hint mt-3">Share the latest version first.</p>}
            </section>
          ) : null}

          <section className="card p-6" aria-labelledby="v-h">
            <h2 id="v-h" className="text-lg font-semibold">Versions</h2>
            <ol className="mt-4 grid gap-3">
              {d.versions.map((v) => (
                <li key={v.id} className="rounded-2xl bg-panel p-4">
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold">Version {v.version}{v.version === d.sharedVersion ? <span className="ml-2 text-xs font-bold uppercase tracking-wider text-success">Shared</span> : null}</p>
                    {v.pdfStatus !== "READY" ? <StatusBadge status={v.pdfStatus} label={v.pdfStatus === "FAILED" ? "PDF failed" : "Making PDF"} /> : null}
                  </div>
                  <p className="mt-1 text-xs text-slate">{formatDate(v.createdAt, true)}{v.templateVersion ? ` · ${v.templateVersion.template.name} v${v.templateVersion.version}` : ""}{v.pageCount ? ` · ${v.pageCount} page${v.pageCount === 1 ? "" : "s"}` : ""}{v.file ? ` · ${kb(v.file.sizeBytes)}` : ""}</p>
                  {v.pdfStatus === "READY" ? <a href={`/api/documents/${v.id}/pdf`} className="btn btn-dark btn-sm mt-3">Download PDF</a> : null}
                  {v.pdfStatus === "FAILED" ? <div className="mt-3 grid gap-2"><p className="text-xs text-danger">{v.pdfError}</p><div><RetryRender id={d.id} versionId={v.id} /></div></div> : null}
                  {v.file ? <p className="mt-2 break-all font-mono text-[.7rem] text-mist" title="SHA-256 fingerprint of the PDF">SHA-256 {(v.file.sha256 ?? "").slice(0, 24)}…</p> : null}
                </li>
              ))}
            </ol>
          </section>

          <section className="card p-6" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-lg font-semibold">Activity</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => {
                const v = (t.details ?? {}) as { version?: number };
                return (
                  <li key={String(t.id)} className="relative">
                    <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                    <p className="text-[.95rem] font-medium">{ACTION_LABEL[t.action] ?? t.action}{v.version ? ` (v${v.version})` : ""}</p>
                    <p className="text-xs text-slate">{formatDate(t.at, true)}</p>
                  </li>
                );
              })}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
