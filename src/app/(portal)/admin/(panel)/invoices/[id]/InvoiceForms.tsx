"use client";
import { useActionState, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { manualMethods } from "@/portal/server/billing/types";
import { invoiceOpAction } from "../actions";

type Action = (s: FormState, f: FormData) => Promise<FormState>;
const val = (state: FormState, k: string, d = "") => (state && !state.ok && typeof state.values?.[k] === "string" ? (state.values[k] as string) : d);
const err = (state: FormState, k: string) => (state && !state.ok ? state.fields?.[k] : undefined);

export function InvoiceOps({ id, canIssue, issueHint }: { id: string; canIssue: boolean; issueHint?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (op: "issue" | "delete", text: string) => {
    if (!confirm(text)) return;
    start(async () => {
      const r = await invoiceOpAction(id, op);
      if (r) setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      router.refresh();
    });
  };
  return (
    <div className="mt-4 grid gap-2">
      <button type="button" className="btn btn-orange btn-sm" disabled={pending || !canIssue} onClick={() => run("issue", "Issue this invoice? It gets the next number, is frozen, and the client is emailed. Corrections afterwards need a credit note or a cancellation.")}>Issue invoice</button>
      {issueHint ? <p className="hint">{issueHint}</p> : null}
      <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run("delete", "Delete this draft? It has no number yet, so nothing is lost from the series.")}>Delete draft</button>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
    </div>
  );
}

/** A button that opens a small form, so the page stays calm until something is needed. */
function Reveal({ label, tone = "btn-light", block = true, children }: { label: string; tone?: string; block?: boolean; children: (close: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  return open ? <div className="mt-3">{children(() => setOpen(false))}</div> : <button type="button" className={`btn ${tone} btn-sm mt-2 ${block ? "w-full" : ""}`} onClick={() => setOpen(true)}>{label}</button>;
}

function Done({ state }: { state: FormState }) {
  return state?.ok ? <p role="status" className="alert alert-success mt-3">{state.message}</p> : null;
}

export function RecordPaymentForm({ action, today, balance }: { action: Action; today: string; balance: string }) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <Done state={state} />;
  return (
    <Reveal label="Record a payment" tone="btn-dark">
      {(close) => (
        <form action={formAction} className="grid gap-3" noValidate>
          <p className="text-sm text-slate">For money already in your account: bank, UPI, cash or cheque. It counts at once and a receipt is issued.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field name="rp-method" label="Method" error={err(state, "method")}><select id="rp-method" name="method" className="input" defaultValue={val(state, "method", "BANK_TRANSFER")}>{manualMethods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
            <Field name="rp-amount" label="Amount (₹)" error={err(state, "amount")}><input id="rp-amount" name="amount" className="input" inputMode="decimal" defaultValue={val(state, "amount", balance)} /></Field>
            <Field name="rp-ref" label="Reference" hint="UTR or cheque number" error={err(state, "reference")}><input id="rp-ref" name="reference" className="input" maxLength={60} defaultValue={val(state, "reference")} /></Field>
            <Field name="rp-date" label="Received on" error={err(state, "paidOn")}><input id="rp-date" name="paidOn" type="date" className="input" max={today} defaultValue={val(state, "paidOn", today)} /></Field>
          </div>
          <Field name="rp-note" label="Note" hint="Optional, internal" error={err(state, "note")}><input id="rp-note" name="note" className="input" maxLength={1000} defaultValue={val(state, "note")} /></Field>
          <FormAlert state={state} />
          <div className="flex gap-2"><SubmitButton className="btn btn-orange btn-sm" pendingText="Recording">Record payment</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={close}>Back</button></div>
        </form>
      )}
    </Reveal>
  );
}

export function ReviewForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, null);
  const [rejecting, setRejecting] = useState(false);
  if (state?.ok) return <Done state={state} />;
  return (
    <form action={formAction} className="mt-3 grid gap-2" noValidate onSubmit={(e) => { const d = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value"); if (d === "confirm" && !confirm("Confirm only if you have found this payment in your bank records. The balance changes and a receipt is emailed.")) e.preventDefault(); }}>
      {rejecting ? <Field name="rv-reason" label="Reason, for the client" error={err(state, "reason")}><textarea id="rv-reason" name="reason" className="input min-h-16" maxLength={1000} /></Field> : null}
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        {rejecting ? (
          <><button name="decision" value="reject" className="btn btn-danger btn-sm">Reject and tell the client</button><button type="button" className="btn btn-light btn-sm" onClick={() => setRejecting(false)}>Back</button></>
        ) : (
          <><button name="decision" value="confirm" className="btn btn-orange btn-sm">Confirm received</button><button type="button" className="btn btn-light btn-sm" onClick={() => setRejecting(true)}>Reject</button></>
        )}
      </div>
    </form>
  );
}

export function RefundForm({ action, max, online }: { action: Action; max: string; online: boolean }) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <Done state={state} />;
  return (
    <Reveal label="Refund" block={false}>
      {(close) => (
        <form action={formAction} className="grid gap-2" noValidate onSubmit={(e) => { if (!confirm(online ? "Send this refund through Razorpay now? It cannot be undone." : "Record that you have returned this money to the client? It cannot be undone.")) e.preventDefault(); }}>
          <p className="text-sm text-slate">{online ? "Razorpay returns the money to the card or account it came from." : "Return the money yourself first (bank or cash), then record it here."}</p>
          <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
            <Field name="rf-amount" label="Amount (₹)" error={err(state, "amount")}><input id="rf-amount" name="amount" className="input" inputMode="decimal" defaultValue={val(state, "amount", max)} /></Field>
            <Field name="rf-reason" label="Reason" error={err(state, "reason")}><input id="rf-reason" name="reason" className="input" maxLength={500} defaultValue={val(state, "reason")} /></Field>
          </div>
          <FormAlert state={state} />
          <div className="flex gap-2"><SubmitButton className="btn btn-danger btn-sm" pendingText="Refunding">Refund</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={close}>Back</button></div>
        </form>
      )}
    </Reveal>
  );
}

export function CreditNoteForm({ action, max }: { action: Action; max: string }) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <Done state={state} />;
  return (
    <Reveal label="Issue a credit note">
      {(close) => (
        <form action={formAction} className="grid gap-2" noValidate>
          <p className="text-sm text-slate">Lowers what the client owes, with its own number and PDF. The invoice itself never changes.</p>
          <Field name="cn-amount" label="Amount including tax (₹)" error={err(state, "amount")}><input id="cn-amount" name="amount" className="input" inputMode="decimal" defaultValue={val(state, "amount", max)} /></Field>
          <Field name="cn-reason" label="Reason" error={err(state, "reason")}><textarea id="cn-reason" name="reason" className="input min-h-16" maxLength={2000} defaultValue={val(state, "reason")} /></Field>
          <FormAlert state={state} />
          <div className="flex gap-2"><SubmitButton className="btn btn-dark btn-sm" pendingText="Issuing">Issue credit note</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={close}>Back</button></div>
        </form>
      )}
    </Reveal>
  );
}

export function CancelInvoiceForm({ action }: { action: Action }) {
  const [state, formAction] = useActionState(action, null);
  if (state?.ok) return <Done state={state} />;
  return (
    <Reveal label="Cancel invoice">
      {(close) => (
        <form action={formAction} className="grid gap-2" noValidate>
          <p className="text-sm text-slate">Only while nothing is paid or credited. The number stays used, so the series has no gaps.</p>
          <Field name="ci-reason" label="Reason, for the client" error={err(state, "reason")}><textarea id="ci-reason" name="reason" className="input min-h-16" maxLength={500} /></Field>
          <FormAlert state={state} />
          <div className="flex gap-2"><SubmitButton className="btn btn-danger btn-sm" pendingText="Cancelling">Cancel and notify</SubmitButton><button type="button" className="btn btn-light btn-sm" onClick={close}>Back</button></div>
        </form>
      )}
    </Reveal>
  );
}

export function InvoiceSettingsForm({ action, values, razorpay }: { action: Action; values: { internalNotes: string; allowManual: boolean; allowRazorpay: boolean; repeatMonthly: boolean }; razorpay: boolean }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-3 grid gap-3" noValidate>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowManual" defaultChecked={values.allowManual} className="h-4 w-4 accent-[#f2521d]" />Bank, UPI, cheque or cash</label>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="allowRazorpay" defaultChecked={values.allowRazorpay} disabled={!razorpay} className="h-4 w-4 accent-[#f2521d]" />Pay online with Razorpay</label>
      <label className="flex items-center gap-3 text-sm"><input type="checkbox" name="repeatMonthly" defaultChecked={values.repeatMonthly} className="h-4 w-4 accent-[#f2521d]" />Draft a copy every month</label>
      <Field name="is-notes" label="Internal notes"><textarea id="is-notes" name="internalNotes" className="input min-h-16" maxLength={4000} defaultValue={values.internalNotes} /></Field>
      {err(state, "allowManual") ? <p className="field-error">{err(state, "allowManual")}</p> : null}
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-light btn-sm" pendingText="Saving">Save</SubmitButton></div>
    </form>
  );
}
