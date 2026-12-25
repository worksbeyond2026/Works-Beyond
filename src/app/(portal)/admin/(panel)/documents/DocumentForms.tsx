"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { documentOpAction } from "./actions";

const val = (state: FormState, k: string, fallback = "") => { const x = state && !state.ok ? state.values?.[k] : undefined; return typeof x === "string" ? x : fallback; };

type Option = { id: string; companyName: string; reference: string; projects: { id: string; name: string; reference: string }[] };
type Tpl = { id: string; name: string; typeLabel: string; legal: boolean; reviewed: boolean };

export function NewDocumentForm({ action, clients, templates, initial }: { action: (s: FormState, f: FormData) => Promise<FormState>; clients: Option[]; templates: Tpl[]; initial: { clientId: string; projectId: string } }) {
  const [state, formAction] = useActionState(action, null);
  const [clientId, setClientId] = useState(val(state, "clientId", initial.clientId));
  const [templateId, setTemplateId] = useState(val(state, "templateId"));
  const client = clients.find((c) => c.id === clientId);
  const tpl = templates.find((t) => t.id === templateId);
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  return (
    <form action={formAction} className="card grid gap-5 p-6 md:p-8" noValidate>
      <Field name="templateId" label="Template" required error={err("templateId")}>
        <select id="templateId" name="templateId" className="input" value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
          <option value="">Choose a template</option>
          {templates.map((t) => <option key={t.id} value={t.id}>{t.typeLabel}: {t.name}</option>)}
        </select>
      </Field>
      {tpl?.legal && !tpl.reviewed ? <p className="alert alert-error">This is an agreement template that has not been marked as legally reviewed. Have a lawyer check the wording before you share it.</p> : null}
      <div className="grid gap-5 md:grid-cols-2">
        <Field name="clientId" label="Client" required error={err("clientId")}>
          <select id="clientId" name="clientId" className="input" value={clientId} onChange={(e) => setClientId(e.target.value)}>
            <option value="">Choose a client</option>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} · {c.reference}</option>)}
          </select>
        </Field>
        <Field name="projectId" label="Project" hint="Optional" error={err("projectId")}>
          <select id="projectId" name="projectId" className="input" defaultValue={val(state, "projectId", initial.projectId)} disabled={!client}>
            <option value="">No project</option>
            {client?.projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
          </select>
        </Field>
      </div>
      <Field name="title" label="Title" hint="Optional. Defaults to the document type and client name." error={err("title")}>
        <input id="title" name="title" className="input" defaultValue={val(state, "title")} maxLength={160} />
      </Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Creating">Create draft</SubmitButton></div>
    </form>
  );
}

export function EditDocumentForm({ action, body }: { action: (s: FormState, f: FormData) => Promise<FormState>; body: string }) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="grid gap-4" noValidate>
      <Field name="body" label="Document text" error={state && !state.ok ? state.fields?.body : undefined}
        hint="Headings start with ## , list items with - , tables use | bars |, **bold** for emphasis, and [[page-break]] starts a new page. HTML is not allowed.">
        <textarea id="body" name="body" className="input min-h-[32rem] font-mono text-sm leading-relaxed" defaultValue={val(state, "body", body)} maxLength={60000} spellCheck />
      </Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Saving">Save as new version</SubmitButton></div>
    </form>
  );
}

export function DocumentOps({ id, canShare, shareLabel, archived }: { id: string; canShare: boolean; shareLabel: string; archived: boolean }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const router = useRouter();
  const run = (op: "share" | "archive") => start(async () => { const r = await documentOpAction(id, op); setMsg(r.ok ? { ok: true, text: r.message ?? "Done." } : { ok: false, text: r.error }); router.refresh(); });
  if (archived) return <p className="mt-3 text-sm text-slate">Archived. The record and its PDFs are kept.</p>;
  return (
    <div className="mt-4 grid gap-2">
      <button type="button" className="btn btn-orange btn-sm" disabled={pending || !canShare} onClick={() => run("share")}>{shareLabel}</button>
      <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => { if (confirm("Archive this document? It is hidden from the client but kept on record.")) run("archive"); }}>Archive</button>
      {msg ? <p role={msg.ok ? "status" : "alert"} className={`alert ${msg.ok ? "alert-success" : "alert-error"}`}>{msg.text}</p> : null}
    </div>
  );
}

export function RetryRender({ id, versionId }: { id: string; versionId: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return <button type="button" className="btn btn-light btn-sm" disabled={pending} onClick={() => start(async () => { await documentOpAction(id, "retry", versionId); router.refresh(); })}>Try again</button>;
}

/** Refreshes the page every few seconds while a PDF is rendering. */
export function RefreshWhilePending({ pending }: { pending: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!pending) return;
    const t = setTimeout(() => router.refresh(), 2500);
    return () => clearTimeout(t);
  }, [pending, router]);
  return null;
}
