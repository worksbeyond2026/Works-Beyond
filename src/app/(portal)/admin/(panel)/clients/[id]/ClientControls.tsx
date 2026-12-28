"use client";
import { useActionState, useState, useTransition } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";
import { contactAccessAction, resendInviteAction, type FormState } from "../actions";

const label = (s: string) => s.charAt(0) + s.slice(1).toLowerCase();

export function StatusForm({ action, current, options }: { action: (s: ActionResult | null, f: FormData) => Promise<ActionResult>; current: string; options: string[] }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 grid gap-3">
      <label htmlFor="status" className="sr-only">New status</label>
      <select id="status" name="status" className="input" defaultValue="">
        <option value="" disabled>Currently {label(current).toLowerCase()}. Move to...</option>
        {options.map((o) => <option key={o} value={o}>{label(o)}</option>)}
      </select>
      <p className="hint">Archiving keeps every record but signs the client out and blocks their access.</p>
      <FormAlert state={state} />
      <SubmitButton className="btn btn-dark btn-sm" pendingText="Updating">Update status</SubmitButton>
    </form>
  );
}

export function ContactActions({ clientId, contactId, status, archived }: { clientId: string; contactId: string; status: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  if (archived) return null;
  const run = (fn: () => Promise<ActionResult>) => start(async () => setResult(await fn()));
  return (
    <div className="flex flex-col items-start gap-2 md:items-end">
      <div className="flex flex-wrap gap-2">
        {status === "INVITED" ? <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run(() => resendInviteAction(clientId, contactId))}>Send new invitation</button> : null}
        {status === "DISABLED"
          ? <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run(() => contactAccessAction(clientId, contactId, true))}>Turn access on</button>
          : <button type="button" className="btn btn-danger btn-sm" disabled={pending} onClick={() => { if (confirm("Turn off portal access for this contact? They will be signed out everywhere.")) run(() => contactAccessAction(clientId, contactId, false)); }}>Turn access off</button>}
      </div>
      {result ? <p role="status" className={`text-sm font-medium ${result.ok ? "text-success" : "text-danger"}`}>{result.ok ? result.message : result.error}</p> : null}
    </div>
  );
}

export function AddContactForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [open, setOpen] = useState(false);
  const [state, formAction] = useActionState(action, null);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const val = (k: string) => { const x = state && !state.ok ? state.values?.[k] : undefined; return typeof x === "string" ? x : ""; };
  if (!open) return <button type="button" className="btn btn-light btn-sm mt-5" onClick={() => setOpen(true)}>Add another contact</button>;
  return (
    <form action={formAction} className="mt-5 grid gap-4 rounded-2xl border border-line p-5" noValidate>
      <div className="grid gap-4 md:grid-cols-2">
        <Field name="contactName" label="Full name" required error={err("contactName")}><input id="contactName" name="contactName" defaultValue={val("contactName")} className="input" required autoComplete="off" /></Field>
        <Field name="contactEmail" label="Email" required error={err("contactEmail")}><input id="contactEmail" name="contactEmail" defaultValue={val("contactEmail")} type="email" className="input" required autoComplete="off" /></Field>
        <Field name="contactPhone" label="Phone" error={err("contactPhone")}><input id="contactPhone" name="contactPhone" defaultValue={val("contactPhone")} type="tel" className="input" autoComplete="off" /></Field>
        <Field name="contactWhatsapp" label="WhatsApp" error={err("contactWhatsapp")} hint="If different from the phone."><input id="contactWhatsapp" name="contactWhatsapp" defaultValue={val("contactWhatsapp")} type="tel" className="input" autoComplete="off" /></Field>
        <Field name="designation" label="Designation"><input id="designation" name="designation" defaultValue={val("designation")} className="input" autoComplete="off" /></Field>
      </div>
      <label className="flex items-center gap-2.5 text-sm font-medium"><input type="checkbox" name="sendInvitation" defaultChecked className="h-4 w-4 accent-[#f2521d]" /> Send the portal invitation now</label>
      <FormAlert state={state} />
      <div className="flex gap-2"><SubmitButton className="btn btn-dark btn-sm" pendingText="Adding">Add contact</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={() => setOpen(false)}>Cancel</button></div>
    </form>
  );
}

export function PaymentOptionsForm({ action, values }: { action: (s: FormState, f: FormData) => Promise<FormState>; values: { allowManualPayment: boolean; allowRazorpay: boolean } }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-3 grid gap-2" noValidate>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowManualPayment" defaultChecked={values.allowManualPayment} className="h-4 w-4 accent-[#f2521d]" />Bank, UPI, cheque or cash</label>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowRazorpay" defaultChecked={values.allowRazorpay} className="h-4 w-4 accent-[#f2521d]" />Pay online with Razorpay</label>
      <p className="hint">Used for new invoices. Each invoice can still be changed.</p>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-light btn-sm" pendingText="Saving">Save</SubmitButton></div>
    </form>
  );
}
