"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

type Action = (s: FormState, f: FormData) => Promise<FormState>;

/** The client's decision on one exact version. The version id and fingerprint travel with the form. */
export function DeliverableDecision({ action, versionId, contentHash, version, companyName }: { action: Action; versionId: string; contentHash: string; version: number; companyName: string }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values ?? {} : {};
  const [mode, setMode] = useState<"approve" | "changes" | "reject">((echoed.decision as "approve" | "changes" | "reject") ?? "approve");
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input type="hidden" name="versionId" value={versionId} />
      <input type="hidden" name="contentHash" value={contentHash} />
      <input type="hidden" name="decision" value={mode} />
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Your decision">
        {([["approve", "Approve"], ["changes", "Ask for changes"], ["reject", "Not accepted"]] as const).map(([k, l]) => (
          <button key={k} type="button" role="radio" aria-checked={mode === k} className={`btn btn-sm ${mode === k ? "btn-dark" : "btn-light"}`} onClick={() => setMode(k)}>{l}</button>
        ))}
      </div>
      <Field name="dc-note" label={mode === "approve" ? "Comment (optional)" : mode === "changes" ? "What should change?" : "Why does this not work for you?"} error={err("note")} required={mode !== "approve"}>
        <textarea id="dc-note" name="note" className="input" rows={4} maxLength={4000} defaultValue={(echoed.note as string) ?? ""} aria-invalid={err("note") ? true : undefined} placeholder={mode === "changes" ? "Be as specific as you can: which part, and what you would like instead." : undefined} />
      </Field>
      {mode === "approve" ? (
        <div>
          <label className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="confirm" className="mt-1 h-4 w-4 accent-[#f2521d]" aria-invalid={err("confirm") ? true : undefined} /> <span>I approve version {version} on behalf of {companyName}. I understand later versions need their own approval.</span></label>
          {err("confirm") ? <p className="field-error">{err("confirm")}</p> : null}
        </div>
      ) : null}
      <FormAlert state={state} />
      <div><SubmitButton className={`btn ${mode === "approve" ? "btn-orange" : "btn-dark"}`} pendingText="Sending">{mode === "approve" ? `Approve version ${version}` : mode === "changes" ? "Send change request" : "Send"}</SubmitButton></div>
    </form>
  );
}

/** Approve or decline a change request with its price, for the exact text the client is reading. */
export function ChangeDecision({ action, contentHash, total, companyName }: { action: Action; contentHash: string; total: string; companyName: string }) {
  const [state, formAction] = useActionState(action, null);
  const [declining, setDeclining] = useState(false);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <input type="hidden" name="contentHash" value={contentHash} />
      <input type="hidden" name="decision" value={declining ? "decline" : "accept"} />
      {declining ? (
        <Field name="cd-note" label="Reason (optional)" error={err("note")}><textarea id="cd-note" name="note" className="input" rows={3} maxLength={2000} /></Field>
      ) : (
        <div>
          <label className="flex items-start gap-3 text-[.95rem]"><input type="checkbox" name="confirm" className="mt-1 h-4 w-4 accent-[#f2521d]" /> <span>I approve this change on behalf of {companyName}, including the additional {total}.</span></label>
          {err("confirm") ? <p className="field-error">{err("confirm")}</p> : null}
        </div>
      )}
      <FormAlert state={state} />
      <div className="flex flex-wrap gap-2">
        {declining ? <><SubmitButton className="btn btn-dark" pendingText="Sending">Decline the change</SubmitButton><button type="button" className="btn btn-light" onClick={() => setDeclining(false)}>Back</button></>
          : <><SubmitButton className="btn btn-orange" pendingText="Approving">Approve the change</SubmitButton><button type="button" className="btn btn-light" onClick={() => setDeclining(true)}>Decline</button></>}
      </div>
    </form>
  );
}
