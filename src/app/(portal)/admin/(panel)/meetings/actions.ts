"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { cancelMeeting, completeMeeting, createSummaryDocument, rescheduleMeeting, scheduleMeeting, setActionDone } from "@/portal/server/meetings/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

const fields = (f: FormData) => ({
  clientId: str(f, "clientId"), projectId: str(f, "projectId"), type: str(f, "type"), title: str(f, "title"), purpose: str(f, "purpose"), agenda: str(f, "agenda"),
  date: str(f, "date"), start: str(f, "start"), end: str(f, "end"), timezone: str(f, "timezone"), mode: str(f, "mode"), meetingUrl: str(f, "meetingUrl"),
  location: str(f, "location"), attendeeIds: f.getAll("attendeeIds").map(String), version: str(f, "version"),
});

export async function scheduleMeetingAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await scheduleMeeting(await getActor(), fields(f))).id;
  } catch (e) {
    return fail(e, f, ["attendeeIds"]);
  }
  kickJobs();
  revalidatePath("/admin", "layout");
  redirect(`/admin/meetings/${id}?scheduled=1`);
}

export async function rescheduleMeetingAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await rescheduleMeeting(await getActor(), id, fields(f));
  } catch (e) {
    return fail(e, f, ["attendeeIds"]);
  }
  kickJobs();
  revalidatePath(`/admin/meetings/${id}`);
  redirect(`/admin/meetings/${id}?saved=1`);
}

export async function cancelMeetingAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await cancelMeeting(await getActor(), id, { reason: str(f, "reason") });
  } catch (e) {
    return fail(e, f);
  }
  kickJobs();
  revalidatePath(`/admin/meetings/${id}`);
  redirect(`/admin/meetings/${id}?cancelled=1`);
}

export async function completeMeetingAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await completeMeeting(await getActor(), id, {
      summary: str(f, "summary"), requirements: str(f, "requirements"), deliverables: str(f, "deliverables"), decisions: str(f, "decisions"),
      timeline: str(f, "timeline"), nextSteps: str(f, "nextSteps"), actions: str(f, "actions"), internalNotes: str(f, "internalNotes"), version: str(f, "version"),
    });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/meetings/${id}`);
  redirect(`/admin/meetings/${id}?notes=1`);
}

export async function actionDoneAction(meetingId: string, actionId: string, done: boolean): Promise<ActionResult> {
  try {
    await setActionDone(await getActor(), actionId, done);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/meetings/${meetingId}`);
  return { ok: true };
}

export async function summaryDocumentAction(id: string): Promise<ActionResult> {
  let docId: string;
  try {
    docId = (await createSummaryDocument(await getActor(), id)).id;
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  redirect(`/admin/documents/${docId}`);
}
