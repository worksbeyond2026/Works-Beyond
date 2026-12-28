"use client";
import { useActionState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

type Contact = { id: string; name: string; email: string; designation: string | null; status: string; userId: string | null; isPrimary: boolean };

export function RequestForm({ action, documentId, contacts }: { action: (s: FormState, f: FormData) => Promise<FormState>; documentId: string; contacts: Contact[] }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const chosen = (id: string, primary: boolean) => (echoed ? ([] as string[]).concat(echoed.contactIds ?? []).includes(id) : primary);
  const flag = (k: string, d: boolean) => (echoed ? echoed[k] === "on" : d);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="card grid gap-6 p-6 md:p-8" noValidate>
      <input type="hidden" name="documentId" value={documentId} />
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Who signs for the client</legend>
        {contacts.map((c) => {
          // Signers sign by a link sent to them, so any contact who is not turned off can sign.
          const ready = c.status !== "DISABLED";
          return (
            <label key={c.id} className={`flex items-start gap-3 rounded-2xl border p-4 ${ready ? "cursor-pointer border-line" : "border-line opacity-60"}`}>
              <input type="checkbox" name="contactIds" value={c.id} defaultChecked={ready && chosen(c.id, c.isPrimary)} disabled={!ready} className="mt-1 h-4 w-4 accent-[#f2521d]" />
              <span><span className="block font-semibold">{c.name}{c.designation ? `, ${c.designation}` : ""}</span><span className="block text-sm text-slate">{c.email}{ready ? "" : " · turned off"}</span></span>
            </label>
          );
        })}
        {err("contactIds") ? <p className="field-error">{err("contactIds")}</p> : null}
      </fieldset>
      <fieldset className="grid gap-3">
        <legend className="mb-2 font-semibold">Options</legend>
        <label className="flex items-start gap-3"><input type="checkbox" name="includeWorksBeyond" defaultChecked={flag("includeWorksBeyond", true)} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">I countersign for Works Beyond</span><span className="block text-sm text-slate">You sign from this panel, before or after the client.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="requireEmailCode" defaultChecked={flag("requireEmailCode", true)} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Confirm each client signer with an email code</span><span className="block text-sm text-slate">Recommended. Adds a one time code sent to their verified email.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" name="askEffectiveDate" defaultChecked={flag("askEffectiveDate", false)} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Ask the signer for the effective date</span><span className="block text-sm text-slate">Recorded separately from the actual signing time.</span></span></label>
      </fieldset>
      <div className="grid gap-5 md:grid-cols-[14rem_1fr]">
        <Field name="dueDate" label="Sign by" hint="Optional" error={err("dueDate")}><input id="dueDate" name="dueDate" type="date" className="input" defaultValue={typeof echoed?.dueDate === "string" ? echoed.dueDate : ""} /></Field>
        <Field name="message" label="Message to the signers" hint="Optional" error={err("message")}><textarea id="message" name="message" className="input min-h-20" maxLength={2000} defaultValue={typeof echoed?.message === "string" ? echoed.message : ""} /></Field>
      </div>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Sending">Send for signature</SubmitButton></div>
    </form>
  );
}
