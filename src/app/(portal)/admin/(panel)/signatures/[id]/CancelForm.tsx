"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

export function CancelForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <p role="status" className="alert alert-success mt-3">{state.message}</p>;
  if (!open) return <button type="button" className="btn btn-light btn-sm mt-2 w-full" onClick={() => setOpen(true)}>Cancel request</button>;
  return (
    <form action={formAction} className="mt-3 grid gap-2">
      <Field name="cancel-reason" label="Reason, for the signers" error={state && !state.ok ? state.fields?.reason : undefined}>
        <textarea id="cancel-reason" name="reason" className="input min-h-20" maxLength={500} />
      </Field>
      <FormAlert state={state} />
      <div className="flex gap-2"><SubmitButton className="btn btn-danger btn-sm" pendingText="Cancelling">Cancel and notify</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={() => setOpen(false)}>Back</button></div>
    </form>
  );
}
