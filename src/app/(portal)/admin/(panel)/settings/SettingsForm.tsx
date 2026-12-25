"use client";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

type V = { legalName: string; gstin: string; state: string; taxRegistered: boolean; taxRate: string; offerValidityDays: string; defaultTerms: string; defaultPaymentTerms: string; version: number };

export function SettingsForm({ action, values }: { action: (s: FormState, f: FormData) => Promise<FormState>; values: V }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const v = (k: keyof V) => { const x = echoed?.[k]; return typeof x === "string" ? x : String(values[k] ?? ""); };
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-6" noValidate>
      <input type="hidden" name="version" value={values.version} />
      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="tax-h">
        <div>
          <h2 id="tax-h" className="text-xl font-semibold">Tax</h2>
          <p className="mt-1 text-slate">GST is added to proposals and quotations only after you record your registration here. Check the rate with your accountant.</p>
        </div>
        <label className="flex items-start gap-3 rounded-2xl bg-panel p-4">
          <input type="checkbox" name="taxRegistered" defaultChecked={echoed ? echoed.taxRegistered === "on" : values.taxRegistered} className="mt-1 h-4 w-4 accent-[#f2521d]" />
          <span><span className="block font-semibold">Works Beyond is registered for GST</span><span className="block text-sm text-slate">When on, new quotations default to GST at the rate below.</span></span>
        </label>
        <div className="grid gap-5 md:grid-cols-3">
          <Field name="gstin" label="GSTIN" error={err("gstin")}><input id="gstin" name="gstin" className="input uppercase" defaultValue={v("gstin")} maxLength={15} autoComplete="off" /></Field>
          <Field name="state" label="State of registration" error={err("state")} hint="Clients in the same state get CGST + SGST, others IGST."><input id="state" name="state" className="input" defaultValue={v("state")} maxLength={60} /></Field>
          <Field name="taxRate" label="GST rate (%)" error={err("taxRate")}><input id="taxRate" name="taxRate" className="input" inputMode="decimal" defaultValue={v("taxRate")} maxLength={6} /></Field>
        </div>
        <Field name="legalName" label="Legal business name" hint="Optional. Printed next to the GSTIN." error={err("legalName")}><input id="legalName" name="legalName" className="input" defaultValue={v("legalName")} maxLength={200} /></Field>
      </section>
      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="def-h">
        <h2 id="def-h" className="text-xl font-semibold">Proposal and quotation defaults</h2>
        <Field name="offerValidityDays" label="Valid for (days)" error={err("offerValidityDays")}><input id="offerValidityDays" name="offerValidityDays" className="input md:w-40" inputMode="numeric" defaultValue={v("offerValidityDays")} /></Field>
        <Field name="defaultPaymentTerms" label="Default payment terms" hint="Copied into new proposals and quotations, where you can edit them." error={err("defaultPaymentTerms")}><textarea id="defaultPaymentTerms" name="defaultPaymentTerms" className="input min-h-28" defaultValue={v("defaultPaymentTerms")} maxLength={4000} /></Field>
        <Field name="defaultTerms" label="Default terms and conditions" hint="Have these reviewed by a lawyer before use." error={err("defaultTerms")}><textarea id="defaultTerms" name="defaultTerms" className="input min-h-40" defaultValue={v("defaultTerms")} maxLength={8000} /></Field>
      </section>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Saving">Save settings</SubmitButton></div>
    </form>
  );
}
