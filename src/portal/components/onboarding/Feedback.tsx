"use client";
import { useActionState } from "react";
import { FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

const LABELS = ["Poor", "Below expectations", "Good", "Very good", "Excellent"];

/** Project feedback after completion: a 1 to 5 rating, an optional comment, and separate consent to quote it. */
export function FeedbackForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  const v = state && !state.ok ? state.values ?? {} : {};
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} noValidate className="grid gap-5">
      <fieldset aria-describedby={err("rating") ? "fb-rating-error" : undefined}>
        <legend className="label">How did we do?</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {LABELS.map((l, i) => (
            <label key={l} className="chip-check"><input type="radio" name="rating" value={i + 1} defaultChecked={v.rating === String(i + 1)} className="sr-only" /><span>{i + 1} · {l}</span></label>
          ))}
        </div>
        {err("rating") ? <p id="fb-rating-error" className="field-error">{err("rating")}</p> : null}
      </fieldset>
      <div>
        <label htmlFor="fb-comment" className="label">What went well, and what could we do better?</label>
        <textarea id="fb-comment" name="comment" rows={4} maxLength={4000} className="input" defaultValue={typeof v.comment === "string" ? v.comment : ""} />
        <p className="hint">This goes only to the Works Beyond team.</p>
      </div>
      <label className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="mayQuote" className="mt-1 h-4 w-4 accent-[var(--color-orange)]" defaultChecked={v.mayQuote === "on"} /><span>Works Beyond may quote my comment publicly, with my name and company. Optional.</span></label>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Sending">Send feedback</SubmitButton></div>
    </form>
  );
}
