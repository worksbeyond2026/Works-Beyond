import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireClient } from "@/portal/server/auth/session";
import { getOwnMeeting } from "@/portal/server/meetings/service";
import { formatMeetingDate, formatMeetingTime, meetingModeLabel, meetingTiming } from "@/portal/server/meetings/time";
import type { MeetingNotes } from "@/portal/server/meetings/vars";
import { AppError } from "@/portal/server/errors";
import { StatusBadge, formatDate } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Meeting" };

export default async function PortalMeeting({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireClient();
  const { id } = await params;
  let m;
  try {
    m = await getOwnMeeting(me, id);
  } catch (e) {
    if (e instanceof AppError && e.code === "NOT_FOUND") notFound();
    throw e;
  }
  const notes = (m.status === "COMPLETED" ? m.notes ?? {} : {}) as MeetingNotes;
  const upcoming = m.status === "SCHEDULED" && !meetingTiming(m).ended;
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/portal/meetings" className="hover:text-ink">Meetings</Link> <span aria-hidden>/</span> {m.reference}</nav>
      <header className="card-dark p-7 md:p-10">
        <p className="eyebrow">{m.typeLabel}</p>
        <h1 className="mt-2 break-words text-[clamp(1.9rem,3.6vw,2.8rem)] font-semibold leading-[1.05]">{m.title}</h1>
        <p className="mt-4 text-lg font-semibold">{formatMeetingDate(m.startsAt, m.timezone)}</p>
        <p className="text-mist">{formatMeetingTime(m.startsAt, m.endsAt, m.timezone)}</p>
        {m.status !== "SCHEDULED" ? <div className="mt-4"><StatusBadge status={m.status} /></div> : null}
        {upcoming ? (
          <div className="mt-6 flex flex-wrap gap-2">
            {m.mode === "VIDEO" && m.meetingUrl ? <a href={m.meetingUrl} target="_blank" rel="noopener noreferrer" className="btn btn-orange">Join the call</a> : null}
            <a href={`/api/meetings/${m.id}/ics`} className="btn btn-light">Add to calendar</a>
          </div>
        ) : null}
      </header>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_20rem]">
        <div className="grid min-w-0 content-start gap-6">
          {m.status === "COMPLETED" && notes.summary ? (
            <section className="card p-6 md:p-8" aria-labelledby="sum-h">
              <h2 id="sum-h" className="text-xl font-semibold">Summary</h2>
              <p className="mt-3 whitespace-pre-wrap">{notes.summary}</p>
              <div className="mt-6 grid gap-6 md:grid-cols-2">
                {([["Requirements discussed", notes.requirements], ["Agreed deliverables", notes.deliverables], ["Decisions", notes.decisions]] as const).map(([h, xs]) => xs?.length ? (
                  <div key={h}><h3 className="text-sm font-bold uppercase tracking-wider text-slate">{h}</h3><ul className="mt-2 grid gap-1.5">{xs.map((x, i) => <li key={i} className="flex gap-2"><span aria-hidden className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-orange" />{x}</li>)}</ul></div>
                ) : null)}
                {notes.timeline ? <div><h3 className="text-sm font-bold uppercase tracking-wider text-slate">Tentative timeline</h3><p className="mt-2 whitespace-pre-wrap">{notes.timeline}</p></div> : null}
                {notes.nextSteps ? <div><h3 className="text-sm font-bold uppercase tracking-wider text-slate">Next steps</h3><p className="mt-2 whitespace-pre-wrap">{notes.nextSteps}</p></div> : null}
              </div>
            </section>
          ) : null}
          {m.status === "COMPLETED" && m.actionItems.length ? (
            <section className="card p-6 md:p-8" aria-labelledby="act-h">
              <h2 id="act-h" className="text-xl font-semibold">Action items</h2>
              <ul className="mt-4 grid gap-2">
                {m.actionItems.map((a) => (
                  <li key={a.id} className={`rounded-2xl p-4 ${a.doneAt ? "bg-[#f3faf6]" : "bg-panel"}`}>
                    <p className={`font-semibold ${a.doneAt ? "text-slate line-through decoration-1" : ""}`}>{a.text}</p>
                    <p className="text-sm text-slate">{a.owner === "CLIENT" ? "Your team" : "Works Beyond"}{a.dueDate ? ` · due ${formatDate(a.dueDate)}` : ""}{a.doneAt ? " · done" : ""}</p>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {m.purpose || m.agenda ? (
            <section className="card p-6 md:p-8" aria-labelledby="ag-h">
              <h2 id="ag-h" className="text-xl font-semibold">Plan</h2>
              {m.purpose ? <p className="mt-3 whitespace-pre-wrap">{m.purpose}</p> : null}
              {m.agenda ? <><h3 className="mt-5 text-sm font-bold uppercase tracking-wider text-slate">Agenda</h3><p className="mt-2 whitespace-pre-wrap">{m.agenda}</p></> : null}
            </section>
          ) : null}
          {m.status === "CANCELLED" ? <p className="alert alert-info">This meeting was cancelled.{m.cancelReason ? ` ${m.cancelReason}` : ""}</p> : null}
        </div>
        <aside className="grid content-start gap-6">
          <section className="card p-6">
            <h2 className="text-lg font-semibold">{meetingModeLabel[m.mode]}</h2>
            {m.mode !== "VIDEO" && m.location ? <p className="mt-2">{m.location}</p> : null}
            {m.project ? <p className="mt-3 text-sm text-slate">Project: <Link href={`/portal/projects/${m.project.id}`} className="font-semibold text-ink hover:text-ember">{m.project.name}</Link></p> : null}
            <p className="mt-3 text-sm text-slate">Attendees: {[...m.attendees.map((a) => a.contact.name), "Works Beyond"].join(", ")}</p>
          </section>
          {m.documents.length ? (
            <section className="card p-6">
              <h2 className="text-lg font-semibold">Documents</h2>
              <ul className="mt-3 grid gap-2">
                {m.documents.map((d) => {
                  const v = d.versions.find((x) => x.version === d.sharedVersion);
                  return v ? <li key={d.id}><a href={`/api/documents/${v.id}/pdf`} className="btn btn-dark btn-sm w-full">Download {d.title.toLowerCase().startsWith("meeting summary") ? "summary" : "document"} PDF</a></li> : null;
                })}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}
