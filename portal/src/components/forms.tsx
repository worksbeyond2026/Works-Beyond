"use client";
import { useFormStatus } from "react-dom";
import type { ReactNode } from "react";

/** Submit button that disables itself while the form is submitting (prevents double submits). */
export function SubmitButton({ children, pendingText, className = "btn btn-dark", name, value }: { children: ReactNode; pendingText?: string; className?: string; name?: string; value?: string }) {
  const { pending, data } = useFormStatus();
  // With several submit buttons only the one that was pressed shows the pending text.
  const mine = pending && (!name || data?.get(name) === value);
  return (
    <button type="submit" name={name} value={value} className={className} disabled={pending} aria-busy={mine}>
      {mine ? <><Spinner />{pendingText ?? "Saving"}</> : children}
    </button>
  );
}

export function Spinner() {
  return <span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-current border-r-transparent" />;
}

export function Field({
  name, label, error, hint, children, required,
}: { name: string; label: string; error?: string; hint?: string; children: ReactNode; required?: boolean }) {
  return (
    <div>
      <label htmlFor={name} className="label">{label}{required ? <span className="text-ember"> *</span> : null}</label>
      {children}
      {error ? <p id={`${name}-error`} className="field-error">{error}</p> : hint ? <p id={`${name}-hint`} className="hint">{hint}</p> : null}
    </div>
  );
}

export function FormAlert({ state }: { state: { ok: boolean; error?: string; message?: string } | null }) {
  if (!state) return null;
  if (!state.ok && state.error) return <p role="alert" className="alert alert-error">{state.error}</p>;
  if (state.ok && state.message) return <p role="status" className="alert alert-success">{state.message}</p>;
  return null;
}
