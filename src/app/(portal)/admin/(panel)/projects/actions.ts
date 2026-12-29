"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getActor } from "@/portal/server/auth/session";
import { addMilestone, createProject, deleteMilestone, moveMilestone, postUpdate, recordFeedback, setMilestoneStatus, setProjectStatus, updateProject } from "@/portal/server/projects/service";
import { projectStatuses } from "@/portal/server/projects/rules";
import { setStartRules } from "@/portal/server/projects/automation";
import { toActionError, type ActionResult } from "@/portal/server/errors";
import { kickJobs } from "@/portal/server/jobs/kick";

const s = (f: FormData, k: string) => { const v = f.get(k); return typeof v === "string" ? v : undefined; };
export type Echo = Record<string, string | string[]>;
export type FormState = (ActionResult & { values?: Echo }) | null;
function echo(f: FormData): Echo {
  const out: Echo = {};
  for (const [k, v] of f.entries()) {
    if (typeof v !== "string" || k.startsWith("$")) continue;
    if (k === "serviceIds") out[k] = [...((out[k] as string[]) ?? []), v];
    else out[k] = v.slice(0, 8000);
  }
  return out;
}
const fail = (e: unknown, f: FormData): FormState => ({ ...toActionError(e), values: echo(f) });
const fields = (f: FormData) => ({
  name: s(f, "name"), summary: s(f, "summary"), serviceIds: f.getAll("serviceIds").map(String), startDate: s(f, "startDate"),
  dueDate: s(f, "dueDate"), budget: s(f, "budget"), internalNotes: s(f, "internalNotes"),
});

export async function createProjectAction(_p: FormState, f: FormData): Promise<FormState> {
  let id: string;
  try {
    id = (await createProject(await getActor(), { ...fields(f), clientId: s(f, "clientId") })).id;
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/projects/${id}?created=1`);
}

export async function updateProjectAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await updateProject(await getActor(), id, { ...fields(f), version: s(f, "version") });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/projects/${id}`);
  return { ok: true, message: "Project saved." };
}

export async function setProjectStatusAction(id: string, _p: ActionResult | null, f: FormData): Promise<ActionResult> {
  const next = projectStatuses.find((x) => x === f.get("status"));
  if (!next) return { ok: false, error: "Choose a status." };
  try {
    await setProjectStatus(await getActor(), id, next);
  } catch (e) {
    return toActionError(e);
  }
  kickJobs();
  revalidatePath(`/admin/projects/${id}`);
  return { ok: true, message: "Status updated." };
}

export async function addMilestoneAction(projectId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await addMilestone(await getActor(), projectId, { title: s(f, "title"), description: s(f, "description"), dueDate: s(f, "dueDate") });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true, message: "Milestone added." };
}

export async function milestoneAction(projectId: string, milestoneId: string, op: "PENDING" | "IN_PROGRESS" | "DONE" | "up" | "down" | "delete"): Promise<ActionResult> {
  try {
    const actor = await getActor();
    if (op === "up" || op === "down") await moveMilestone(actor, milestoneId, op);
    else if (op === "delete") await deleteMilestone(actor, milestoneId);
    else if (op === "PENDING" || op === "IN_PROGRESS" || op === "DONE") await setMilestoneStatus(actor, milestoneId, op);
    else return { ok: false, error: "Unknown action." };
  } catch (e) {
    return toActionError(e);
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true };
}

export async function recordFeedbackAction(projectId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await recordFeedback(await getActor(), projectId, { rating: s(f, "rating"), comment: s(f, "comment"), from: s(f, "from"), mayQuote: f.get("mayQuote") === "on" });
  } catch (e) {
    return fail(e, f);
  }
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true, message: "Feedback recorded." };
}

export async function postUpdateAction(projectId: string, _p: FormState, f: FormData): Promise<FormState> {
  try {
    await postUpdate(await getActor(), projectId, { title: s(f, "title"), body: s(f, "body"), visibility: s(f, "visibility") === "INTERNAL" ? "INTERNAL" : "CLIENT" });
  } catch (e) {
    return fail(e, f);
  }
  kickJobs();
  revalidatePath(`/admin/projects/${projectId}`);
  return { ok: true, message: "Update posted." };
}

export async function startRulesAction(id: string, _p: FormState, f: FormData): Promise<FormState> {
  const actor = await getActor();
  try { await setStartRules(actor, id, Object.fromEntries([...f.entries()].filter(([, v]) => typeof v === "string"))); } catch (e) { return fail(e, f); }
  kickJobs();
  revalidatePath(`/admin/projects/${id}`);
  redirect(`/admin/projects/${id}?done=rules`);
}
