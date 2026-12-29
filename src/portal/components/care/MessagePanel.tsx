"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import { openWhatsappAction, confirmWhatsappAction, sendCareEmailAction } from "@/app/(portal)/admin/(panel)/care/actions";

type Recipient = { key: string; name: string; email: string | null; whatsapp: string | null; preferred: boolean };
type Target = { renewalId?: string; invoiceId?: string; requestId?: string; clientId?: string };

/**
 * Compose a reminder from the owner's template, edit it, preview it and send it by email, or open it in
 * WhatsApp. A WhatsApp message is recorded as "opened" until the owner confirms they sent it: opening a
 * chat is not proof that anything was sent or delivered.
 */
export function MessagePanel({ target, draft, back, nonce, preferred }: { target: Target; draft: { subject: string; body: string; whatsapp: string; recipients: Recipient[] }; back: string; nonce: string; preferred: string }) {
  const [tab, setTab] = useState<"email" | "whatsapp">(preferred === "WHATSAPP" ? "whatsapp" : "email");
  const emailTo = draft.recipients.filter((r) => r.email);
  const waTo = draft.recipients.filter((r) => r.whatsapp);
  return (
    <div>
      <div role="tablist" aria-label="How to send" className="flex flex-wrap gap-2">
        {(["email", "whatsapp"] as const).map((t) => <button key={t} type="button" role="tab" aria-selected={tab === t} className={`btn btn-sm ${tab === t ? "btn-dark" : "btn-light"}`} onClick={() => setTab(t)}>{t === "email" ? "Email" : "WhatsApp"}</button>)}
      </div>
      <div className="mt-5">
        {tab === "email" ? <EmailForm target={target} draft={draft} recipients={emailTo} back={back} nonce={nonce} /> : <WhatsappForm target={target} text={draft.whatsapp} recipients={waTo} back={back} />}
      </div>
    </div>
  );
}

function hidden(target: Target) {
  return Object.entries(target).filter(([, v]) => v).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
}

function EmailForm({ target, draft, recipients, back, nonce }: { target: Target; draft: { subject: string; body: string }; recipients: Recipient[]; back: string; nonce: string }) {
  const [state, action] = useActionState(sendCareEmailAction, null);
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const [preview, setPreview] = useState(false);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  if (!recipients.length) return <p className="text-slate">No contact has an email address. Add one on the client page.</p>;
  return (
    <form action={action} className="grid gap-4" noValidate>
      {hidden(target)}
      <input type="hidden" name="nonce" value={nonce} />
      <input type="hidden" name="back" value={back} />
      <Field name="em-recipient" label="To" error={err("recipient")}>
        <select id="em-recipient" name="recipient" className="input" defaultValue={recipients.find((r) => r.preferred)?.key ?? recipients[0]!.key}>
          {recipients.map((r) => <option key={r.key} value={r.key}>{r.name} ({r.email})</option>)}
        </select>
      </Field>
      {preview ? (
        <div className="rounded-2xl bg-panel p-5" aria-label="Email preview">
          <p className="text-sm text-slate">Subject</p>
          <p className="font-semibold">{subject}</p>
          <div className="mt-4 grid gap-3 text-[.95rem]">{body.split(/\n{2,}/).map((p, i) => <p key={i} className="whitespace-pre-wrap">{p}</p>)}</div>
          <p className="mt-4 text-sm text-slate">The email adds your logo, a button (the secure link when there is one, otherwise WhatsApp) and the usual footer. Write [secure link] where the link should go.</p>
          <input type="hidden" name="subject" value={subject} />
          <input type="hidden" name="body" value={body} />
        </div>
      ) : (
        <>
          <Field name="em-subject" label="Subject" error={err("subject")}><input id="em-subject" name="subject" className="input" maxLength={200} value={subject} onChange={(e) => setSubject(e.target.value)} /></Field>
          <Field name="em-body" label="Message" error={err("body")} hint="Edit freely. Never include passwords, codes or keys."><textarea id="em-body" name="body" className="input" rows={9} maxLength={4000} value={body} onChange={(e) => setBody(e.target.value)} /></Field>
        </>
      )}
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-light" onClick={() => setPreview(!preview)}>{preview ? "Edit" : "Preview"}</button>
        <SubmitButton className="btn btn-orange" pendingText="Sending">Send email</SubmitButton>
      </div>
    </form>
  );
}

function WhatsappForm({ target, text: initial, recipients, back }: { target: Target; text: string; recipients: Recipient[]; back: string }) {
  const [text, setText] = useState(initial);
  const [to, setTo] = useState(recipients.find((r) => r.preferred)?.key ?? recipients[0]?.key ?? "");
  const [opened, setOpened] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!recipients.length) return <p className="text-slate">No contact has a valid WhatsApp number. Add one with the country code on the client page.</p>;
  return (
    <div className="grid gap-4">
      <Field name="wa-to" label="To"><select id="wa-to" className="input" value={to} onChange={(e) => setTo(e.target.value)}>{recipients.map((r) => <option key={r.key} value={r.key}>{r.name} (+{r.whatsapp})</option>)}</select></Field>
      <Field name="wa-text" label="Message"><textarea id="wa-text" className="input" rows={6} maxLength={1500} value={text} onChange={(e) => setText(e.target.value)} /></Field>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-light" onClick={async () => { try { await navigator.clipboard.writeText(text); setMsg({ ok: true, text: "Copied." }); } catch { setMsg({ ok: false, text: "Copy did not work here. Select the text and copy it." }); } }}>Copy text</button>
        <button type="button" className="btn btn-dark" disabled={pending} onClick={() => {
          // Open the tab first, inside the click, so pop up blockers allow it; then point it at the chat.
          const w = window.open("about:blank", "_blank");
          start(async () => {
            const r = await openWhatsappAction({ ...target, recipient: to, text });
            if (!r.ok) { w?.close(); setMsg({ ok: false, text: r.error }); return; }
            if (w) { w.opener = null; w.location.href = r.data!.href; } else window.location.href = r.data!.href;
            setOpened(r.data!.id); setMsg(null); router.refresh();
          });
        }}>{pending ? "Opening" : "Open WhatsApp"}</button>
      </div>
      {opened ? (
        <div className="rounded-2xl bg-[#fff8e1] p-4 text-[.95rem] text-[#5c4100]">
          <p>Recorded as <strong>opened</strong>. It is only marked as sent once you confirm you sent it in WhatsApp.</p>
          <button type="button" className="btn btn-dark btn-sm mt-3" disabled={pending} onClick={() => start(async () => { const r = await confirmWhatsappAction(opened, back); setMsg(r.ok ? { ok: true, text: r.message ?? "Recorded as sent." } : { ok: false, text: r.error }); if (r.ok) setOpened(null); router.refresh(); })}>I sent it</button>
        </div>
      ) : null}
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
    </div>
  );
}

/** For an earlier WhatsApp message that is still only "opened". */
export function ConfirmSentButton({ id, back }: { id: string; back: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => start(async () => { await confirmWhatsappAction(id, back); router.refresh(); })}>{pending ? "Saving" : "I sent it"}</button>;
}
