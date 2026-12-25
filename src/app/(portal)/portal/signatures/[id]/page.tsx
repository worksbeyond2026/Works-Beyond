import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getSigningSession } from "@/portal/server/signatures/service";
import { renderMarkup } from "@/portal/server/documents/markup";
import { AppError } from "@/portal/server/errors";
import { formatDate } from "@/portal/components/ui";
import { SigningPanel } from "@/portal/components/signing/SigningPanel";
import { DeclineForm, RefreshWhile } from "@/portal/components/signing/SigningBits";
import { declineAction, signAction, startSigningAction } from "@/app/(portal)/signing-actions";

export const metadata: Metadata = { title: "Sign" };

export default async function PortalSign({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  let s;
  try {
    s = await getSigningSession(me, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { request: r, document: d, signatory: me2 } = s;
  const canSign = r.status === "PENDING" && me2.status === "PENDING";
  return (
    <>
      <RefreshWhile when={r.status === "COMPLETED" && r.pdfStatus !== "READY" && r.pdfStatus !== "FAILED"} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/signatures" className="hover:text-ink">Signatures</Link> <span aria-hidden>/</span> {r.reference}</nav>
      <div className="grid gap-6 xl:grid-cols-[1fr_26rem]">
        <article className="card min-w-0 p-6 md:p-10" aria-labelledby="doc-h">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-slate">{d.label} · {d.reference} · version {d.version}{d.pageCount ? ` · ${d.pageCount} page${d.pageCount === 1 ? "" : "s"}` : ""}</span>
            <a href={`/api/documents/${d.versionId}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light btn-sm">Open the PDF</a>
          </div>
          <h1 id="doc-h" className="mb-6 break-words text-[clamp(1.7rem,3vw,2.4rem)] font-semibold leading-tight">{d.title}</h1>
          <div className="doc-prose" dangerouslySetInnerHTML={{ __html: renderMarkup(d.body) }} />
        </article>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="sign-h">
            <h2 id="sign-h" className="text-xl font-semibold">{canSign ? "Sign this document" : r.status === "COMPLETED" ? "Signed by everyone" : me2.status === "SIGNED" ? "You have signed" : me2.status === "DECLINED" ? "Declined" : "Signing closed"}</h2>
            {r.message && canSign ? <p className="mt-2 whitespace-pre-wrap text-sm text-slate">{r.message}</p> : null}
            {r.dueDate && canSign ? <p className="mt-2 text-sm text-slate">Please sign by {formatDate(r.dueDate)}.</p> : null}
            <div className="mt-5">
              {canSign ? (
                <>
                  <SigningPanel start={startSigningAction.bind(null, r.id)} sign={signAction.bind(null, r.id)} defaultName={me2.name} defaultDesignation={me2.designation ?? ""}
                    askEffectiveDate={r.askEffectiveDate} consentText={s.consent.text} consentVersion={s.consent.version} documentLabel={d.label} />
                  <div className="mt-5 border-t border-line pt-4"><DeclineForm action={declineAction.bind(null, r.id)} /></div>
                </>
              ) : r.status === "COMPLETED" ? (
                r.pdfStatus === "READY"
                  ? <div className="grid gap-2"><a href={`/api/signatures/${r.id}/pdf`} className="btn btn-orange">Download the signed copy</a><a href={`/api/signatures/${r.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light">View it</a></div>
                  : <p className="text-sm text-slate">Preparing the signed copy with its signature certificate. This takes a few seconds.</p>
              ) : me2.status === "SIGNED" ? (
                <p className="text-sm text-slate">Thank you. Signed on {me2.record ? formatDate(me2.record.signedAt, true) : ""}. We will email you when everyone has signed.</p>
              ) : me2.status === "DECLINED" ? (
                <p className="text-sm text-slate">You declined to sign this. We have been told and will be in touch with an updated version.</p>
              ) : r.status === "CANCELLED" ? (
                <p className="text-sm text-slate">This request was cancelled{r.cancelReason ? `: ${r.cancelReason}` : "."}</p>
              ) : (
                <p className="text-sm text-slate">This request is closed. We will be in touch.</p>
              )}
            </div>
          </section>
          <section className="card p-6" aria-labelledby="who-h">
            <h2 id="who-h" className="text-lg font-semibold">Signers</h2>
            <ul className="mt-3 grid gap-2 text-sm">
              {s.others.map((o, i) => (
                <li key={i} className="flex items-center justify-between gap-3">
                  <span>{o.name}{o.kind === "WORKS_BEYOND" ? ", Works Beyond" : o.designation ? `, ${o.designation}` : ""}</span>
                  <span className={o.status === "SIGNED" ? "font-semibold text-[#1f7a4d]" : "text-slate"}>{o.status === "SIGNED" ? "Signed" : o.status === "DECLINED" ? "Declined" : "Waiting"}</span>
                </li>
              ))}
            </ul>
            <p className="hint mt-4 break-all">Document fingerprint (SHA-256): {r.documentSha256}</p>
          </section>
        </aside>
      </div>
    </>
  );
}
