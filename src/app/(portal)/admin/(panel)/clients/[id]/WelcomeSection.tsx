"use client";
import { useActionState, useState } from "react";
import { welcomeAction, whatsappOpenedAction, type Welcome } from "./link-actions";
import { SubmitButton } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";

/**
 * The welcome for a new client: a WhatsApp message (sent by the owner from WhatsApp) and an email,
 * both with the onboarding link. Shown first after registering a client.
 */
export function WelcomeSection({ clientId, contacts, welcomedOn, fresh }: { clientId: string; contacts: { id: string; name: string; primary: boolean }[]; welcomedOn: string | null; fresh: boolean }) {
  const [state, action] = useActionState<ActionResult<Welcome> | null, FormData>(welcomeAction, null);
  const [copied, setCopied] = useState(false);
  const w = state?.ok ? state.data : null;
  if (w) {
    return (
      <div role="status" className="grid gap-3 rounded-2xl p-5 ring-1 ring-[rgb(242_82_29/.35)]">
        <p className="font-semibold">Welcome ready{w.emailed ? ", and emailed" : ""}.{w.expiresOn ? ` The onboarding link works until ${w.expiresOn}.` : ""}</p>
        {w.url ? <><p className="text-sm text-slate">Copy the link now if you need it: for safety it is not shown again.</p><code className="block break-all rounded-xl bg-panel p-3 font-mono text-sm">{w.url}</code></> : <p className="text-sm text-slate">There is no onboarding form to fill in, so the welcome has no link.</p>}
        <div className="flex flex-wrap gap-2">
          {w.url ? <button type="button" className="btn btn-light" onClick={async () => { try { await navigator.clipboard.writeText(w.url!); setCopied(true); } catch { setCopied(false); } }}>{copied ? "Copied" : "Copy link"}</button> : null}
          {w.whatsappUrl ? <a href={w.whatsappUrl} target="_blank" rel="noopener noreferrer" className="btn btn-orange" onClick={() => { if (w.id) void whatsappOpenedAction(clientId, w.id); }}>Open welcome in WhatsApp</a>
            : <span className="self-center text-sm text-slate">Add a WhatsApp or phone number to this contact to send it on WhatsApp.</span>}
        </div>
      </div>
    );
  }
  return (
    <form action={action} className={`grid gap-4 rounded-2xl p-5 ${fresh ? "ring-1 ring-[rgb(242_82_29/.35)]" : "bg-panel"}`}>
      <input type="hidden" name="clientId" value={clientId} />
      <p className="font-semibold">{welcomedOn ? `Welcome prepared on ${welcomedOn}` : "Welcome the client"}</p>
      <p className="text-sm text-slate">A thank you, what to expect on WhatsApp, and the link to the onboarding form. You send it from WhatsApp; it can also go by email.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div><label htmlFor="wl-contact" className="label">Welcome</label>
          <select id="wl-contact" name="contactId" className="input" defaultValue={contacts.find((c) => c.primary)?.id ?? contacts[0]?.id}>{contacts.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
        </div>
        <label className="flex items-center gap-3 self-end pb-3 text-sm font-medium"><input type="checkbox" name="sendEmail" defaultChecked className="h-4 w-4 accent-[var(--color-orange)]" /> Also send it by email</label>
      </div>
      {state && !state.ok ? <p role="alert" className="alert alert-error">{state.error}</p> : null}
      <SubmitButton className={welcomedOn ? "btn btn-light" : "btn btn-orange"} pendingText="Preparing">{welcomedOn ? "Prepare the welcome again" : "Prepare welcome message"}</SubmitButton>
    </form>
  );
}
