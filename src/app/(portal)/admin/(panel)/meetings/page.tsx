import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { listMeetings } from "@/portal/server/meetings/service";
import { formatMeetingDate, formatMeetingTime, meetingModeLabel, meetingTiming, meetingTypeLabel } from "@/portal/server/meetings/time";
import { EmptyState, PageHead, StatusBadge } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Meetings" };
const views = [["upcoming", "Upcoming"], ["past", "Past"], ["cancelled", "Cancelled"]] as const;

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const view = views.find(([v]) => v === sp.view)?.[0] ?? "upcoming";
  const { rows, total, page, pages } = await listMeetings(admin, { view, page: sp.page });
  return (
    <>
      <PageHead eyebrow="Meetings" title="Meetings" intro={`${total} ${view} meeting${total === 1 ? "" : "s"}.`} actions={<Link href="/admin/meetings/new" className="btn btn-orange">Schedule a meeting</Link>} />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Meeting views">
        {views.map(([v, l]) => <Link key={v} href={`/admin/meetings?view=${v}`} role="tab" aria-selected={view === v} className={`btn btn-sm ${view === v ? "btn-dark" : "btn-light"}`}>{l}</Link>)}
      </div>
      {rows.length ? (
        <ul className="grid gap-3">
          {rows.map((m) => {
            const needsNotes = m.status === "SCHEDULED" && meetingTiming(m).ended;
            return (
              <li key={m.id}>
                <Link href={`/admin/meetings/${m.id}`} className="card grid gap-4 p-5 transition-transform duration-300 hover:-translate-y-0.5 md:grid-cols-[6.5rem_1fr_auto] md:items-center">
                  <span className="flex items-baseline gap-2 md:grid md:gap-0">
                    <span className="text-3xl font-semibold leading-none">{new Intl.DateTimeFormat("en-IN", { timeZone: m.timezone, day: "numeric" }).format(m.startsAt)}</span>
                    <span className="text-sm font-semibold uppercase tracking-wider text-slate">{new Intl.DateTimeFormat("en-IN", { timeZone: m.timezone, month: "short", year: "numeric" }).format(m.startsAt)}</span>
                  </span>
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{m.title}</span>
                    <span className="block text-sm text-slate">{m.client.companyName} · {meetingTypeLabel[m.type]} · {meetingModeLabel[m.mode]}</span>
                    <span className="block text-sm text-slate">{formatMeetingDate(m.startsAt, m.timezone)}, {formatMeetingTime(m.startsAt, m.endsAt, m.timezone)}</span>
                  </span>
                  <span className="md:justify-self-end">{needsNotes ? <span className="badge bg-[#fff3e6] text-[#a4520a]">Add notes</span> : <StatusBadge status={m.status} />}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="card"><EmptyState title={`No ${view} meetings`} body={view === "upcoming" ? "Schedule a discovery call, kickoff or review. Attendees get a calendar invitation by email." : "Meetings will appear here."} action={view === "upcoming" ? <Link href="/admin/meetings/new" className="btn btn-dark">Schedule a meeting</Link> : undefined} /></div>
      )}
      {pages > 1 ? (
        <nav aria-label="Pagination" className="mt-5 flex items-center justify-between">
          {page > 1 ? <Link href={`/admin/meetings?view=${view}&page=${page - 1}`} className="btn btn-light btn-sm">Previous</Link> : <span />}
          <span className="text-sm text-slate">Page {page} of {pages}</span>
          {page < pages ? <Link href={`/admin/meetings?view=${view}&page=${page + 1}`} className="btn btn-light btn-sm">Next</Link> : <span />}
        </nav>
      ) : null}
    </>
  );
}
