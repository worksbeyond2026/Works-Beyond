"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";

type Client = { id: string; companyName: string; reference: string; projects: { id: string; name: string; reference: string }[] };

export function NewOfferForm({ action, clients, templates, kind, clientId, projectId }: {
  action: (s: FormState, f: FormData) => Promise<FormState>; clients: Client[]; templates: { id: string; kind: string; name: string }[]; kind: "PROPOSAL" | "QUOTATION"; clientId: string; projectId: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const [k, setK] = useState<string>(typeof echoed?.kind === "string" ? echoed.kind : kind);
  const [client, setClient] = useState<string>(typeof echoed?.clientId === "string" ? echoed.clientId : clientId);
  const err = (f: string) => (state && !state.ok ? state.fields?.[f] : undefined);
  const projects = clients.find((c) => c.id === client)?.projects ?? [];
  const tpls = templates.filter((t) => t.kind === k);
  return (
    <form action={formAction} className="card grid max-w-3xl gap-5 p-6 md:p-8" noValidate>
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">What are you preparing?</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {([["QUOTATION", "Quotation", "Itemised prices, tax and terms."], ["PROPOSAL", "Proposal", "Scope, deliverables and timeline, with pricing."]] as const).map(([v, l, d]) => (
            <label key={v} className={`cursor-pointer rounded-2xl border p-4 ${k === v ? "border-orange bg-[#fff8f3]" : "border-line"}`}>
              <input type="radio" name="kind" value={v} checked={k === v} onChange={() => setK(v)} className="sr-only" />
              <span className="block font-semibold">{l}</span><span className="block text-sm text-slate">{d}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Field name="clientId" label="Client" required error={err("clientId")}>
        <select id="clientId" name="clientId" className="input" value={client} onChange={(e) => setClient(e.target.value)}>
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} · {c.reference}</option>)}
        </select>
      </Field>
      <Field name="projectId" label="Project" hint="Optional. Leave empty for a new engagement." error={err("projectId")}>
        <select id="projectId" name="projectId" className="input" defaultValue={projectId} key={client}>
          <option value="">No project yet</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
        </select>
      </Field>
      <Field name="title" label="Title" hint="Optional. We suggest one from the client name." error={err("title")}><input id="title" name="title" className="input" maxLength={200} defaultValue={typeof echoed?.title === "string" ? echoed.title : ""} /></Field>
      {tpls.length ? (
        <Field name="templateId" label="Start from a template" error={err("templateId")}>
          <select id="templateId" name="templateId" className="input" defaultValue="">
            <option value="">Blank</option>
            {tpls.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        </Field>
      ) : null}
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Creating">Create draft</SubmitButton></div>
    </form>
  );
}
