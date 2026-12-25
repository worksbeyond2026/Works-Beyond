"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

export function ResponseForms({ respond, version, contentHash, kind, defaultName, defaultDesignation, total }: {
  respond: (s: FormState, f: FormData) => Promise<FormState>; version: number; contentHash: string; kind: string; defaultName: string; defaultDesignation: string; total: string;
}) {
  const [mode, setMode] = useState<"accept" | "reject" | null>(null);
  const [state, formAction] = useActionState(respond, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const echoed = state && !state.ok ? state.values : undefined;
  if (state?.ok) return <p role="status" className="alert alert-success">{state.message}</p>;
  return (
    <div className="grid gap-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className={`btn ${mode === "accept" ? "btn-orange" : "btn-dark"}`} aria-expanded={mode === "accept"} onClick={() => setMode("accept")}>Accept</button>
        <button type="button" className="btn btn-light" aria-expanded={mode === "reject"} onClick={() => setMode("reject")}>Decline</button>
      </div>
      {mode ? (
        <form action={formAction} className="grid gap-4 rounded-2xl bg-panel p-5" noValidate>
          <input type="hidden" name="decision" value={mode} />
          <input type="hidden" name="version" value={version} />
          <input type="hidden" name="contentHash" value={contentHash} />
          {mode === "accept" ? (
            <>
              <p className="text-sm">You are accepting version {version} of this {kind.toLowerCase()}, for <strong>{total}</strong>.</p>
              <Field name="fullName" label="Your full name" required error={err("fullName")}><input id="fullName" name="fullName" className="input" defaultValue={typeof echoed?.fullName === "string" ? echoed.fullName : defaultName} maxLength={120} autoComplete="name" /></Field>
              <Field name="designation" label="Your role" hint="Optional" error={err("designation")}><input id="designation" name="designation" className="input" defaultValue={typeof echoed?.designation === "string" ? echoed.designation : defaultDesignation} maxLength={120} autoComplete="organization-title" /></Field>
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" name="consent" className="mt-0.5 h-4 w-4 accent-[#f2521d]" />
                <span>I have read this {kind.toLowerCase()} and I accept it on behalf of my company. I understand my name, the time and this exact version are recorded.</span>
              </label>
              {err("consent") ? <p className="field-error">{err("consent")}</p> : null}
            </>
          ) : (
            <Field name="reason" label="What should we know?" hint="Optional, but it helps us send something better." error={err("reason")}><textarea id="reason" name="reason" className="input min-h-24" maxLength={2000} defaultValue={typeof echoed?.reason === "string" ? echoed.reason : ""} /></Field>
          )}
          <FormAlert state={state} />
          <div className="flex flex-wrap gap-2">
            <SubmitButton className={mode === "accept" ? "btn btn-orange" : "btn btn-dark"} pendingText="Recording">{mode === "accept" ? `Accept ${kind.toLowerCase()}` : "Decline"}</SubmitButton>
            <button type="button" className="btn btn-light" onClick={() => setMode(null)}>Cancel</button>
          </div>
        </form>
      ) : null}
    </div>
  );
}

export function FeedbackForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 grid gap-2">
      <label htmlFor="fb" className="sr-only">Ask a question or request a change</label>
      <textarea id="fb" name="body" className="input min-h-24" maxLength={4000} placeholder="Ask a question or tell us what to change" defaultValue={state && !state.ok && typeof state.values?.body === "string" ? state.values.body : ""} />
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-light btn-sm" pendingText="Sending">Send to Works Beyond</SubmitButton></div>
    </form>
  );
}
