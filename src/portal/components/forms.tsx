"use client";
import { useFormStatus } from "react-dom";
import { useState } from "react";
import type React from "react";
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

/** Password box with a show/hide eye button. Takes the same props as <input>. */
export function PasswordInput({ className = "input", ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, "type">) {
  const [shown, setShown] = useState(false);
  return (
    <div className="password-field">
      <input {...props} type={shown ? "text" : "password"} className={`${className} password-input`} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      <button type="button" className="password-toggle" onClick={() => setShown((s) => !s)} aria-label={shown ? "Hide password" : "Show password"} aria-pressed={shown} aria-controls={props.id}>
        {shown ? (
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3l18 18" /><path d="M10.6 5.1A9.8 9.8 0 0 1 12 5c5.5 0 9 5.5 9.5 7a13 13 0 0 1-2.9 3.9M6.5 6.6C4.3 8 2.9 10.3 2.5 12c.5 1.5 4 7 9.5 7 1.7 0 3.2-.5 4.5-1.3" /><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2" /></svg>
        ) : (
          <svg aria-hidden width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 12C3 10.5 6.5 5 12 5s9 5.5 9.5 7c-.5 1.5-4 7-9.5 7s-9-5.5-9.5-7Z" /><circle cx="12" cy="12" r="3" /></svg>
        )}
      </button>
    </div>
  );
}
