import type { Metadata } from "next";
import Link from "next/link";
import { requireClient } from "@/portal/server/auth/session";
import { listOwnMeetings } from "@/portal/server/meetings/service";
import { formatMeetingDate, formatMeetingTime, meetingModeLabel, meetingTiming, meetingTypeLabel } from "@/portal/server/meetings/time";
import { EmptyState, StatusBadge } from "@/portal/components/ui";

export const metadata: Metadata = { title: "Meetings" };

export default async function PortalMeetings() {
  const me = await requireClient();
  const all = await listOwnMeetings(me);
  const upcoming = all.filter((m) => m.status === "SCHEDULED" && !meetingTiming(m).ended).reverse();
  const past = all.filter((m) => !upcoming.includes(m));
  const row = (m: (typeof all)[number]) => (
    <li key={m.id}>
      <Link href={`/portal/meetings/${m.id}`} className="card grid gap-4 p-5 transition-transform duration-300 hover:-translate-y-0.5 sm:grid-cols-[5.5rem_1fr_auto] sm:items-center">
        <span className="flex items-baseline gap-2 sm:grid sm:gap-0">
          <span className="text-3xl font-semibold leading-none">{new Intl.DateTimeFormat("en-IN", { timeZone: m.timezone, day: "numeric" }).format(m.startsAt)}</span>
          <span className="text-sm font-semibold uppercase tracking-wider text-slate">{new Intl.DateTimeFormat("en-IN", { timeZone: m.timezone, month: "short" }).format(m.startsAt)}</span>
        </span>
        <span className="min-w-0">
          <span className="block truncate text-lg font-semibold">{m.title}</span>
          <span className="block text-sm text-slate">{meetingTypeLabel[m.type]} · {meetingModeLabel[m.mode]}</span>
          <span className="block text-sm text-slate">{formatMeetingDate(m.startsAt, m.timezone)}, {formatMeetingTime(m.startsAt, m.endsAt, m.timezone)}</span>
        </span>
        {m.status !== "SCHEDULED" ? <span className="sm:justify-self-end"><StatusBadge status={m.status} /></span> : null}
      </Link>
    </li>
  );
  return (
    <>
      <p className="eyebrow">Meetings</p>
      <h1 className="mt-2 text-[clamp(1.9rem,3.2vw,2.6rem)] font-semibold">Your meetings</h1>
      {all.length ? (
        <>
          <h2 className="mt-8 text-lg font-semibold">Coming up</h2>
          {upcoming.length ? <ul className="mt-3 grid gap-3">{upcoming.map(row)}</ul> : <p className="mt-2 text-slate">Nothing scheduled right now.</p>}
          {past.length ? <><h2 className="mt-10 text-lg font-semibold">Earlier</h2><ul className="mt-3 grid gap-3">{past.map(row)}</ul></> : null}
        </>
      ) : (
        <div className="card mt-8"><EmptyState title="No meetings yet" body="When we schedule a call with you, it appears here with the link, agenda and, afterwards, the summary." /></div>
      )}
    </>
  );
}
