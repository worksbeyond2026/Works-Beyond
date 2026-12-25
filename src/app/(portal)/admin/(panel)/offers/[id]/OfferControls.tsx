"use client";
import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { offerOpAction } from "../actions";

export function OfferOps({ id, canSend, sendLabel, canWithdraw, canConvert, sendHint }: { id: string; canSend: boolean; sendLabel: string; canWithdraw: boolean; canConvert: boolean; sendHint?: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (op: "send" | "withdraw" | "duplicate" | "convert", confirmText?: string) => {
    if (confirmText && !confirm(confirmText)) return;
    start(async () => {
      const r = await offerOpAction(id, op);
      if (r) setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error });
      router.refresh();
    });
  };
  return (
    <div className="mt-4 grid gap-2">
      {canSend ? <button type="button" className="btn btn-orange btn-sm" disabled={pending} onClick={() => run("send", "Send this to the client? They are emailed and can accept it in their portal. The sent version cannot be edited afterwards.")}>{sendLabel}</button> : null}
      {sendHint ? <p className="hint">{sendHint}</p> : null}
      {canConvert ? <button type="button" className="btn btn-dark btn-sm" disabled={pending} onClick={() => run("convert", "Add the accepted scope and budget to a project?")}>Turn into project scope</button> : null}
      <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run("duplicate")}>Duplicate</button>
      {canWithdraw ? <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => run("withdraw", "Withdraw this? The client will no longer be able to accept it.")}>Withdraw</button> : null}
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
    </div>
  );
}

export function TemplateForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-3 grid gap-2">
      <Field name="tpl-name" label="Template name" error={state && !state.ok ? state.fields?.name : undefined}><input id="tpl-name" name="name" className="input" maxLength={120} placeholder="Website project" /></Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-light btn-sm" pendingText="Saving">Save as template</SubmitButton></div>
    </form>
  );
}

export function ReplyForm({ action }: { action: (s: FormState, f: FormData) => Promise<FormState> }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="mt-4 grid gap-2">
      <label htmlFor="reply" className="sr-only">Reply to the client</label>
      <textarea id="reply" name="body" className="input min-h-20" maxLength={4000} placeholder="Reply to the client" />
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-dark btn-sm" pendingText="Posting">Post reply</SubmitButton></div>
    </form>
  );
}
