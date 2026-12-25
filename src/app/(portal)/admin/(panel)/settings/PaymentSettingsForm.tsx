"use client";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

type Values = { invoiceDueDays: string; paymentInstructions: string; upiId: string; bankAccountName: string; bankName: string; bankAccountNumber: string; bankIfsc: string; razorpayEnabled: boolean; hasQr: boolean; version: number };

export function PaymentSettingsForm({ action, values, razorpay }: { action: (s: FormState, f: FormData) => Promise<FormState>; values: Values; razorpay: { ok: boolean; label: string; note: string } }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const v = (k: keyof Values) => (typeof echoed?.[k] === "string" ? (echoed[k] as string) : String(values[k] ?? ""));
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="card grid gap-5 p-6 md:p-8" noValidate>
      <input type="hidden" name="version" value={values.version} />
      <div><h2 className="text-xl font-semibold">Invoices and payments</h2><p className="mt-1 text-slate">Shown to clients on invoices and in the portal. Leave anything empty that you do not want shown.</p></div>
      <Field name="invoiceDueDays" label="Days to pay" hint="Default due date for new invoices" error={err("invoiceDueDays")}><input id="invoiceDueDays" name="invoiceDueDays" className="input max-w-[10rem]" inputMode="numeric" defaultValue={v("invoiceDueDays")} /></Field>
      <div className="grid gap-5 sm:grid-cols-2">
        <Field name="upiId" label="UPI ID" error={err("upiId")}><input id="upiId" name="upiId" className="input" defaultValue={v("upiId")} placeholder="name@bank" autoComplete="off" /></Field>
        <Field name="qr" label={values.hasQr ? "Replace UPI QR" : "UPI QR image"} hint="PNG or JPEG under 600 KB" error={err("qr")}><input id="qr" name="qr" type="file" accept="image/png,image/jpeg" className="input" /></Field>
      </div>
      {values.hasQr ? (
        <div className="flex items-center gap-4">
          <img src="/api/settings/upi-qr" alt="Current UPI QR" className="w-24 rounded-xl border border-line bg-white p-1" />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removeQr" className="h-4 w-4 accent-[#f2521d]" />Remove this QR</label>
        </div>
      ) : null}
      <fieldset className="grid gap-5 rounded-2xl bg-panel p-5 sm:grid-cols-2">
        <legend className="sr-only">Bank account</legend>
        <Field name="bankAccountName" label="Account name" error={err("bankAccountName")}><input id="bankAccountName" name="bankAccountName" className="input" defaultValue={v("bankAccountName")} autoComplete="off" /></Field>
        <Field name="bankName" label="Bank" error={err("bankName")}><input id="bankName" name="bankName" className="input" defaultValue={v("bankName")} autoComplete="off" /></Field>
        <Field name="bankAccountNumber" label="Account number" error={err("bankAccountNumber")}><input id="bankAccountNumber" name="bankAccountNumber" className="input" inputMode="numeric" defaultValue={v("bankAccountNumber")} autoComplete="off" /></Field>
        <Field name="bankIfsc" label="IFSC" error={err("bankIfsc")}><input id="bankIfsc" name="bankIfsc" className="input" defaultValue={v("bankIfsc")} autoComplete="off" /></Field>
      </fieldset>
      <Field name="paymentInstructions" label="Payment instructions" hint="Optional. For example, who to write to after paying." error={err("paymentInstructions")}><textarea id="paymentInstructions" name="paymentInstructions" className="input min-h-20" maxLength={3000} defaultValue={v("paymentInstructions")} /></Field>
      <div className="rounded-2xl border border-line p-5">
        <div className="flex flex-wrap items-center justify-between gap-3"><p className="font-semibold">Razorpay</p><span className={`badge ${razorpay.ok ? "bg-[#e9f6ef] text-[#1f7a4d]" : "bg-[#f1f1f3] text-[#606067]"}`}>{razorpay.label}</span></div>
        <p className="mt-2 text-sm text-slate">{razorpay.note}</p>
        <label className="mt-3 flex items-center gap-3"><input type="checkbox" name="razorpayEnabled" defaultChecked={values.razorpayEnabled} disabled={!razorpay.ok && !values.razorpayEnabled} className="h-4 w-4 accent-[#f2521d]" /><span className="font-medium">Let clients pay online</span></label>
        {err("razorpayEnabled") ? <p className="field-error">{err("razorpayEnabled")}</p> : null}
      </div>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Saving">Save payment settings</SubmitButton></div>
    </form>
  );
}
