import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getSignatureRequestForAdmin, getSigningSession } from "@/portal/server/signatures/service";
import { documentTypeLabel, type DocumentTypeValue } from "@/portal/server/documents/types";
import { methodLabel, requestStatusLabel, requestStatusTone } from "@/portal/server/signatures/shared";
import { env } from "@/portal/server/env";
import { AppError } from "@/portal/server/errors";
import { ACTION_LABEL, StatusBadge, formatDate } from "@/portal/components/ui";
import { SigningPanel } from "@/portal/components/signing/SigningPanel";
import { SignatureMark } from "@/portal/components/signing/SignatureMark";
import { RefreshWhile } from "@/portal/components/signing/SigningBits";
import { signAction, startSigningAction } from "@/app/(portal)/signing-actions";
import { cancelRequestAction, retryPdfAction } from "../actions";
import { CancelForm } from "./CancelForm";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Signature request" };

export default async function SignatureRequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ sent?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getSignatureRequestForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { request: r, timeline } = data;
  const mine = r.signatories.find((s) => s.kind === "WORKS_BEYOND" && s.userId === admin.userId && s.status === "PENDING");
  const session = mine && r.status === "PENDING" ? await getSigningSession(admin, id) : null;
  const signed = r.signatories.filter((s) => s.status === "SIGNED").length;
  return (
    <>
      <RefreshWhile when={r.status === "COMPLETED" && (r.pdfStatus === "RENDERING" || r.pdfStatus === "WAITING")} />
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/signatures" className="hover:text-ink">Signatures</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {sp.sent ? <p role="status" className="alert alert-success mb-5">Sent. The client signers have been emailed and can sign in their portal.</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{r.reference} · {documentTypeLabel[r.document.type as DocumentTypeValue]}</p>
            <h1 className="mt-2 break-words text-[clamp(1.8rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{r.document.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${r.document.client.id}`} className="font-semibold text-white hover:text-orange">{r.document.client.companyName}</Link> · <Link href={`/admin/documents/${r.document.id}`} className="hover:text-white">{r.document.reference} v{r.documentVersion.version}</Link></p>
            {r.status === "PENDING" ? <SendByLink clientId={r.document.client.id} purpose="SIGNATURE" id={r.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={requestStatusTone(r.status)} label={requestStatusLabel[r.status]} />
            <p className="whitespace-nowrap text-2xl font-semibold">{signed} of {r.signatories.length} signed</p>
            <p className="text-sm text-mist">Sent {formatDate(r.createdAt)}{r.dueDate ? ` · due ${formatDate(r.dueDate)}` : ""}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          {session ? (
            <section className="card p-6 md:p-8" aria-labelledby="counter-h">
              <h2 id="counter-h" className="text-xl font-semibold">Countersign for Works Beyond</h2>
              <p className="mt-1 text-slate">Review the <a className="font-semibold text-ink underline-offset-4 hover:underline" href={`/api/documents/${session.document.versionId}/pdf?view=1`} target="_blank" rel="noopener">PDF</a> first. Your signature is recorded against this exact version.</p>
              <div className="mt-5"><SigningPanel start={startSigningAction.bind(null, id)} sign={signAction.bind(null, id)} defaultName={session.signatory.name} defaultDesignation="" askEffectiveDate={session.request.askEffectiveDate} consentText={session.consent.text} consentVersion={session.consent.version} documentLabel={session.document.label} /></div>
            </section>
          ) : null}
          <section className="card p-6 md:p-8" aria-labelledby="signers-h">
            <h2 id="signers-h" className="text-xl font-semibold">Signers and evidence</h2>
            <ul className="mt-5 grid gap-4">
              {r.signatories.map((s) => (
                <li key={s.id} className="rounded-2xl bg-panel p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div><p className="font-semibold">{s.record?.legalName ?? s.name}{s.record?.designation ? `, ${s.record.designation}` : s.designation ? `, ${s.designation}` : ""}</p><p className="text-sm text-slate">{s.kind === "CLIENT" ? r.document.client.companyName : "Works Beyond"} · {s.email}</p></div>
                    <StatusBadge status={s.status === "SIGNED" ? "ACCEPTED" : s.status === "DECLINED" ? "REJECTED" : "SENT"} label={s.status === "SIGNED" ? "Signed" : s.status === "DECLINED" ? "Declined" : s.viewedAt ? "Opened" : "Waiting"} />
                  </div>
                  {s.record ? (
                    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,15rem)_1fr] lg:items-end">
                      <div className="border-b border-ink pb-1"><SignatureMark method={s.record.method} legalName={s.record.legalName} typedStyle={s.record.typedStyle} strokes={s.record.strokes} recordId={s.record.id} /></div>
                      <dl className="grid gap-1 text-sm">
                        <div><dt className="inline text-slate">Signed </dt><dd className="inline">{formatDate(s.record.signedAt, true)}</dd></div>
                        <div><dt className="inline text-slate">Method </dt><dd className="inline">{methodLabel[s.record.method]}</dd></div>
                        <div><dt className="inline text-slate">Email </dt><dd className="inline">{s.record.emailVerifiedAt ? "verified by code" : "signed in session"}</dd></div>
                        {s.record.effectiveDate ? <div><dt className="inline text-slate">Effective </dt><dd className="inline">{formatDate(s.record.effectiveDate)}</dd></div> : null}
                        {s.record.ip ? <div><dt className="inline text-slate">IP </dt><dd className="inline">{s.record.ip}</dd></div> : null}
                        <div><dt className="inline text-slate">Consent </dt><dd className="inline">v{s.record.consentVersion}</dd></div>
                      </dl>
                    </div>
                  ) : s.declineReason ? <p className="mt-3 whitespace-pre-wrap text-sm">{s.declineReason}</p> : null}
                </li>
              ))}
            </ul>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="out-h">
            <h2 id="out-h" className="text-lg font-semibold">Signed copy</h2>
            {r.status === "COMPLETED" ? (
              r.pdfStatus === "READY" ? (
                <div className="mt-3 grid gap-2"><a href={`/api/signatures/${r.id}/pdf`} className="btn btn-orange btn-sm">Download signed PDF</a><a href={`/api/signatures/${r.id}/pdf?view=1`} target="_blank" rel="noopener" className="btn btn-light btn-sm">View it</a></div>
              ) : r.pdfStatus === "FAILED" ? (
                <form action={retryPdfAction.bind(null, r.id)} className="mt-3 grid gap-2"><p className="text-sm text-danger">The signed PDF failed: {r.pdfError}</p><button className="btn btn-dark btn-sm">Try again</button></form>
              ) : <p className="mt-2 text-sm text-slate">Making the signed PDF</p>
            ) : <p className="mt-2 text-sm text-slate">Made automatically when everyone has signed.</p>}
            {r.status === "PENDING" ? <CancelForm action={cancelRequestAction.bind(null, r.id)} /> : null}
            {r.cancelReason ? <p className="mt-3 text-sm text-slate">Cancelled: {r.cancelReason}</p> : null}
          </section>
          <section className="card p-6" aria-labelledby="int-h">
            <h2 id="int-h" className="text-lg font-semibold">Integrity</h2>
            <dl className="mt-3 grid gap-3 text-sm">
              <div><dt className="text-slate">Document SHA-256, fixed when sent</dt><dd className="break-all font-mono text-xs">{r.documentSha256}</dd></div>
              {r.signedSha256 ? <div><dt className="text-slate">Signed PDF SHA-256</dt><dd className="break-all font-mono text-xs">{r.signedSha256}</dd></div> : null}
              {r.status === "COMPLETED" ? <div><dt className="text-slate">Public check</dt><dd><a className="break-all font-semibold hover:text-orange" href={`/verify/${r.verificationCode}`} target="_blank" rel="noopener">{env.PORTAL_URL}/verify/{r.verificationCode}</a></dd></div> : null}
            </dl>
          </section>
          <section className="card p-6" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-lg font-semibold">History</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => {
                const d = (t.details ?? {}) as { signer?: string };
                return (
                  <li key={String(t.id)} className="relative">
                    <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                    <p className="text-[.95rem] font-medium">{ACTION_LABEL[t.action] ?? t.action}{d.signer ? `: ${d.signer}` : ""}</p>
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
