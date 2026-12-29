"use client";
import { useActionState, useState, type ReactNode } from "react";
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
  // React resets a form after each submit, and a select or checkbox does not take its new default
  // back. Remounting the fields on every answer from the server restores exactly what was sent.
  const [seen, setSeen] = useState(state);
  const [round, setRound] = useState(0);
  if (state !== seen) { setSeen(state); setRound(round + 1); }
  const values = state?.values ?? answers;
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const one = (k: string) => { const v = values[k]; return typeof v === "string" ? v : ""; };
  const many = (k: string) => { const v = values[k]; return Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []; };
  const field = (q: Question) => {
        const id = `ob-${q.key}`;
        const described = err(q.key) ? `${id}-error` : q.hint ? `${id}-hint` : undefined;
        if (q.type === "files") return <div key={q.key} className="sm:col-span-2"><p className="label">{q.label}</p>{q.hint ? <p className="hint">{q.hint}</p> : null}<div className="mt-3">{files}</div></div>;
        if (q.type === "multi") {
          return (
            <fieldset key={q.key} className="sm:col-span-2" aria-describedby={described} aria-invalid={err(q.key) ? true : undefined}>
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
          <div key={q.key} className={q.half ? "" : "sm:col-span-2"}><Field name={id} label={q.label} error={err(q.key)} hint={q.hint} required={q.required}>
            {q.type === "textarea" ? <textarea {...common} className="input" rows={4} maxLength={q.max} />
              : q.type === "select" ? <select {...common} className="input"><option value="">Choose one</option>{q.options?.map((o) => <option key={o} value={o}>{o}</option>)}</select>
              : <input {...common} className="input" type={q.type === "url" ? "url" : q.type === "date" ? "date" : "text"} maxLength={q.max} />}
          </Field></div>
        );
      };
  // Questions grouped into steps by their `section` heading.
  const steps: { title?: string; items: Question[] }[] = [];
  for (const q of questions) {
    if (q.section || !steps.length) steps.push({ title: q.section, items: [] });
    steps[steps.length - 1]!.items.push(q);
  }
  return (
    <form action={formAction} noValidate className="grid gap-6">
      <input type="hidden" name="version" value={state?.version ?? version} />
      <div key={round} className="grid gap-6">
      {steps.map((st, i) => (
        <section key={st.title ?? i} className={i ? "border-t border-line pt-6" : ""} aria-labelledby={st.title ? `ob-step-${i}` : undefined}>
          {st.title ? <h2 id={`ob-step-${i}`} className="mb-4 flex items-center gap-3 text-lg font-semibold"><span aria-hidden className="grid h-7 w-7 place-items-center rounded-full bg-ink text-xs font-bold text-white">{i + 1}</span>{st.title}</h2> : null}
          <div className="grid gap-5 sm:grid-cols-2">{st.items.map(field)}</div>
        </section>
      ))}
      <section className="rounded-2xl bg-panel p-5 ring-1 ring-line" aria-labelledby="ob-sign">
        <h2 id="ob-sign" className="text-lg font-semibold">Confirm and sign</h2>
        <p className="mt-1 text-sm text-slate">Needed only when you send the form in. Typing your name counts as your signature on these answers.</p>
        <div className="mt-4 grid gap-4">
          <Field name="ob-confirmName" label="Your full name" error={err("confirmName")}>
            <input id="ob-confirmName" name="confirmName" defaultValue={one("confirmName")} autoComplete="name" className="input" maxLength={120} aria-invalid={err("confirmName") ? true : undefined} aria-describedby={err("confirmName") ? "ob-confirmName-error" : undefined} />
          </Field>
          <div>
            <label className="flex items-start gap-2.5 text-[.95rem]">
              <input type="checkbox" name="confirm" defaultChecked={one("confirm") === "on"} className="mt-1 h-4 w-4 flex-none accent-[#f2521d]" aria-invalid={err("confirm") ? true : undefined} aria-describedby={err("confirm") ? "ob-confirm-error" : undefined} />
              <span>I confirm these details are correct, and Works Beyond may use them to deliver our services.</span>
            </label>
            {err("confirm") ? <p id="ob-confirm-error" className="field-error">{err("confirm")}</p> : null}
          </div>
        </div>
      </section>
      </div>
      <FormAlert state={state} />
      <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
        <SubmitButton name="intent" value="submit" className="btn btn-orange" pendingText="Sending">Sign and send in</SubmitButton>
        <SubmitButton name="intent" value="save" className="btn btn-light" pendingText="Saving">Save and finish later</SubmitButton>
        <p className="text-sm text-slate">Anyone on your team can continue a saved form.</p>
      </div>
    </form>
  );
}
