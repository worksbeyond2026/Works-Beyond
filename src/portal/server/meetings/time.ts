/** Time zones offered when scheduling. Times are stored in UTC and shown in the meeting's zone. */
export const meetingTimezones = ["Asia/Kolkata", "Asia/Dubai", "Asia/Singapore", "Europe/London", "Europe/Berlin", "America/New_York", "America/Los_Angeles", "Australia/Sydney"] as const;
export type MeetingTz = (typeof meetingTimezones)[number];

/** Offset of `tz` from UTC at instant `at`, in minutes (e.g. +330 for India). */
function offsetMinutes(tz: string, at: Date) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at).map((p) => [p.type, p.value]));
  const asUtc = Date.UTC(+parts.year!, +parts.month! - 1, +parts.day!, +parts.hour!, +parts.minute!, +parts.second!);
  return Math.round((asUtc - at.getTime()) / 60000);
}

/** "2027-01-15" + "14:30" in `tz` to a UTC Date (handles daylight saving zones). */
export function zonedToUtc(date: string, time: string, tz: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const [hh, mm] = time.split(":").map(Number) as [number, number];
  if (hh > 23 || mm > 59) return null;
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  let t = guess - offsetMinutes(tz, new Date(guess)) * 60000;
  t = guess - offsetMinutes(tz, new Date(t)) * 60000; // second pass settles DST edges
  const out = new Date(t);
  return Number.isNaN(out.getTime()) ? null : out;
}

/** UTC Date to { date: "2027-01-15", time: "14:30" } in `tz`, for form inputs. */
export function utcToZoned(at: Date, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(at).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

export const formatMeetingDate = (at: Date, tz: string) => new Intl.DateTimeFormat("en-IN", { timeZone: tz, weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(at);
export const formatMeetingTime = (start: Date, end: Date, tz: string) => {
  const f = new Intl.DateTimeFormat("en-IN", { timeZone: tz, hour: "numeric", minute: "2-digit" });
  return `${f.format(start)} to ${f.format(end)} (${tz})`;
};

export const meetingTypes = ["DISCOVERY", "REQUIREMENTS", "KICKOFF", "REVIEW", "FEEDBACK", "HANDOVER", "FOLLOW_UP"] as const;
export const meetingTypeLabel: Record<(typeof meetingTypes)[number], string> = {
  DISCOVERY: "Discovery meeting", REQUIREMENTS: "Requirements discussion", KICKOFF: "Project kickoff", REVIEW: "Project review",
  FEEDBACK: "Feedback meeting", HANDOVER: "Final handover", FOLLOW_UP: "Follow-up meeting",
};
export const meetingModeLabel = { VIDEO: "Video call", PHONE: "Phone call", IN_PERSON: "In person" } as const;

/** Where a meeting is in time, judged at request time on the server. */
export function meetingTiming(m: { startsAt: Date; endsAt: Date }, at: number = Date.now()) {
  return { started: m.startsAt.getTime() <= at, ended: m.endsAt.getTime() < at };
}
