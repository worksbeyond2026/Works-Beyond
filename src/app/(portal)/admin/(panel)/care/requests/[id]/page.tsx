import type { Metadata } from "next";
import Link from "next/link";
import { randomUUID } from "node:crypto";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { db } from "@/portal/server/db";
import { getRequestForAdmin } from "@/portal/server/care/requests";
import { composeMessage, communicationsFor } from "@/portal/server/care/renewals";
import { OPEN_REQUEST as OPEN, classLabel, priorityLabel, requestStatusLabel, requestStatusTone } from "@/portal/server/care/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, Reveal, SimpleForm } from "@/portal/components/delivery/Forms";
import { MessagePanel } from "@/portal/components/care/MessagePanel";
import { CommHistory } from "@/portal/components/care/CommHistory";
import { classifyAction, recordUpdateReplyAction, reopenRequestAction, requestStepAction, reviewRequestAction } from "../../actions";

export const metadata: Metadata = { title: "Update request" };
const DONE: Record<string, string> = { recorded: "Recorded from WhatsApp. Review it and reply to the client on WhatsApp.", reply: "Recorded the client's reply from WhatsApp.", review: "Marked under review.", ask: "Question sent to the client.", start: "Work started. The client was told.", ready: "Sent to the client to review.", complete: "Completed and recorded in the maintenance history.", reject: "Declined. The client was told why.", note: "Note saved.", classified: "Decision saved and the client was told.", reopened: "Decision reopened. Any reserved update was given back." };
const fmtBytes = (n: number) => (n > 1_048_576 ? `${(n / 1_048_576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

export default async function RequestPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const { done } = await searchParams;
  let r;
  try { r = await getRequestForAdmin(admin, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const [comms, draft, client] = await Promise.all([communicationsFor(admin, { requestId: id }), composeMessage(db, { requestId: id }), db.client.findUniqueOrThrow({ where: { id: r.clientId }, select: { preferredChannel: true } })]);
  const back = `/admin/care/requests/${r.id}`;
  const v = String(r.version);
  const step = (op: "ask" | "start" | "ready" | "complete" | "reject" | "note", label: string, tone: string, noteLabel: string, required = true, extra: { name: string; label: string; type: "checkbox" }[] = []) => (
    <Reveal label={label} tone={tone}><SimpleForm idPrefix={`st-${op}`} action={requestStepAction.bind(null, r.id, op)} submit={label} fields={[{ name: "note", label: noteLabel, type: "textarea", rows: 3, required, maxLength: 4000 }, ...extra, { name: "version", label: "", type: "hidden", value: v }]} /></Reveal>
  );
  const canClassify = ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO"].includes(r.status);
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/care/requests" className="hover:text-ink">Update requests</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mb-5">{DONE[done]}</p> : null}
      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{r.reference} · {priorityLabel[r.priority]} priority</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{r.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${r.client.id}`} className="font-semibold text-white hover:text-orange">{r.client.companyName}</Link>{r.asset ? ` · ${r.asset.name}` : ""} · from {r.submittedByName ?? "the client"}{r.via === "WHATSAPP" ? " on WhatsApp" : ""}, {formatDate(r.createdAt)}</p>
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={requestStatusTone[r.status]!} label={requestStatusLabel[r.status]} />
            {r.classification ? <p className="text-sm text-mist">{classLabel[r.classification]}{r.complimentary ? " · complimentary" : ""}</p> : null}
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_24rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-6 md:p-8" aria-labelledby="rq-h">
            <h2 id="rq-h" className="text-xl font-semibold">The request</h2>
            <p className="mt-3 whitespace-pre-wrap">{r.description}</p>
            <dl className="mt-5 grid gap-4 text-[.95rem]">
              {r.pageUrl ? <div><dt className="text-sm text-slate">Page</dt><dd><a href={r.pageUrl} target="_blank" rel="noopener noreferrer" className="break-all text-ember hover:underline">{r.pageUrl}</a></dd></div> : null}
              {r.currentContent ? <div><dt className="text-sm text-slate">Current content</dt><dd className="whitespace-pre-wrap rounded-2xl bg-panel p-4">{r.currentContent}</dd></div> : null}
              {r.newContent ? <div><dt className="text-sm text-slate">New content</dt><dd className="whitespace-pre-wrap rounded-2xl bg-panel p-4">{r.newContent}</dd></div> : null}
              {r.instructions ? <div><dt className="text-sm text-slate">Instructions</dt><dd className="whitespace-pre-wrap">{r.instructions}</dd></div> : null}
            </dl>
            {r.files.length ? <ul className="mt-5 flex flex-wrap gap-2">{r.files.map((f) => <li key={f.file.id}><a href={`/api/files/${f.file.id}`} download className="inline-flex items-center gap-2 rounded-full bg-panel px-3 py-1.5 text-sm ring-1 ring-line hover:ring-orange"><span className="font-medium">{f.file.filename}</span><span className="text-xs text-slate">{fmtBytes(f.file.sizeBytes)}</span></a></li>)}</ul> : null}
          </section>

          <section className="card p-6 md:p-8" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-xl font-semibold">History</h2>
            <ol className="mt-4 grid gap-2">{r.events.map((e) => <li key={e.id} className={`rounded-2xl p-4 ${e.internal ? "bg-[#fff8f3]" : "bg-panel"}`}><span className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-semibold">{e.authorName}{e.status ? ` · ${requestStatusLabel[e.status]}` : ""}{e.internal ? " · internal" : ""}{e.via === "WHATSAPP" ? " · recorded from WhatsApp" : ""}</span><span className="text-slate">{formatDate(e.createdAt, true)}</span></span>{e.note ? <p className="mt-1 whitespace-pre-wrap text-[.95rem]">{e.note}</p> : null}</li>)}</ol>
            <div className="mt-4">{step("note", "Add a note", "btn-light", "Note", true, [{ name: "internal", label: "Internal only (the client does not see it)", type: "checkbox" }])}</div>
            {(OPEN as readonly string[]).includes(r.status) ? <div className="mt-3"><Reveal label="The client replied on WhatsApp" tone="btn-light"><SimpleForm idPrefix="wr" action={recordUpdateReplyAction.bind(null, r.id)} submit="Record reply" tone="btn-dark" pendingText="Recording" fields={[...(r.status === "READY_FOR_REVIEW" ? [{ name: "outcome", label: "Their answer", type: "select" as const, options: [["message", "Just a message"], ["approved", "They approved the work"], ["changes", "They asked for changes"]] as const }] : []), { name: "note", label: "What they said", type: "textarea", rows: 3, required: true, maxLength: 4000 }]} /></Reveal></div> : null}
          </section>

          <section className="card p-6 md:p-8" aria-labelledby="ms-h">
            <h2 id="ms-h" className="text-xl font-semibold">Message the client</h2>
            <div className="mt-4"><Reveal label="Write a message"><MessagePanel target={{ requestId: r.id }} draft={draft} back={back} nonce={randomUUID()} preferred={client.preferredChannel} /></Reveal></div>
            <div className="mt-4"><CommHistory items={comms} back={back} /></div>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Allowance</h2>
            {r.balance && r.currentTerm ? <p className="mt-2 text-[.95rem]"><span className="text-2xl font-semibold">{r.balance.remaining}</span> of {r.balance.granted} complimentary updates left this year ({r.balance.reserved} in progress).</p> : <p className="mt-2 text-sm text-slate">No active AMC year, so no complimentary updates. Quote it, or treat it as included work.</p>}
          </section>
          <section className="card p-6">
            <h2 className="text-lg font-semibold">Next step</h2>
            <div className="mt-4 grid gap-3">
              {r.status === "SUBMITTED" ? <OpButton action={reviewRequestAction.bind(null, r.id)} label="Start reviewing" tone="btn-dark" /> : null}
              {canClassify ? (
                <Reveal label="Decide how to treat it" tone="btn-orange">
                  <SimpleForm idPrefix="cl" action={classifyAction.bind(null, r.id)} submit="Save decision" fields={[
                    { name: "classification", label: "This is", type: "select", value: r.balance && r.balance.remaining > 0 ? "MINOR" : "MAJOR", options: [["MINOR", `A minor update (uses 1 of ${r.balance?.remaining ?? 0} left)`], ["INCLUDED", "Included work, no charge and not counted"], ["MAJOR", "A major update, quote it separately"]] },
                    { name: "note", label: "Note for the client", type: "textarea", rows: 3, maxLength: 2000, hint: "Required for included work: say what covers it." },
                    { name: "version", label: "", type: "hidden", value: v },
                  ]} />
                </Reveal>
              ) : null}
              {["SUBMITTED", "UNDER_REVIEW", "ACCEPTED", "IN_PROGRESS"].includes(r.status) ? step("ask", "Ask the client", "btn-light", "What you need from them") : null}
              {r.status === "ACCEPTED" ? step("start", "Start work", "btn-dark", "Note (optional)", false) : null}
              {r.status === "AWAITING_PAYMENT" ? step("start", "Start before payment", "btn-light", "Why, for the record") : null}
              {r.status === "IN_PROGRESS" ? step("ready", "Send for client review", "btn-dark", "What changed, for the client") : null}
              {["IN_PROGRESS", "READY_FOR_REVIEW"].includes(r.status) ? step("complete", "Mark completed", r.status === "READY_FOR_REVIEW" ? "btn-light" : "btn-light", "What was done") : null}
              {["ACCEPTED", "AWAITING_QUOTE_APPROVAL"].includes(r.status) ? <Reveal label="Reconsider the decision"><SimpleForm idPrefix="ro" action={reopenRequestAction.bind(null, r.id)} submit="Reopen" fields={[{ name: "note", label: "Why, for the record", type: "textarea", rows: 2, required: true, maxLength: 1000 }]} /></Reveal> : null}
              {["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO", "ACCEPTED", "AWAITING_QUOTE_APPROVAL", "AWAITING_PAYMENT"].includes(r.status) ? step("reject", "Decline", "btn-danger", "Why, for the client") : null}
              {["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status) ? <p className="text-sm text-slate">Closed{r.completedAt ? ` ${formatDate(r.completedAt)}` : ""}.</p> : null}
            </div>
          </section>
          {r.offer ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Quotation</h2>
              <p className="mt-2 text-sm"><Link href={`/admin/offers/${r.offer.id}`} className="font-semibold text-ember hover:underline">{r.offer.reference}</Link> · {r.offer.status.toLowerCase()}</p>
              {r.offer.status === "DRAFT" ? <p className="mt-2 text-sm text-slate">Add the price and send it. The request moves on when the client accepts.</p> : null}
              {r.offer.invoices.map((i) => <Link key={i.id} href={`/admin/invoices/${i.id}`} className="mt-2 block text-sm text-ember hover:underline">{i.number ?? "Draft invoice"} · {i.status.toLowerCase()}</Link>)}
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
