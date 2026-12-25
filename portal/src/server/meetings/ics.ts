/**
 * iCalendar (RFC 5545) invitations. A stable UID plus an increasing SEQUENCE lets Google Calendar,
 * Outlook and Apple Calendar update or cancel the same event when we reschedule or cancel.
 */
const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");

/** Folds lines at 75 octets as the standard requires (multi-byte safe). */
function fold(line: string) {
  const bytes = Buffer.from(line, "utf8");
  if (bytes.length <= 75) return line;
  const out: string[] = [];
  let cur = "";
  for (const ch of line) {
    if (Buffer.byteLength(cur + ch, "utf8") > (out.length ? 74 : 75)) { out.push(cur); cur = ""; }
    cur += ch;
  }
  out.push(cur);
  return out.join("\r\n ");
}

export type IcsEvent = {
  uid: string; sequence: number; method: "REQUEST" | "CANCEL"; title: string; description: string;
  start: Date; end: Date; location?: string | null; url?: string | null;
  organizer: { name: string; email: string }; attendees: { name: string; email: string }[];
};

export function buildIcs(e: IcsEvent) {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Works Beyond//Client Portal//EN", "CALSCALE:GREGORIAN", `METHOD:${e.method}`,
    "BEGIN:VEVENT",
    `UID:${e.uid}`, `SEQUENCE:${e.sequence}`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(e.start)}`, `DTEND:${stamp(e.end)}`,
    `SUMMARY:${esc(e.title)}`, `DESCRIPTION:${esc(e.description)}`,
    ...(e.location ? [`LOCATION:${esc(e.location)}`] : e.url ? [`LOCATION:${esc(e.url)}`] : []),
    ...(e.url ? [`URL:${esc(e.url)}`] : []),
    `ORGANIZER;CN=${esc(e.organizer.name)}:mailto:${e.organizer.email}`,
    ...e.attendees.map((a) => `ATTENDEE;CN=${esc(a.name)};ROLE=REQ-PARTICIPANT;PARTSTAT=NEEDS-ACTION;RSVP=TRUE:mailto:${a.email}`),
    `STATUS:${e.method === "CANCEL" ? "CANCELLED" : "CONFIRMED"}`, "TRANSP:OPAQUE",
    ...(e.method === "REQUEST" ? ["BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Reminder", "TRIGGER:-PT15M", "END:VALARM"] : []),
    "END:VEVENT", "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}
