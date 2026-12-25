"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { archiveDocument, createDocument, createTemplate, retryRender, saveDocumentVersion, saveTemplateVersion, setTemplateFlags, shareDocument } from "@/portal/server/documents/service";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { fail, str, type FormState } from "@/portal/server/forms/echo";
import { kickJobs } from "@/portal/server/jobs/kick";

export async function createDocumentAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createDocument(await getActor(), { templateId: str(f, "templateId"), clientId: str(f, "clientId"), projectId: str(f, "projectId"), title: str(f, "title") })).id;
  } catch (e) {
    return fail(e, f);
  }
  kickJobs();
  redirect(`/admin/documents/${id}?created=1`);
}

export async function saveDocumentAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await saveDocumentVersion(await getActor(), id, { body: str(f, "body") });
  } catch (e) {
    return fail(e, f);
  }
  kickJobs();
  redirect(`/admin/documents/${id}?saved=1`);
}

export async function documentOpAction(id: string, op: "share" | "archive" | "retry", versionId?: string): Promise<ActionResult> {
  try {
    const actor = await getActor();
    if (op === "share") await shareDocument(actor, id);
    else if (op === "archive") await archiveDocument(actor, id);
    else if (op === "retry" && versionId) await retryRender(actor, versionId);
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  revalidatePath(`/admin/documents/${id}`);
  return { ok: true, message: op === "share" ? "Shared with the client. They have been emailed." : op === "archive" ? "Archived." : "Trying again." };
}

export async function createTemplateAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createTemplate(await getActor(), { type: str(f, "type"), name: str(f, "name"), description: str(f, "description"), body: str(f, "body") })).id;
  } catch (e) {
    return fail(e, f);
  }
  redirect(`/admin/templates/${id}?created=1`);
}

export async function saveTemplateAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await saveTemplateVersion(await getActor(), id, { body: str(f, "body"), changeNote: str(f, "changeNote") });
  } catch (e) {
    return fail(e, f);
  }
  redirect(`/admin/templates/${id}?saved=1`);
}

export async function templateFlagAction(id: string, flags: { active?: boolean; legalReviewed?: boolean }): Promise<ActionResult> {
  try {
    await setTemplateFlags(await getActor(), id, flags);
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/templates/${id}`);
  return { ok: true };
}
