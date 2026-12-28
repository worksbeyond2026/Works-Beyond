import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getDeliverableForAdmin } from "@/portal/server/deliverables/service";
import { uploadLimit } from "@/portal/server/files/service";
import { AppError } from "@/portal/server/errors";
import { changeStatusLabel, changeStatusTone, deliverableKindLabel, deliverableKinds, deliverableStatusLabel, deliverableStatusTone, formatBytes, versionStatusLabel } from "@/portal/server/deliverables/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { Conversation, FileList } from "@/portal/components/delivery/Bits";
import { adminCommentAction, deliverableOpAction, removeDraftFileAction, saveDraftVersionAction, updateDeliverableAction } from "../actions";
import { SendByLink } from "@/portal/components/SendByLink";

export const metadata: Metadata = { title: "Deliverable" };

const DONE: Record<string, string> = { submit: "Sent for review. The client has been emailed.", "new-version": "New draft version opened. Add the revised files, then send it.", delivered: "Marked as delivered. The client has been asked to confirm." };

export default async function DeliverablePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ created?: string; done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { created, done } = await searchParams;
  let data;
  try { data = await getDeliverableForAdmin(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const { d, draft, pending } = data;
  const sent = d.versions.filter((v) => v.status !== "DRAFT");
  const finished = d.status === "APPROVED" || d.status === "DELIVERED";
  const maxMb = Math.round(uploadLimit("deliverable") / 1024 / 1024);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/deliverables" className="hover:text-ink">Deliverables</Link> <span aria-hidden>/</span> {d.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      {created ? <p role="status" className="alert alert-success mb-5">Deliverable {d.reference} created. Add files or a preview link to version 1, then send it to the client.</p> : null}

      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{d.reference} · {deliverableKindLabel[d.kind]}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{d.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${d.client.id}`} className="font-semibold text-white hover:text-orange">{d.client.companyName}</Link> · <Link href={`/admin/projects/${d.project.id}`} className="hover:text-orange">{d.project.name}</Link>{d.milestone ? ` · ${d.milestone.title}` : ""}</p>
            {d.status !== "DRAFT" ? <SendByLink clientId={d.client.id} purpose="DELIVERABLE" id={d.id} /> : null}
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={deliverableStatusTone[d.status]!} label={deliverableStatusLabel[d.status]} />
            <p className="text-sm text-mist">{d.revisionCount} {d.revisionCount === 1 ? "revision" : "revisions"}{d.includedRevisions !== null ? ` of ${d.includedRevisions} included` : ""}</p>
          </div>
        </div>
      </header>
      {d.includedRevisions !== null && d.revisionCount > d.includedRevisions ? <p role="note" className="alert mt-5 bg-[#fff8e1] text-[#8a6100]">This deliverable is past its included revisions. If the latest request is new work, send a change request with the price and timeline rather than revising for free.</p> : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          {draft ? (
            <section className="card p-6 md:p-8" aria-labelledby="draft-h">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 id="draft-h" className="text-xl font-semibold">Version {draft.version}, draft</h2>
                <span className="text-sm text-slate">Only you can see this until it is sent</span>
              </div>
              <div className="mt-5 grid gap-5">
                {draft.files.length ? (
                  <ul className="grid gap-2">
                    {draft.files.map((f) => (
                      <li key={f.id} className="flex flex-col gap-2 rounded-2xl bg-panel p-4 sm:flex-row sm:items-center sm:justify-between">
                        <span className="min-w-0"><a href={`/api/files/${f.file.id}`} className="block truncate font-semibold hover:text-ember">{f.file.filename}</a><span className="text-sm text-slate">{formatBytes(f.file.sizeBytes)} · checked</span></span>
                        <OpButton action={removeDraftFileAction.bind(null, d.id, f.file.id)} label="Remove" confirmText={`Remove ${f.file.filename} from this draft?`} />
                      </li>
                    ))}
                  </ul>
                ) : <p className="text-slate">No files yet.</p>}
                {pending.length ? (
                  <ul className="grid gap-2 text-sm">
                    {pending.map((p) => <li key={p.id} className={`rounded-2xl p-3 ${p.status === "REJECTED" ? "bg-[#fdeceb] text-[#b42318]" : "bg-panel text-slate"}`}><span className="font-semibold">{p.filename}</span>: {p.status === "REJECTED" ? p.rejectReason ?? "Not accepted." : "still uploading or being checked"}</li>)}
                  </ul>
                ) : null}
                <FileUploader purpose="deliverable" targetId={draft.id} maxMb={maxMb} />
                <SimpleForm idPrefix="dv" action={saveDraftVersionAction.bind(null, d.id)} submit="Save note and link" tone="btn-light"
                  fields={[
                    { name: "note", label: "Note for the client", type: "textarea", value: draft.note ?? "", maxLength: 4000, hint: "What is in this version and what to look at." },
                    { name: "previewUrl", label: "Preview link", type: "url", value: draft.previewUrl ?? "", placeholder: "https://", hint: "Optional. A staging site, a video link or a design file to open online." },
                  ]} />
                <div className="border-t border-line pt-5">
                  <OpButton action={deliverableOpAction.bind(null, d.id, "submit")} tone="btn-orange" label={`Send version ${draft.version} for review`} pendingText="Sending" confirmText={`Send version ${draft.version}? It is frozen once sent: further changes need a new version.${sent.length ? " The version the client is looking at now will be marked as replaced." : ""}`} />
                </div>
              </div>
            </section>
          ) : !finished ? (
            <section className="card p-6 md:p-8">
              <h2 className="text-xl font-semibold">Next version</h2>
              <p className="mt-2 text-slate">{d.status === "CHANGES_REQUESTED" ? "The client asked for changes. Open a new version for the revised work." : "Open a new version to replace the one with the client."}</p>
              <div className="mt-4"><OpButton action={deliverableOpAction.bind(null, d.id, "new-version")} tone="btn-dark" label={`Start version ${(d.versions[0]?.version ?? 0) + 1}`} /></div>
            </section>
          ) : null}

          {sent.length ? (
            <section className="card p-6 md:p-8" aria-labelledby="ver-h">
              <h2 id="ver-h" className="text-xl font-semibold">Versions sent</h2>
              <ol className="mt-5 grid gap-4">
                {sent.map((v) => (
                  <li key={v.id} className={`rounded-2xl p-5 ${v.status === "APPROVED" ? "bg-[#f3faf6]" : "bg-panel"}`}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold">Version {v.version}</p>
                      <StatusBadge status={v.status === "APPROVED" ? "COMPLETED" : v.status === "IN_REVIEW" ? "ONBOARDING" : v.status === "CHANGES_REQUESTED" ? "IN_REVIEW" : v.status === "REJECTED" ? "FAILED" : "ARCHIVED"} label={versionStatusLabel[v.status]} />
                    </div>
                    <p className="mt-1 text-sm text-slate">Sent {v.submittedAt ? formatDate(v.submittedAt, true) : ""}{v.decidedAt ? ` · ${versionStatusLabel[v.status]} by ${v.decidedByName} on ${formatDate(v.decidedAt, true)}` : ""}</p>
                    {v.note ? <p className="mt-3 whitespace-pre-wrap text-[.95rem]">{v.note}</p> : null}
                    {v.decisionNote ? <blockquote className="mt-3 rounded-xl border-l-4 border-orange bg-white p-3 text-[.95rem]">{v.decisionNote}</blockquote> : null}
                    <FileList files={v.files.map((f) => f.file)} previewUrl={v.previewUrl} />
                    {v.contentHash ? <p className="mt-3 break-all text-xs text-slate">Fingerprint {v.contentHash.slice(0, 24)}</p> : null}
                  </li>
                ))}
              </ol>
            </section>
          ) : null}

          {d.status !== "DRAFT" ? (
            <section className="card p-6 md:p-8" aria-labelledby="cm-h">
              <h2 id="cm-h" className="text-xl font-semibold">Conversation</h2>
              <Conversation comments={d.comments} viewer="ADMIN" />
              <div className="mt-5"><SimpleForm idPrefix="cm" action={adminCommentAction.bind(null, d.id)} reset submit="Post comment" fields={[{ name: "body", label: "Reply to the client", type: "textarea", maxLength: 4000, rows: 3 }]} /></div>
            </section>
          ) : null}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="act-h">
            <h2 id="act-h" className="text-lg font-semibold">Actions</h2>
            <div className="mt-4 grid gap-3">
              {d.status === "APPROVED" ? <OpButton action={deliverableOpAction.bind(null, d.id, "delivered")} tone="btn-orange" label="Mark final files delivered" confirmText="Tell the client the final files are ready to download?" /> : null}
              {d.status === "DELIVERED" ? <p className="text-sm text-slate">Delivered {d.deliveredAt ? formatDate(d.deliveredAt) : ""}. {d.receivedAt ? `The client confirmed receipt on ${formatDate(d.receivedAt)}.` : "Waiting for the client to confirm receipt."}</p> : null}
              {d.status === "APPROVED" && d.approvedAt ? <p className="text-sm text-slate">Approved on {formatDate(d.approvedAt, true)}. The approval record is in the client&apos;s documents.</p> : null}
              {d.status === "IN_REVIEW" ? <p className="text-sm text-slate">{d.reminderCount ? `Reminded ${d.reminderCount} ${d.reminderCount === 1 ? "time" : "times"}.` : "The client is reminded after 3 days without a decision."}</p> : null}
              <Link href={`/admin/projects/${d.project.id}#changes`} className="btn btn-light btn-sm">New change request</Link>
              {d.status === "DRAFT" && !sent.length ? <OpButton action={deliverableOpAction.bind(null, d.id, "delete")} label="Delete draft" confirmText="Delete this deliverable and its draft files? It was never sent." /> : null}
            </div>
          </section>

          <section className="card p-6" aria-labelledby="det-h">
            <h2 id="det-h" className="text-lg font-semibold">Details</h2>
            <dl className="mt-4 grid gap-3 text-[.95rem]">
              {d.description ? <div><dt className="text-sm text-slate">Description</dt><dd className="whitespace-pre-wrap">{d.description}</dd></div> : null}
              <div><dt className="text-sm text-slate">On approval</dt><dd>{d.completeMilestone && d.milestone ? `Marks "${d.milestone.title}" done` : "No milestone change"}</dd></div>
              {d.internalNotes ? <div className="rounded-2xl bg-[#fff8f3] p-4"><dt className="text-sm font-semibold text-ember">Internal notes</dt><dd className="mt-1 whitespace-pre-wrap">{d.internalNotes}</dd></div> : null}
            </dl>
            <div className="mt-4">
              <Reveal label="Edit details">
                <SimpleForm idPrefix="ed" action={updateDeliverableAction.bind(null, d.id)} submit="Save"
                  fields={[
                    { name: "version", label: "", type: "hidden", value: String(d.version) },
                    { name: "title", label: "Title", value: d.title, maxLength: 200, required: true },
                    { name: "kind", label: "Type", type: "select", value: d.kind, options: deliverableKinds },
                    { name: "description", label: "Description", type: "textarea", value: d.description ?? "", maxLength: 4000 },
                    { name: "milestoneId", label: "Milestone", type: "select", value: d.milestone?.id ?? "", options: [["", "None"], ...d.project.milestones.map((m) => [m.id, m.title] as const)] },
                    { name: "completeMilestone", label: "Mark the milestone done when approved", type: "checkbox", value: d.completeMilestone ? "on" : "" },
                    { name: "includedRevisions", label: "Included revisions", type: "number", value: d.includedRevisions === null ? "" : String(d.includedRevisions), hint: "From the agreed scope. Leave empty if not limited." },
                    { name: "internalNotes", label: "Internal notes", type: "textarea", value: d.internalNotes ?? "", maxLength: 4000, hint: "Never shown to the client." },
                  ]} />
              </Reveal>
            </div>
          </section>

          {d.changeRequests.length ? (
            <section className="card p-6" aria-labelledby="cr-h">
              <h2 id="cr-h" className="text-lg font-semibold">Change requests</h2>
              <ul className="mt-3 grid gap-2">{d.changeRequests.map((c) => <li key={c.id}><Link href={`/admin/changes/${c.id}`} className="flex items-center justify-between gap-2 rounded-2xl bg-panel p-3 text-sm hover:bg-[#f1f1f3]"><span className="min-w-0 truncate font-medium">{c.reference} {c.title}</span><StatusBadge status={changeStatusTone[c.status]!} label={changeStatusLabel[c.status]} /></Link></li>)}</ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
