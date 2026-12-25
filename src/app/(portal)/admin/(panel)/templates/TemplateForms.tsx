"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { documentTypeLabel, documentTypes } from "@/portal/server/documents/types";
import { templateFlagAction } from "../documents/actions";

const val = (state: FormState, k: string, fallback = "") => { const x = state && !state.ok ? state.values?.[k] : undefined; return typeof x === "string" ? x : fallback; };
const HINT = "Use {{variables}} for details that fill in automatically. ## starts a section, - a list item, | bars | make a table row, **bold**, [[page-break]]. HTML is not allowed.";

export function NewTemplateForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="card grid gap-5 p-6 md:p-8" noValidate>
      <div className="grid gap-5 md:grid-cols-2">
        <Field name="type" label="Document type" required error={err("type")}>
          <select id="type" name="type" className="input" defaultValue={val(state, "type", "CUSTOM")}>
            {documentTypes.map((t) => <option key={t} value={t}>{documentTypeLabel[t]}</option>)}
          </select>
        </Field>
        <Field name="name" label="Template name" required error={err("name")}><input id="name" name="name" className="input" defaultValue={val(state, "name")} maxLength={120} /></Field>
      </div>
      <Field name="description" label="When to use it" hint="Optional" error={err("description")}><input id="description" name="description" className="input" defaultValue={val(state, "description")} maxLength={400} /></Field>
      <Field name="body" label="Template" required hint={HINT} error={err("body")}>
        <textarea id="body" name="body" className="input min-h-[28rem] font-mono text-sm leading-relaxed" defaultValue={val(state, "body", "# Title\n\nDear {{client.name}},\n\n## Section\n\nWrite here.")} maxLength={60000} />
      </Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Creating">Create template</SubmitButton></div>
    </form>
  );
}

export function EditTemplateForm({ action, body }: { action: (s: FormState, f: FormData) => Promise<FormState>; body: string }) {
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-5" noValidate>
      <Field name="body" label="Template" hint={HINT} error={err("body")}>
        <textarea id="body" name="body" className="input min-h-[32rem] font-mono text-sm leading-relaxed" defaultValue={val(state, "body", body)} maxLength={60000} />
      </Field>
      <Field name="changeNote" label="What changed" hint="Optional. Kept in the version history." error={err("changeNote")}><input id="changeNote" name="changeNote" className="input" defaultValue={val(state, "changeNote")} maxLength={300} /></Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Saving">Save as new version</SubmitButton></div>
    </form>
  );
}

export function TemplateFlags({ id, active, legal, reviewed }: { id: string; active: boolean; legal: boolean; reviewed: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const router = useRouter();
  const run = (flags: { active?: boolean; legalReviewed?: boolean }) => start(async () => { const r = await templateFlagAction(id, flags); setError(r.ok ? null : r.error); router.refresh(); });
  return (
    <div className="mt-4 grid gap-2">
      {legal ? (
        reviewed
          ? <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run({ legalReviewed: false })}>Clear legal review</button>
          : <button type="button" className="btn btn-dark btn-sm" disabled={pending} onClick={() => { if (confirm("Confirm a lawyer has reviewed the current wording of this template.")) run({ legalReviewed: true }); }}>Mark as legally reviewed</button>
      ) : null}
      <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run({ active: !active })}>{active ? "Deactivate" : "Activate"}</button>
      {error ? <p role="alert" className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
