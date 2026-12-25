"use client";
import { useActionState, useState, useTransition } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { actionDoneAction, summaryDocumentAction } from "../actions";

const val = (state: FormState, k: string, fallback: string) => { const x = state && !state.ok ? state.values?.[k] : undefined; return typeof x === "string" ? x : fallback; };

export type NotesValues = { summary: string; requirements: string; deliverables: string; decisions: string; timeline: string; nextSteps: string; actions: string; internalNotes: string; version: number };

export function NotesForm({ action, values, editing }: { action: (s: FormState, f: FormData) => Promise<FormState>; values: NotesValues; editing: boolean }) {
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const area = (name: keyof NotesValues, label: string, hint: string, rows = "min-h-28") => (
    <Field name={`n-${name}`} label={label} hint={hint} error={err(name)}>
      <textarea id={`n-${name}`} name={name} className={`input ${rows}`} defaultValue={val(state, name, String(values[name]))} maxLength={8000} />
    </Field>
  );
  return (
    <form action={formAction} className="grid gap-5" noValidate>
      <input type="hidden" name="version" value={values.version} />
      {area("summary", "Summary", "A short paragraph the client will read.", "min-h-32")}
      <div className="grid gap-5 md:grid-cols-2">
        {area("requirements", "Requirements discussed", "One per line.")}
        {area("deliverables", "Agreed deliverables", "One per line.")}
        {area("decisions", "Decisions", "One per line.")}
        {area("timeline", "Tentative timeline", "Optional.")}
      </div>
      {area("actions", "Action items", "One per line. Add the owner and due date after bars: Share brand assets | client | 2027-02-05")}
      {area("nextSteps", "Next steps", "Optional. For example: we will send a proposal.")}
      <div className="rounded-2xl bg-[#fff8f3] p-4">{area("internalNotes", "Internal notes", "Only your team sees these. Never shown to the client or in documents.")}</div>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Saving">{editing ? "Save corrected notes" : "Complete meeting"}</SubmitButton></div>
    </form>
  );
}

export function CancelForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  const [open, setOpen] = useState(false);
  if (state?.ok) return <FormAlert state={state} />;
  if (!open) return <button type="button" className="btn btn-light btn-sm mt-4 w-full" onClick={() => setOpen(true)}>Cancel meeting</button>;
  return (
    <form action={formAction} className="mt-4 grid gap-3">
      <Field name="reason" label="Reason for the client" hint="Optional. Included in the cancellation email.">
        <textarea id="reason" name="reason" className="input min-h-24" maxLength={1000} defaultValue={val(state, "reason", "")} />
      </Field>
      <FormAlert state={state} />
      <div className="flex gap-2">
        <SubmitButton className="btn btn-danger btn-sm" pendingText="Cancelling">Cancel and notify</SubmitButton>
        <button type="button" className="btn btn-light btn-sm" onClick={() => setOpen(false)}>Keep it</button>
      </div>
    </form>
  );
}

export function ActionToggle({ meetingId, actionId, done }: { meetingId: string; actionId: string; done: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <span className="flex flex-col items-end">
      <button type="button" className={`btn btn-sm ${done ? "btn-light" : "btn-dark"}`} disabled={pending}
        onClick={() => start(async () => { const r = await actionDoneAction(meetingId, actionId, !done); setError(r.ok ? null : r.error); })}>
        {done ? "Reopen" : "Mark done"}
      </button>
      {error ? <span role="alert" className="text-sm text-danger">{error}</span> : null}
    </span>
  );
}

export function SummaryButton({ meetingId, label }: { meetingId: string; label: string }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="grid gap-2">
      <button type="button" className="btn btn-orange btn-sm" disabled={pending} aria-busy={pending}
        onClick={() => start(async () => { const r = await summaryDocumentAction(meetingId); if (r && !r.ok) setError(r.error); })}>
        {pending ? "Preparing" : label}
      </button>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
