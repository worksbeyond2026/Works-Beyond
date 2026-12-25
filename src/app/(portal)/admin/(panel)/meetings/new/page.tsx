import type { Metadata } from "next";
import Link from "next/link";
import { requireAdmin } from "@/portal/server/auth/session";
import { schedulingOptions } from "@/portal/server/meetings/service";
import { PageHead } from "@/portal/components/ui";
import { MeetingForm } from "../MeetingForm";
import { scheduleMeetingAction } from "../actions";

export const metadata: Metadata = { title: "Schedule a meeting" };

export default async function NewMeetingPage({ searchParams }: { searchParams: Promise<{ clientId?: string; projectId?: string }> }) {
  const admin = await requireAdmin();
  const sp = await searchParams;
  const clients = await schedulingOptions(admin);
  const clientId = clients.some((c) => c.id === sp.clientId) ? sp.clientId! : "";
  return (
    <>
      <nav aria-label="Breadcrumb" className="mb-5 text-sm text-slate"><Link href="/admin/meetings" className="hover:text-ink">Meetings</Link> <span aria-hidden>/</span> New</nav>
      <PageHead eyebrow="Meetings" title="Schedule a meeting" intro="Invitations go out by email with a calendar file that works with Google Calendar, Outlook and Apple Calendar. A reminder is sent a day before." />
      <MeetingForm mode="new" action={scheduleMeetingAction} clients={clients}
        values={{ clientId, projectId: sp.projectId ?? "", type: "DISCOVERY", title: "", purpose: "", agenda: "", date: "", start: "11:00", end: "11:45", timezone: "Asia/Kolkata", mode: "VIDEO", meetingUrl: "", location: "", attendeeIds: [] }} />
    </>
  );
}
