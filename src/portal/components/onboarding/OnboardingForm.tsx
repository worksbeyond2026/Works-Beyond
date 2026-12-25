"use client";
import { useActionState, type ReactNode } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { Question } from "@/portal/server/onboarding/forms";

export type OnboardingState = { ok: boolean; message?: string; error?: string; fields?: Record<string, string>; values?: Record<string, string | string[]>; version?: number } | null;
type Action = (s: OnboardingState, f: FormData) => Promise<OnboardingState>;

/**
 * The client's requirement form. "Save" keeps a draft for the whole team; "Send in" checks the required
 * answers and hands the form to Works Beyond. Typed values survive every submit (React 19 resets forms).
 */
export function OnboardingFormView({ action, questions, answers, version, files }: {
  action: Action; questions: Question[]; answers: Record<string, string | string[]>; version: number; files: ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  const values = state?.values ?? answers;
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const one = (k: string) => { const v = values[k]; return typeof v === "string" ? v : ""; };
  const many = (k: string) => { const v = values[k]; return Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []; };
  return (
    <form action={formAction} noValidate className="grid gap-6">
      <input type="hidden" name="version" value={state?.version ?? version} />
      {questions.map((q) => {
        const id = `ob-${q.key}`;
        const described = err(q.key) ? `${id}-error` : q.hint ? `${id}-hint` : undefined;
        if (q.type === "files") return <div key={q.key}><p className="label">{q.label}</p>{q.hint ? <p className="hint">{q.hint}</p> : null}<div className="mt-3">{files}</div></div>;
        if (q.type === "multi") {
          return (
            <fieldset key={q.key} aria-describedby={described} aria-invalid={err(q.key) ? true : undefined}>
              <legend className="label">{q.label}{q.required ? <span className="text-ember"> *</span> : null}</legend>
              {q.hint ? <p id={`${id}-hint`} className="hint">{q.hint}</p> : null}
              <div className="mt-3 flex flex-wrap gap-2">
                {q.options?.map((o) => (
                  <label key={o} className="chip-check">
                    <input type="checkbox" name={q.key} value={o} defaultChecked={many(q.key).includes(o)} className="sr-only peer" />
                    <span>{o}</span>
                  </label>
                ))}
              </div>
              {err(q.key) ? <p id={`${id}-error`} className="field-error">{err(q.key)}</p> : null}
            </fieldset>
          );
        }
        const common = { id, name: q.key, "aria-invalid": err(q.key) ? true : undefined, "aria-describedby": described, defaultValue: one(q.key) };
        return (
          <Field key={q.key} name={id} label={q.label} error={err(q.key)} hint={q.hint} required={q.required}>
            {q.type === "textarea" ? <textarea {...common} className="input" rows={4} maxLength={q.max} />
              : q.type === "select" ? <select {...common} className="input"><option value="">Choose one</option>{q.options?.map((o) => <option key={o} value={o}>{o}</option>)}</select>
              : <input {...common} className="input" type={q.type === "url" ? "url" : q.type === "date" ? "date" : "text"} maxLength={q.max} />}
          </Field>
        );
      })}
      <FormAlert state={state} />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <SubmitButton name="intent" value="submit" className="btn btn-orange" pendingText="Sending">Send in</SubmitButton>
        <SubmitButton name="intent" value="save" className="btn btn-light" pendingText="Saving">Save and finish later</SubmitButton>
        <p className="text-sm text-slate">Anyone on your team can continue a saved form.</p>
      </div>
    </form>
  );
}
