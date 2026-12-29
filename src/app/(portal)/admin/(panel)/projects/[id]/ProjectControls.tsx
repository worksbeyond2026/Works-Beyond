"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";
import { milestoneAction, type FormState } from "../actions";

export function ProjectStatusForm({ action, current, options }: { action: (s: ActionResult | null, f: FormData) => Promise<ActionResult>; current: string; options: (readonly [string, string])[] }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 grid gap-3">
      <label htmlFor="pstatus" className="sr-only">New status</label>
      <select id="pstatus" name="status" className="input" defaultValue="">
        <option value="" disabled>Currently {current.toLowerCase()}. Move to...</option>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
      <FormAlert state={state} />
      <SubmitButton className="btn btn-dark btn-sm" pendingText="Updating">Update status</SubmitButton>
    </form>
  );
}

export function MilestoneControls({ projectId, milestoneId, status, first, last }: { projectId: string; milestoneId: string; status: string; first: boolean; last: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (op: Parameters<typeof milestoneAction>[2]) => start(async () => { const r = await milestoneAction(projectId, milestoneId, op); setError(r.ok ? null : r.error); });
  return (
    <div className="flex flex-col items-start gap-1 md:items-end">
      <div className="flex flex-wrap items-center gap-1.5">
        {status !== "DONE" ? <button type="button" className="btn btn-dark btn-sm" disabled={pending} onClick={() => run("DONE")}>Mark done</button> : <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run("PENDING")}>Reopen</button>}
        {status === "PENDING" ? <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run("IN_PROGRESS")}>Start</button> : null}
        <button type="button" className="btn btn-light btn-sm !px-3" disabled={pending || first} onClick={() => run("up")} aria-label="Move up">↑</button>
        <button type="button" className="btn btn-light btn-sm !px-3" disabled={pending || last} onClick={() => run("down")} aria-label="Move down">↓</button>
        {status !== "DONE" ? <button type="button" className="btn btn-danger btn-sm !px-3" disabled={pending} aria-label="Remove milestone" onClick={() => { if (confirm("Remove this milestone?")) run("delete"); }}>✕</button> : null}
      </div>
      {error ? <p role="alert" className="text-sm font-medium text-danger">{error}</p> : null}
    </div>
  );
}

function useResetOnSuccess(state: FormState) {
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state?.ok) ref.current?.reset(); }, [state]);
  return ref;
}
const valueOf = (state: FormState, k: string) => { const x = state && !state.ok ? state.values?.[k] : undefined; return typeof x === "string" ? x : undefined; };

export function AddMilestoneForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form ref={ref} action={formAction} className="mt-5 grid gap-3 rounded-2xl border border-dashed border-line p-4 md:grid-cols-[1fr_11rem_auto] md:items-start" noValidate>
      <Field name="ms-title" label="New milestone" error={err("title")}><input id="ms-title" name="title" defaultValue={valueOf(state, "title")} className="input" placeholder="Design approved" /></Field>
      <Field name="ms-due" label="Due date" error={err("dueDate")}><input id="ms-due" name="dueDate" type="date" defaultValue={valueOf(state, "dueDate")} className="input" /></Field>
      <div className="md:pt-[1.65rem]"><SubmitButton className="btn btn-dark" pendingText="Adding">Add</SubmitButton></div>
      {state && !state.ok && !state.fields ? <p role="alert" className="alert alert-error md:col-span-3">{state.error}</p> : null}
    </form>
  );
}

/** The client's feedback, as they sent it by WhatsApp or email. */
export function FeedbackForm({ action, from, current }: { action: (s: FormState, f: FormData) => Promise<FormState>; from: string; current?: { rating: number; comment: string | null; from: string; mayQuote: boolean } }) {
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const rating = valueOf(state, "rating") ?? (current ? String(current.rating) : "");
  return (
    <form action={formAction} className="mt-4 grid gap-4" noValidate>
      <fieldset aria-describedby={err("rating") ? "fb-rating-error" : undefined}>
        <legend className="label">Rating</legend>
        <div className="flex flex-wrap gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="chip-check"><input type="radio" name="rating" value={n} defaultChecked={rating === String(n)} className="sr-only" /><span>{n} of 5</span></label>
          ))}
        </div>
        {err("rating") ? <p id="fb-rating-error" className="field-error">{err("rating")}</p> : null}
      </fieldset>
      <Field name="fb-from" label="From" error={err("from")}><input id="fb-from" name="from" defaultValue={valueOf(state, "from") ?? current?.from ?? from} className="input" maxLength={120} /></Field>
      <Field name="fb-comment" label="What they said" error={err("comment")}><textarea id="fb-comment" name="comment" defaultValue={valueOf(state, "comment") ?? current?.comment ?? ""} className="input" maxLength={4000} placeholder="Paste their message" /></Field>
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="mayQuote" defaultChecked={current?.mayQuote ?? false} className="mt-0.5 accent-[#f2521d]" /> They agreed we may quote this publicly</label>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-dark btn-sm" pendingText="Saving">{current ? "Save changes" : "Record feedback"}</SubmitButton></div>
    </form>
  );
}

export function PostUpdateForm({ action, clientCanSee }: { action: (s: FormState, f: FormData) => Promise<FormState>; clientCanSee: boolean }) {
  const [state, formAction] = useActionState(action, null);
  const ref = useResetOnSuccess(state);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form ref={ref} action={formAction} className="mt-5 grid gap-4" noValidate>
      <Field name="up-title" label="Title" error={err("title")}><input id="up-title" name="title" defaultValue={valueOf(state, "title")} className="input" placeholder="Homepage design is ready for review" /></Field>
      <Field name="up-body" label="Update" error={err("body")}><textarea id="up-body" name="body" defaultValue={valueOf(state, "body")} className="input" maxLength={8000} /></Field>
      <fieldset className="flex flex-wrap gap-4 text-sm font-medium">
        <legend className="sr-only">Who can see this</legend>
        <label className="flex items-center gap-2"><input type="radio" name="visibility" value="CLIENT" defaultChecked={valueOf(state, "visibility") !== "INTERNAL"} className="accent-[#f2521d]" /> Share with the client{clientCanSee ? " (they get an email)" : " (when the project leaves draft)"}</label>
        <label className="flex items-center gap-2"><input type="radio" name="visibility" value="INTERNAL" defaultChecked={valueOf(state, "visibility") === "INTERNAL"} className="accent-[#f2521d]" /> Internal note</label>
      </fieldset>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange btn-sm" pendingText="Posting">Post update</SubmitButton></div>
    </form>
  );
}
