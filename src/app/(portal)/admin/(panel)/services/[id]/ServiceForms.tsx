"use client";
import { useActionState, useEffect, useRef } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";
import type { FormState } from "../actions";

type Action = (s: ActionResult | null, f: FormData) => Promise<ActionResult>;

export function ServiceForm({ action, values }: { action: Action; values: { name: string; summary: string; active: boolean } }) {
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <Field name="name" label="Name" required error={err("name")}><input id="name" name="name" defaultValue={values.name} className="input" /></Field>
      <Field name="summary" label="Internal summary" error={err("summary")}><textarea id="summary" name="summary" defaultValue={values.summary} className="input" maxLength={400} /></Field>
      <label className="flex items-center gap-2.5 text-sm font-medium"><input type="checkbox" name="active" defaultChecked={values.active} className="h-4 w-4 accent-[#f2521d]" /> Available for new projects</label>
      <FormAlert state={state} />
      <SubmitButton className="btn btn-dark btn-sm">Save service</SubmitButton>
    </form>
  );
}

type PackageValues = { name: string; description: string; price: string; billingType: string; inclusions: string; timelineDays: string; active: boolean };

export function PackageForm({ action, values, submitLabel, resetOnSuccess }: { action: (s: FormState, f: FormData) => Promise<FormState>; values?: PackageValues; submitLabel: string; resetOnSuccess?: boolean }) {
  const [state, formAction] = useActionState(action, null);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => { if (resetOnSuccess && state?.ok) ref.current?.reset(); }, [state, resetOnSuccess]);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const saved = values ?? { name: "", description: "", price: "", billingType: "ONE_TIME", inclusions: "", timelineDays: "", active: true };
  // After an error, refill from what was submitted (React resets forms after an action).
  const e = state && !state.ok ? state.values : undefined;
  const v: PackageValues = e ? { name: e.name ?? "", description: e.description ?? "", price: e.price ?? "", billingType: e.billingType ?? "ONE_TIME", inclusions: e.inclusions ?? "", timelineDays: e.timelineDays ?? "", active: e.active === "on" } : saved;
  const id = (k: string) => `${values ? "edit" : "new"}-${k}`;
  return (
    <form ref={ref} action={formAction} className="grid gap-4" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field name={id("name")} label="Package name" required error={err("name")}><input id={id("name")} name="name" defaultValue={v.name} className="input" placeholder="Starter website" /></Field>
        <Field name={id("price")} label="Price in rupees" error={err("price")} hint="Leave empty for price on request. GST is added on invoices.">
          <input id={id("price")} name="price" inputMode="decimal" defaultValue={v.price} className="input" placeholder="25000" />
        </Field>
        <Field name={id("billingType")} label="Billing">
          <select id={id("billingType")} name="billingType" defaultValue={v.billingType} className="input"><option value="ONE_TIME">One time</option><option value="MONTHLY">Monthly</option><option value="HOURLY">Hourly</option></select>
        </Field>
        <Field name={id("timelineDays")} label="Typical timeline (working days)" error={err("timelineDays")}><input id={id("timelineDays")} name="timelineDays" inputMode="numeric" defaultValue={v.timelineDays} className="input" /></Field>
      </div>
      <Field name={id("description")} label="Description" error={err("description")}><textarea id={id("description")} name="description" defaultValue={v.description} className="input" maxLength={1000} /></Field>
      <Field name={id("inclusions")} label="What is included" hint="One item per line." error={err("inclusions")}><textarea id={id("inclusions")} name="inclusions" defaultValue={v.inclusions} className="input" /></Field>
      <label className="flex items-center gap-2.5 text-sm font-medium"><input type="checkbox" name="active" defaultChecked={v.active} className="h-4 w-4 accent-[#f2521d]" /> Available</label>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-dark btn-sm">{submitLabel}</SubmitButton></div>
    </form>
  );
}
