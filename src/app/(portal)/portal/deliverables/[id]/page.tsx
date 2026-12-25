import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnDeliverable } from "@/portal/server/deliverables/service";
import { AppError } from "@/portal/server/errors";
import { db } from "@/portal/server/db";
import { changeStatusLabel, changeStatusTone, deliverableKindLabel, deliverableStatusLabel, deliverableStatusTone, versionStatusLabel } from "@/portal/server/deliverables/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { Conversation, FileList } from "@/portal/components/delivery/Bits";
import { DeliverableDecision } from "@/portal/components/delivery/Decide";
import { OpButton, SimpleForm } from "@/portal/components/delivery/Forms";
import { clientCommentAction, confirmReceivedAction, decideDeliverableAction } from "../../delivery-actions";

export const metadata: Metadata = { title: "Deliverable" };
const DONE: Record<string, string> = { approved: "Thank you. Your approval is recorded and a copy is in your documents.", changes: "Thank you. We have your feedback and will send a new version.", rejected: "Thank you. We have your feedback and will be in touch.", received: "Thank you. We have recorded that you received the files." };

export default async function PortalDeliverable({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  const { done } = await searchParams;
  let d;
  try { d = await getOwnDeliverable(me, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const current = d.versions[0];
  const older = d.versions.slice(1);
  const company = await db.client.findUniqueOrThrow({ where: { id: me.clientId }, select: { companyName: true } });
  const approved = d.versions.find((v) => v.id === d.approvedVersionId);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/deliverables" className="hover:text-ink">Deliverables</Link> <span aria-hidden>/</span> {d.title}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-6 md:p-9">
        <p className="eyebrow">{deliverableKindLabel[d.kind]} · {d.project.name}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{d.title}</h1>
        <div className="mt-4 flex flex-wrap items-center gap-3"><StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} />{d.milestone ? <span className="text-sm text-mist">Part of {d.milestone.title}</span> : null}</div>
        {d.description ? <p className="mt-4 max-w-3xl whitespace-pre-wrap text-mist">{d.description}</p> : null}
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          {current ? (
            <section className="card p-6 md:p-8" aria-labelledby="cv-h">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 id="cv-h" className="text-xl font-semibold">Version {current.version}</h2>
                <StatusBadge status={current.status === "APPROVED" ? "COMPLETED" : current.status === "IN_REVIEW" ? "ONBOARDING" : "IN_REVIEW"} label={versionStatusLabel[current.status]} />
              </div>
              <p className="mt-1 text-sm text-slate">Sent {current.submittedAt ? formatDate(current.submittedAt, true) : ""}</p>
              {current.note ? <p className="mt-4 whitespace-pre-wrap">{current.note}</p> : null}
              <FileList files={current.files.map((f) => f.file)} previewUrl={current.previewUrl} />
              {current.status === "IN_REVIEW" && current.contentHash ? (
                <div className="mt-6 border-t border-line pt-6">
                  <h3 className="text-lg font-semibold">Your decision</h3>
                  <p className="mt-1 text-sm text-slate">Approving covers version {current.version} exactly as shown here.{d.includedRevisions !== null ? ` Your scope includes ${d.includedRevisions} ${d.includedRevisions === 1 ? "revision" : "revisions"}; ${d.revisionCount} used so far.` : ""}</p>
                  <div className="mt-4"><DeliverableDecision action={decideDeliverableAction.bind(null, d.id)} versionId={current.id} contentHash={current.contentHash} version={current.version} companyName={company.companyName} /></div>
                </div>
              ) : current.decidedAt ? <p className="mt-5 rounded-2xl bg-panel p-4 text-[.95rem]">{versionStatusLabel[current.status]} by {current.decidedByName} on {formatDate(current.decidedAt, true)}.</p> : null}
            </section>
          ) : null}

          {d.status === "DELIVERED" ? (
            <section className="card p-6 md:p-8">
              <h2 className="text-xl font-semibold">Final files</h2>
              <p className="mt-2 text-slate">{d.deliveredAt ? `Delivered ${formatDate(d.deliveredAt)}. ` : ""}{approved ? `Approved version ${approved.version}.` : ""}</p>
              {approved ? <FileList files={approved.files.map((f) => f.file)} previewUrl={approved.previewUrl} /> : null}
              <div className="mt-5">{d.receivedAt ? <p className="text-sm text-success">You confirmed receipt on {formatDate(d.receivedAt)}.</p> : <OpButton action={confirmReceivedAction.bind(null, d.id)} tone="btn-orange" label="I have received the files" />}</div>
            </section>
          ) : null}

          <section className="card p-6 md:p-8" aria-labelledby="cm-h">
            <h2 id="cm-h" className="text-xl font-semibold">Comments</h2>
            <Conversation comments={d.comments} viewer="CLIENT" />
            <div className="mt-5"><SimpleForm idPrefix="cm" action={clientCommentAction.bind(null, d.id)} submit="Send comment" tone="btn-light" fields={[{ name: "body", label: "Ask a question or leave a comment", type: "textarea", maxLength: 4000, rows: 3 }]} /></div>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          {older.length ? (
            <section className="card p-6" aria-labelledby="old-h">
              <h2 id="old-h" className="text-lg font-semibold">Earlier versions</h2>
              <ol className="mt-3 grid gap-3">
                {older.map((v) => (
                  <li key={v.id} className="rounded-2xl bg-panel p-4">
                    <p className="font-semibold">Version {v.version}</p>
                    <p className="text-sm text-slate">{versionStatusLabel[v.status]}{v.decidedAt ? `, ${formatDate(v.decidedAt)}` : ""}</p>
                    {v.decisionNote ? <p className="mt-2 line-clamp-3 text-sm">{v.decisionNote}</p> : null}
                    {v.files.length ? <ul className="mt-2 grid gap-1 text-sm">{v.files.map((f) => <li key={f.file.id}><a href={`/api/files/${f.file.id}`} download className="block truncate text-ember hover:underline">{f.file.filename}</a></li>)}</ul> : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
          {d.changeRequests.length ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Changes to the scope</h2>
              <ul className="mt-3 grid gap-2">{d.changeRequests.map((c) => <li key={c.id}><Link href={`/portal/changes/${c.id}`} className="flex items-center justify-between gap-2 rounded-2xl bg-panel p-3 text-sm"><span className="min-w-0 truncate font-medium">{c.title}</span><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></Link></li>)}</ul>
            </section>
          ) : null}
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Need something else?</h2>
            <p className="mt-2 text-sm text-slate">For anything outside this deliverable, ask us in Support.</p>
            <Link href="/portal/support/new" className="btn btn-light btn-sm mt-4">Contact us</Link>
          </section>
        </aside>
      </div>
    </>
  );
}
