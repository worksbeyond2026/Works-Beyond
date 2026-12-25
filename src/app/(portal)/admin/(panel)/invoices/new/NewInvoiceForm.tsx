"use client";
import { useActionState, useState } from "react";
import { Field, FormAlert, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { invoiceKinds } from "@/portal/server/billing/types";

type Client = { id: string; companyName: string; reference: string; projects: { id: string; name: string; reference: string }[] };
type Offer = { id: string; clientId: string; reference: string; title: string; invoices: number; totalMinor: string; schedule: { index: number; label: string; percentBps: number; amountMinor: string }[] };
const rupees = (minor: string) => { const v = BigInt(minor); return `₹${new Intl.NumberFormat("en-IN").format(v / 100n)}${v % 100n ? `.${String(v % 100n).padStart(2, "0")}` : ""}`; };

export function NewInvoiceForm({ action, clients, offers, clientId, offerId }: { action: (s: FormState, f: FormData) => Promise<FormState>; clients: Client[]; offers: Offer[]; clientId: string; offerId: string }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const pick = (k: string, d: string) => (typeof echoed?.[k] === "string" ? (echoed[k] as string) : d);
  const [client, setClient] = useState(pick("clientId", clientId));
  const [offer, setOffer] = useState(pick("offerId", offerId));
  const [instalment, setInstalment] = useState(pick("instalment", ""));
  const [kind, setKind] = useState(pick("kind", "CUSTOM"));
  const err = (f: string) => (state && !state.ok ? state.fields?.[f] : undefined);
  const projects = clients.find((c) => c.id === client)?.projects ?? [];
  const clientOffers = offers.filter((o) => o.clientId === client);
  const chosen = clientOffers.find((o) => o.id === offer);
  return (
    <form action={formAction} className="card grid max-w-3xl gap-5 p-6 md:p-8" noValidate>
      <Field name="clientId" label="Client" required error={err("clientId")}>
        <select id="clientId" name="clientId" className="input" value={client} onChange={(e) => { setClient(e.target.value); setOffer(""); setInstalment(""); }}>
          <option value="">Choose a client</option>
          {clients.map((c) => <option key={c.id} value={c.id}>{c.companyName} · {c.reference}</option>)}
        </select>
      </Field>
      {clientOffers.length ? (
        <Field name="offerId" label="From an accepted quotation" hint="Optional. Copies the agreed lines and tax." error={err("offerId")}>
          <select id="offerId" name="offerId" className="input" value={offer} onChange={(e) => { setOffer(e.target.value); setInstalment(""); }}>
            <option value="">Start blank</option>
            {clientOffers.map((o) => <option key={o.id} value={o.id}>{o.reference} · {o.title} · {rupees(o.totalMinor)}{o.invoices ? ` · ${o.invoices} invoiced` : ""}</option>)}
          </select>
        </Field>
      ) : null}
      {chosen?.schedule.length ? (
        <fieldset className="grid gap-2">
          <legend className="mb-2 font-semibold">What to invoice</legend>
          <label className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 ${instalment === "" ? "border-orange bg-[#fff8f3]" : "border-line"}`}>
            <span><input type="radio" name="instalment" value="" checked={instalment === ""} onChange={() => setInstalment("")} className="mr-3 accent-[#f2521d]" />Every line, in full</span><span className="font-semibold">{rupees(chosen.totalMinor)}</span>
          </label>
          {chosen.schedule.map((x) => (
            <label key={x.index} className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-4 ${instalment === String(x.index) ? "border-orange bg-[#fff8f3]" : "border-line"}`}>
              <span><input type="radio" name="instalment" value={String(x.index)} checked={instalment === String(x.index)} onChange={() => { setInstalment(String(x.index)); setKind(x.index === 0 ? "ADVANCE" : x.index === chosen.schedule.length - 1 ? "FINAL" : "MILESTONE"); }} className="mr-3 accent-[#f2521d]" />{x.label} ({x.percentBps / 100}%)</span><span className="font-semibold">{rupees(x.amountMinor)}</span>
            </label>
          ))}
        </fieldset>
      ) : null}
      <fieldset className="grid gap-2">
        <legend className="mb-2 font-semibold">Kind of invoice</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          {invoiceKinds.map(([v, l]) => (
            <label key={v} className={`cursor-pointer rounded-2xl border px-4 py-3 text-center font-medium ${kind === v ? "border-orange bg-[#fff8f3]" : "border-line"}`}>
              <input type="radio" name="kind" value={v} checked={kind === v} onChange={() => setKind(v)} className="sr-only" />{l}
            </label>
          ))}
        </div>
      </fieldset>
      <Field name="projectId" label="Project" hint="Optional" error={err("projectId")}>
        <select id="projectId" name="projectId" className="input" defaultValue={pick("projectId", "")} key={client}>
          <option value="">{chosen ? "Same as the quotation" : "No project"}</option>
          {projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
        </select>
      </Field>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-orange" pendingText="Creating">Create draft</SubmitButton></div>
    </form>
  );
}
