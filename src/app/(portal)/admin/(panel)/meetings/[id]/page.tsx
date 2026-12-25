import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireAdmin } from "@/portal/server/auth/session";
import { getMeetingForAdmin } from "@/portal/server/meetings/service";
import { formatMeetingDate, formatMeetingTime, meetingModeLabel, meetingTiming, meetingTypeLabel, utcToZoned } from "@/portal/server/meetings/time";
import type { MeetingNotes } from "@/portal/server/meetings/vars";
import { AppError } from "@/portal/server/errors";
import { ACTION_LABEL, StatusBadge, formatDate } from "@/portal/components/ui";
import { MeetingForm } from "../MeetingForm";
import { cancelMeetingAction, completeMeetingAction, rescheduleMeetingAction } from "../actions";
import { ActionToggle, CancelForm, NotesForm, SummaryButton } from "./MeetingControls";

export const metadata: Metadata = { title: "Meeting" };

const lines = (xs?: string[]) => (xs ?? []).join("\n");

export default async function MeetingPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; scheduled?: string; saved?: string; notes?: string; cancelled?: string }> }) {
  const admin = await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  let data;
  try {
    data = await getMeetingForAdmin(admin, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const { meeting: m, timeline, projects } = data;
  const notes = (m.notes ?? {}) as MeetingNotes;
  const { started } = meetingTiming(m);
  const tab = sp.tab === "edit" && m.status === "SCHEDULED" ? "edit" : sp.tab === "notes" && m.status !== "CANCELLED" && started ? "notes" : "overview";
  const local = utcToZoned(m.startsAt, m.timezone);
  const localEnd = utcToZoned(m.endsAt, m.timezone);
  const summaryDoc = m.documents.find(() => true);

  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/meetings" className="hover:text-ink">Meetings</Link> <span aria-hidden>/</span> {m.reference}</nav>
      {sp.scheduled ? <p role="status" className="alert alert-success mb-5">Meeting {m.reference} scheduled. Invitations are on their way to the attendees.</p> : null}
      {sp.saved ? <p role="status" className="alert alert-success mb-5">Changes saved. Attendees get an updated calendar invitation when the time, link or guest list changes.</p> : null}
      {sp.cancelled ? <p role="status" className="alert alert-success mb-5">Meeting cancelled. Attendees have been sent a calendar cancellation.</p> : null}
      {sp.notes ? <p role="status" className="alert alert-success mb-5">Notes saved. Create the meeting summary to review it and share it with the client.</p> : null}

      <header className="card-dark p-7 md:p-10">
        <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
          <div className="min-w-0">
            <p className="eyebrow">{m.reference} · {meetingTypeLabel[m.type]}</p>
            <h1 className="mt-2 break-words text-[clamp(2rem,4vw,3.1rem)] font-semibold leading-[1.02]">{m.title}</h1>
            <p className="mt-3 text-mist"><Link href={`/admin/clients/${m.client.id}`} className="font-semibold text-white hover:text-orange">{m.client.companyName}</Link>{m.project ? <> · <Link href={`/admin/projects/${m.project.id}`} className="hover:text-white">{m.project.name}</Link></> : null}</p>
          </div>
          <div className="grid gap-2 md:justify-items-end">
            <StatusBadge status={m.status} />
            <p className="text-lg font-semibold">{formatMeetingDate(m.startsAt, m.timezone)}</p>
            <p className="text-sm text-mist">{formatMeetingTime(m.startsAt, m.endsAt, m.timezone)}</p>
          </div>
        </div>
      </header>

      <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_22rem]">
        <div className="grid min-w-0 content-start gap-6">
          <div className="flex flex-wrap gap-2" role="tablist" aria-label="Meeting views">
            <Link href={`/admin/meetings/${m.id}`} role="tab" aria-selected={tab === "overview"} className={`btn btn-sm ${tab === "overview" ? "btn-dark" : "btn-light"}`}>Overview</Link>
            {m.status === "SCHEDULED" ? <Link href={`/admin/meetings/${m.id}?tab=edit`} role="tab" aria-selected={tab === "edit"} className={`btn btn-sm ${tab === "edit" ? "btn-dark" : "btn-light"}`}>Reschedule or edit</Link> : null}
            {m.status !== "CANCELLED" && started ? <Link href={`/admin/meetings/${m.id}?tab=notes`} role="tab" aria-selected={tab === "notes"} className={`btn btn-sm ${tab === "notes" ? "btn-dark" : "btn-light"}`}>{m.status === "COMPLETED" ? "Edit notes" : "Record notes"}</Link> : null}
          </div>

          {tab === "edit" ? (
            <MeetingForm mode="edit" action={rescheduleMeetingAction.bind(null, m.id)}
              clients={[{ id: m.client.id, companyName: m.client.companyName, reference: m.client.reference, contacts: m.client.contacts, projects }]}
              values={{ clientId: m.clientId, projectId: m.projectId ?? "", type: m.type, title: m.title, purpose: m.purpose ?? "", agenda: m.agenda ?? "", date: local.date, start: local.time, end: localEnd.time, timezone: m.timezone, mode: m.mode, meetingUrl: m.meetingUrl ?? "", location: m.location ?? "", attendeeIds: m.attendees.map((a) => a.contactId), version: m.version }} />
          ) : tab === "notes" ? (
            <section className="card p-6 md:p-8" aria-labelledby="notes-h">
              <h2 id="notes-h" className="text-xl font-semibold">{m.status === "COMPLETED" ? "Correct the notes" : "What was discussed"}</h2>
              <p className="mt-1 text-slate">These notes become the meeting summary. Keep them factual: only what was actually agreed.</p>
              <div className="mt-6">
                <NotesForm action={completeMeetingAction.bind(null, m.id)} editing={m.status === "COMPLETED"}
                  values={{ summary: notes.summary ?? "", requirements: lines(notes.requirements), deliverables: lines(notes.deliverables), decisions: lines(notes.decisions), timeline: notes.timeline ?? "", nextSteps: notes.nextSteps ?? "", internalNotes: m.internalNotes ?? "", version: m.version,
                    actions: m.actionItems.map((a) => [a.text, a.owner === "CLIENT" ? "client" : "works beyond", a.dueDate ? a.dueDate.toISOString().slice(0, 10) : null].filter(Boolean).join(" | ")).join("\n") }} />
              </div>
            </section>
          ) : (
            <>
              {m.status === "COMPLETED" ? (
                <section className="card p-6 md:p-8" aria-labelledby="out-h">
                  <h2 id="out-h" className="text-xl font-semibold">Outcome</h2>
                  <p className="mt-3 whitespace-pre-wrap">{notes.summary}</p>
                  <div className="mt-6 grid gap-6 md:grid-cols-2">
                    {([["Requirements discussed", notes.requirements], ["Agreed deliverables", notes.deliverables], ["Decisions", notes.decisions]] as const).map(([h, xs]) => xs?.length ? (
                      <div key={h}><h3 className="text-sm font-bold uppercase tracking-wider text-slate">{h}</h3><ul className="mt-2 grid gap-1.5">{xs.map((x, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange" />{x}</li>)}</ul></div>
                    ) : null)}
                    {notes.timeline ? <div><h3 className="text-sm font-bold uppercase tracking-wider text-slate">Tentative timeline</h3><p className="mt-2 whitespace-pre-wrap">{notes.timeline}</p></div> : null}
                    {notes.nextSteps ? <div><h3 className="text-sm font-bold uppercase tracking-wider text-slate">Next steps</h3><p className="mt-2 whitespace-pre-wrap">{notes.nextSteps}</p></div> : null}
                  </div>
                  {m.internalNotes ? <div className="mt-6 rounded-2xl bg-[#fff8f3] p-4"><p className="text-sm font-semibold text-ember">Internal notes</p><p className="mt-1 whitespace-pre-wrap">{m.internalNotes}</p></div> : null}
                </section>
              ) : null}

              {m.actionItems.length ? (
                <section className="card p-6 md:p-8" aria-labelledby="act-h">
                  <h2 id="act-h" className="text-xl font-semibold">Action items</h2>
                  <ul className="mt-4 grid gap-2">
                    {m.actionItems.map((a) => (
                      <li key={a.id} className={`flex flex-col gap-3 rounded-2xl p-4 sm:flex-row sm:items-center sm:justify-between ${a.doneAt ? "bg-[#f3faf6]" : "bg-panel"}`}>
                        <span className="min-w-0">
                          <span className={`block font-semibold ${a.doneAt ? "text-slate line-through decoration-1" : ""}`}>{a.text}</span>
                          <span className="block text-sm text-slate">{a.owner === "CLIENT" ? "Client" : "Works Beyond"}{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ""}</span>
                        </span>
                        <ActionToggle meetingId={m.id} actionId={a.id} done={!!a.doneAt} />
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}

              <section className="card p-6 md:p-8" aria-labelledby="ag-h">
                <h2 id="ag-h" className="text-xl font-semibold">Plan</h2>
                <dl className="mt-4 grid gap-5 md:grid-cols-2">
                  <div><dt className="text-sm text-slate">Purpose</dt><dd className="mt-1 whitespace-pre-wrap">{m.purpose || <span className="text-mist">Not added</span>}</dd></div>
                  <div><dt className="text-sm text-slate">Agenda</dt><dd className="mt-1 whitespace-pre-wrap">{m.agenda || <span className="text-mist">Not added</span>}</dd></div>
                </dl>
                {m.status === "CANCELLED" && m.cancelReason ? <p className="mt-5 rounded-2xl bg-panel p-4 text-sm"><span className="font-semibold">Cancelled:</span> {m.cancelReason}</p> : null}
              </section>
            </>
          )}
        </div>

        <aside className="grid content-start gap-6">
          <section className="card p-6" aria-labelledby="where-h">
            <h2 id="where-h" className="text-lg font-semibold">{meetingModeLabel[m.mode]}</h2>
            {m.mode === "VIDEO" && m.meetingUrl ? <a href={m.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-dark btn-sm mt-4 w-full">Open the call link</a> : <p className="mt-2 text-[.95rem]">{m.location || "No details added"}</p>}
            <a href={`/api/meetings/${m.id}/ics`} className="btn btn-light btn-sm mt-2 w-full">Download calendar file</a>
            {m.status === "SCHEDULED" ? <CancelForm action={cancelMeetingAction.bind(null, m.id)} /> : null}
          </section>

          <section className="card p-6" aria-labelledby="att-h">
            <h2 id="att-h" className="text-lg font-semibold">Attendees</h2>
            {m.attendees.length ? (
              <ul className="mt-3 grid gap-2">{m.attendees.map((a) => <li key={a.contactId} className="min-w-0"><p className="font-medium">{a.contact.name}</p><p className="truncate text-sm text-slate">{a.contact.email}</p></li>)}</ul>
            ) : <p className="mt-2 text-sm text-slate">No client attendees invited.</p>}
          </section>

          {m.status === "COMPLETED" ? (
            <section className="card p-6" aria-labelledby="sum-h">
              <h2 id="sum-h" className="text-lg font-semibold">Meeting summary</h2>
              {summaryDoc ? (
                <>
                  <p className="mt-2 text-sm text-slate">{summaryDoc.reference} · {summaryDoc.sharedVersion ? "Shared with the client" : "Draft, not shared yet"}</p>
                  <Link href={`/admin/documents/${summaryDoc.id}`} className="btn btn-dark btn-sm mt-4 w-full">Review the summary</Link>
                </>
              ) : (
                <>
                  <p className="mt-2 mb-4 text-sm text-slate">Creates a branded PDF from these notes. You review it before the client sees it.</p>
                  <SummaryButton meetingId={m.id} label="Create meeting summary" />
                </>
              )}
              <Link href={`/admin/documents/new?clientId=${m.clientId}${m.projectId ? `&projectId=${m.projectId}` : ""}`} className="btn btn-light btn-sm mt-2 w-full">Start another document</Link>
            </section>
          ) : null}

          <section className="card p-6" aria-labelledby="tl-h">
            <h2 id="tl-h" className="text-lg font-semibold">History</h2>
            <ol className="mt-4 grid gap-4 border-l border-line pl-5">
              {timeline.map((t) => (
                <li key={String(t.id)} className="relative">
                  <span aria-hidden className="absolute -left-[1.6rem] top-1.5 h-2.5 w-2.5 rounded-full bg-orange ring-4 ring-white" />
                  <p className="text-[.95rem] font-medium">{ACTION_LABEL[t.action] ?? t.action}</p>
                  <p className="text-xs text-slate">{formatDate(t.at, true)}</p>
                </li>
              ))}
            </ol>
          </section>
        </aside>
      </div>
    </>
  );
}
