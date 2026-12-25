"use client";
import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

export function RefreshWhile({ when }: { when: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!when) return;
    const t = setTimeout(() => router.refresh(), 2500);
    return () => clearTimeout(t);
  }, [when, router]);
  return null;
}

export function DeclineForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <p role="status" className="alert alert-success">{state.message}</p>;
  if (!open) return <button type="button" className="text-sm font-semibold text-slate underline-offset-4 hover:text-ink hover:underline" onClick={() => setOpen(true)}>I cannot sign this</button>;
  return (
    <form action={formAction} className="grid gap-3 rounded-2xl bg-panel p-4">
      <Field name="reason" label="What needs to change?" error={state && !state.ok ? state.fields?.reason : undefined}>
        <textarea id="reason" name="reason" className="input min-h-24" maxLength={2000} defaultValue={state && !state.ok && typeof state.values?.reason === "string" ? state.values.reason : ""} />
      </Field>
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton className="btn btn-dark btn-sm" pendingText="Sending">Decline to sign</SubmitButton>
        <button type="button" className="btn btn-light btn-sm" onClick={() => setOpen(false)}>Back</button>
      </div>
    </form>
  );
}

/** Checks a PDF against the published fingerprint in the browser. The file is never uploaded. */
export function HashCheck({ expected }: { expected: string }) {
  const [result, setResult] = useState<null | { ok: boolean; hash: string }>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="grid gap-3">
      <label htmlFor="pdf-check" className="text-sm font-semibold">Check a copy of the PDF</label>
      <input id="pdf-check" type="file" accept="application/pdf" className="input"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          setBusy(true);
          const digest = await crypto.subtle.digest("SHA-256", await f.arrayBuffer());
          const hash = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
          setResult({ ok: hash === expected, hash });
          setBusy(false);
        }} />
      <p className="hint">Your file stays on your device. Only its fingerprint is compared.</p>
      {busy ? <p className="text-sm text-slate">Checking</p> : null}
      {result ? (
        <p role="status" className={`alert ${result.ok ? "alert-success" : "alert-error"}`}>
          {result.ok ? "This file matches the signed record exactly. It has not been changed." : "This file does not match the signed record. It may have been changed, or it is a different document."}
        </p>
      ) : null}
    </div>
  );
}
