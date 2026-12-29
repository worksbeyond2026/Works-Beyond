"use client";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "./actions";

export type ProjectValues = { clientId?: string; name?: string; summary?: string; serviceIds?: string[]; startDate?: string; dueDate?: string; budget?: string; internalNotes?: string; version?: number };

export function ProjectForm({ action, values, clients, services, mode }: {
  action: (s: FormState, f: FormData) => Promise<FormState>;
  values?: ProjectValues;
  clients?: { id: string; companyName: string; reference: string }[];
  services: { id: string; name: string }[];
  mode: "create" | "edit";
}) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const v = (echoed ? { ...values, ...echoed, serviceIds: (echoed.serviceIds as string[] | undefined) ?? [] } : (values ?? {})) as ProjectValues;
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-5" noValidate>
      {mode === "edit" ? <input type="hidden" name="version" value={values?.version} /> : null}
      <section className="card grid gap-5 p-6 md:p-8">
        {mode === "create" ? (
          <Field name="clientId" label="Client" required error={err("clientId")}>
            <select id="clientId" name="clientId" defaultValue={v.clientId ?? ""} className="input" aria-invalid={Boolean(err("clientId"))}>
              <option value="" disabled>Choose a client</option>
              {clients?.map((c) => <option key={c.id} value={c.id}>{c.companyName} ({c.reference})</option>)}
            </select>
          </Field>
        ) : null}
        <Field name="name" label="Project name" required error={err("name")}><input id="name" name="name" defaultValue={v.name ?? ""} className="input" placeholder="Website redesign" aria-invalid={Boolean(err("name"))} /></Field>
        <Field name="summary" label="Summary for the client" hint="A short description for your records." error={err("summary")}><textarea id="summary" name="summary" defaultValue={v.summary ?? ""} className="input" maxLength={2000} /></Field>
        <fieldset>
          <legend className="label">Services</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {services.map((s) => (
              <label key={s.id} className="cursor-pointer">
                <input type="checkbox" name="serviceIds" value={s.id} defaultChecked={v.serviceIds?.includes(s.id)} className="peer sr-only" />
                <span className="inline-flex rounded-full bg-panel px-4 py-2 text-sm font-medium ring-1 ring-line transition-colors peer-checked:bg-ink peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-orange">{s.name}</span>
              </label>
            ))}
          </div>
          {err("serviceIds") ? <p className="field-error">{err("serviceIds")}</p> : null}
        </fieldset>
        <div className="grid gap-5 md:grid-cols-3">
          <Field name="startDate" label="Start date" error={err("startDate")}><input id="startDate" name="startDate" type="date" defaultValue={v.startDate ?? ""} className="input" /></Field>
          <Field name="dueDate" label="Due date" error={err("dueDate")}><input id="dueDate" name="dueDate" type="date" defaultValue={v.dueDate ?? ""} className="input" aria-invalid={Boolean(err("dueDate"))} /></Field>
          <Field name="budget" label="Agreed budget (rupees)" error={err("budget")} hint="For reference only."><input id="budget" name="budget" inputMode="decimal" defaultValue={v.budget ?? ""} className="input" /></Field>
        </div>
        <Field name="internalNotes" label="Internal notes" hint="Never shown to the client." error={err("internalNotes")}><textarea id="internalNotes" name="internalNotes" defaultValue={v.internalNotes ?? ""} className="input" maxLength={4000} /></Field>
      </section>
      <FormAlert state={state} />
      <div className="flex justify-end"><SubmitButton className="btn btn-orange">{mode === "create" ? "Create project" : "Save changes"}</SubmitButton></div>
    </form>
  );
}
