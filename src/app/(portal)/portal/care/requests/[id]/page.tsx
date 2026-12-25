import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { AppError } from "@/portal/server/errors";
import { getOwnRequest } from "@/portal/server/care/requests";
import { classLabel, requestStatusLabel, requestStatusTone } from "@/portal/server/care/types";
import { StatusBadge, formatDate } from "@/portal/components/ui";
import { OpButton, SimpleForm } from "@/portal/components/delivery/Forms";
import { FileUploader } from "@/portal/components/delivery/FileUploader";
import { cancelRequestAction, replyAction, reviewAction } from "../../actions";

export const metadata: Metadata = { title: "Update request" };
const DONE: Record<string, string> = { sent: "Request sent. We will review it and let you know how we will handle it.", replied: "Reply sent.", approved: "Thank you. The update is complete.", changes: "Thanks, we will make the changes and let you know.", cancelled: "Request cancelled." };

export default async function OwnRequest({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ done?: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  const { done } = await searchParams;
  let r;
  try { r = await getOwnRequest(me, id); } catch (e) { if (e instanceof AppError && e.code === "NOT_FOUND") notFound(); throw e; }
  const canCancel = ["SUBMITTED", "UNDER_REVIEW", "NEEDS_INFO", "ACCEPTED", "AWAITING_QUOTE_APPROVAL"].includes(r.status);
  return (
    <>
      <nav aria-label="Breadcrumb" className="text-sm text-slate"><Link href="/portal/care" className="hover:text-ink">Website care</Link> <span aria-hidden>/</span> {r.reference}</nav>
      {done && DONE[done] ? <p role="status" className="alert alert-success mt-5">{DONE[done]}</p> : null}
      <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0"><p className="eyebrow">{r.reference}{r.asset ? ` · ${r.asset.name}` : ""}</p><h1 className="mt-2 break-words text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">{r.title}</h1><p className="mt-1 text-slate">Sent {formatDate(r.createdAt)}{r.classification ? ` · ${classLabel[r.classification]}` : ""}{r.complimentary ? " · complimentary" : ""}</p></div>
        <StatusBadge status={requestStatusTone[r.status]!} label={requestStatusLabel[r.status]} />
      </div>

      {r.status === "READY_FOR_REVIEW" ? (
        <section className="card-dark mt-6 p-6 md:p-8">
          <h2 className="text-xl font-semibold">Please check the change</h2>
          <p className="mt-1 text-mist">Confirm it is right, or tell us what still needs to change.</p>
          <div className="mt-5 grid gap-6 md:grid-cols-2">
            <SimpleForm idPrefix="ok" action={reviewAction.bind(null, r.id, true)} submit="Approve" tone="btn-orange" fields={[{ name: "note", label: "Comment (optional)", type: "textarea", rows: 2, maxLength: 3000 }]} />
            <SimpleForm idPrefix="no" action={reviewAction.bind(null, r.id, false)} submit="Ask for changes" tone="btn-light" fields={[{ name: "note", label: "What still needs changing", type: "textarea", rows: 2, maxLength: 3000 }]} />
          </div>
        </section>
      ) : null}
      {r.status === "AWAITING_QUOTE_APPROVAL" && r.offer && r.offer.status !== "DRAFT" ? <p className="alert mt-6 bg-[#fff8e1] text-[#5c4100]">This change needs a quotation. <Link href={`/portal/offers/${r.offer.id}`} className="font-semibold underline">Review quotation {r.offer.reference}</Link>. Nothing is charged unless you accept it.</p> : null}

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          <section className="card p-6 md:p-8">
            <h2 className="text-xl font-semibold">Your request</h2>
            <p className="mt-3 whitespace-pre-wrap">{r.description}</p>
            {r.pageUrl ? <p className="mt-3 text-sm">Page: <a href={r.pageUrl} target="_blank" rel="noopener noreferrer" className="break-all text-ember hover:underline">{r.pageUrl}</a></p> : null}
            {r.newContent ? <div className="mt-3"><p className="text-sm text-slate">New content</p><p className="whitespace-pre-wrap rounded-2xl bg-panel p-4">{r.newContent}</p></div> : null}
            {r.files.length ? <ul className="mt-4 flex flex-wrap gap-2">{r.files.map((f) => <li key={f.file.id}><a href={`/api/files/${f.file.id}`} download className="inline-flex rounded-full bg-panel px-3 py-1.5 text-sm ring-1 ring-line hover:ring-orange">{f.file.filename}</a></li>)}</ul> : null}
          </section>
          <section className="card p-6 md:p-8">
            <h2 className="text-xl font-semibold">Updates</h2>
            <ol className="mt-4 grid gap-2">{r.events.map((e) => <li key={e.id} className={`rounded-2xl p-4 ${e.authorRole === "CLIENT" ? "bg-[#fff8f3]" : "bg-panel"}`}><span className="flex flex-wrap justify-between gap-2 text-sm"><span className="font-semibold">{e.authorRole === "CLIENT" ? e.authorName : "Works Beyond"}{e.status ? ` · ${requestStatusLabel[e.status]}` : ""}</span><span className="text-slate">{formatDate(e.createdAt, true)}</span></span>{e.note ? <p className="mt-1 whitespace-pre-wrap">{e.note}</p> : null}</li>)}</ol>
            {!["COMPLETED", "REJECTED", "CANCELLED"].includes(r.status) ? (
              <div className="mt-5"><SimpleForm idPrefix="rp" action={replyAction.bind(null, r.id)} submit={r.status === "NEEDS_INFO" ? "Send the information" : "Send message"} tone={r.status === "NEEDS_INFO" ? "btn-orange" : "btn-dark"} fields={[{ name: "note", label: r.status === "NEEDS_INFO" ? "Your answer" : "Message", type: "textarea", rows: 3, required: true, maxLength: 4000 }]} extra={<FileUploader purpose="care" maxMb={25} mode="attach" label="Attach files" />} /></div>
            ) : null}
          </section>
        </div>
        <aside className="grid content-start gap-4">
          {canCancel ? <OpButton action={cancelRequestAction.bind(null, r.id)} label="Cancel request" confirmText="Cancel this request? If a complimentary update was set aside for it, you get it back." /> : null}
          {r.completedAt ? <p className="text-sm text-slate">Completed {formatDate(r.completedAt)}.</p> : null}
        </aside>
      </div>
    </>
  );
}
