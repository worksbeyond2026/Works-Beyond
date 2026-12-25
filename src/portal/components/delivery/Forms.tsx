"use client";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import type { ActionResult } from "@/portal/server/errors";

export type FieldDef = {
  name: string; label: string; type?: "text" | "textarea" | "select" | "date" | "checkbox" | "number" | "url" | "hidden";
  options?: readonly (readonly [string, string])[]; hint?: string; value?: string; required?: boolean; placeholder?: string; maxLength?: number; wide?: boolean; rows?: number; max?: string; min?: string;
};
type Action = (s: FormState, f: FormData) => Promise<FormState>;

const valueOf = (state: FormState, k: string, d = "") => (state && !state.ok && typeof state.values?.[k] === "string" ? (state.values[k] as string) : d);

/** A form described by its fields. Values are echoed back after a failed submit (React 19 resets forms). */
export function SimpleForm({ action, fields, submit, pendingText, tone = "btn-dark", extra, columns = 1, reset, confirmText, idPrefix = "f", className = "grid gap-4", footer }: {
  action: Action; fields: FieldDef[]; submit: string; pendingText?: string; tone?: string; extra?: ReactNode; columns?: 1 | 2; reset?: boolean; confirmText?: string; idPrefix?: string; className?: string; footer?: ReactNode;
}) {
  const [state, formAction] = useActionState(action, null);
  // React resets the form after every action; failed submits echo the typed values back.
  void reset;
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const visible = fields.filter((f) => f.type !== "hidden");
  return (
    <form action={formAction} className={className} noValidate onSubmit={(e) => { if (confirmText && !confirm(confirmText)) e.preventDefault(); }}>
      {fields.filter((f) => f.type === "hidden").map((f) => <input key={f.name} type="hidden" name={f.name} value={f.value ?? ""} />)}
      <div className={`grid gap-4 ${columns === 2 ? "sm:grid-cols-2" : ""}`}>
        {visible.map((f) => {
          const id = `${idPrefix}-${f.name}`;
          const common = { id, name: f.name, "aria-invalid": err(f.name) ? true : undefined, "aria-describedby": err(f.name) ? `${id}-error` : f.hint ? `${id}-hint` : undefined };
          const dv = valueOf(state, f.name, f.value ?? "");
          if (f.type === "checkbox") {
            return (
              <div key={f.name} className={columns === 2 ? "sm:col-span-2" : ""}>
                <label className="flex items-start gap-3 text-[.95rem]"><input {...common} type="checkbox" className="mt-1 h-4 w-4 accent-[var(--color-orange)]" defaultChecked={state && !state.ok ? state.values?.[f.name] === "on" : f.value === "on"} /><span>{f.label}</span></label>
                {err(f.name) ? <p id={`${id}-error`} className="field-error">{err(f.name)}</p> : f.hint ? <p id={`${id}-hint`} className="hint">{f.hint}</p> : null}
              </div>
            );
          }
          return (
            <div key={f.name} className={columns === 2 && (f.wide || f.type === "textarea") ? "sm:col-span-2" : ""}>
              <Field name={id} label={f.label} error={err(f.name)} hint={f.hint} required={f.required}>
                {f.type === "textarea" ? <textarea {...common} className="input" rows={f.rows ?? 4} maxLength={f.maxLength} placeholder={f.placeholder} defaultValue={dv} />
                  : f.type === "select" ? <select {...common} className="input" defaultValue={dv}>{f.options?.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
                  : <input {...common} className="input" type={f.type === "number" ? "text" : f.type ?? "text"} inputMode={f.type === "number" ? "decimal" : undefined} maxLength={f.maxLength} placeholder={f.placeholder} defaultValue={dv} max={f.max} min={f.min} />}
              </Field>
            </div>
          );
        })}
      </div>
      {extra}
      <FormAlert state={state} />
      <div className="flex flex-wrap items-center gap-2"><SubmitButton className={`btn ${tone}`} pendingText={pendingText}>{submit}</SubmitButton>{footer}</div>
    </form>
  );
}

/** A button that opens a form, so pages stay calm until something is needed. */
export function Reveal({ label, tone = "btn-light", children, className = "" }: { label: string; tone?: string; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return open ? <div className={className}>{children}<button type="button" className="btn btn-light btn-sm mt-3" onClick={() => setOpen(false)}>Close</button></div> : <button type="button" className={`btn ${tone} btn-sm`} onClick={() => setOpen(true)}>{label}</button>;
}

/** One click operation with an optional confirmation. Follows `data.href` when the server sends one. */
export function OpButton({ action, label, confirmText, tone = "btn-light", pendingText = "Working" }: { action: () => Promise<ActionResult<{ href?: string }>>; label: string; confirmText?: string; tone?: string; pendingText?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  return (
    <div className="grid gap-2">
      <button type="button" className={`btn ${tone} btn-sm`} disabled={pending} aria-busy={pending} onClick={() => {
        if (confirmText && !confirm(confirmText)) return;
        start(async () => {
          const r = await action();
          if (r.ok && r.data?.href) { router.push(r.data.href); return; }
          setMsg(r.ok ? (r.message ? { ok: true, text: r.message } : null) : { ok: false, text: r.error });
          router.refresh();
        });
      }}>{pending ? pendingText : label}</button>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
    </div>
  );
}
