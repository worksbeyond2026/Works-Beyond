"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Spinner } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";
import { priceOffer, parsePercent, parseQuantity } from "@/portal/server/offers/pricing";
import { billingLabel, proposalSections, taxModeLabel } from "@/portal/server/offers/types";

export type Row = { key: string; name: string; desc: string; qty: string; unit: string; discount: string; billing: "ONE_TIME" | "MONTHLY" | "HOURLY"; optional: boolean; serviceId: string; packageId: string };
type Pkg = { id: string; name: string; description: string | null; priceMinor: string | null; billingType: "ONE_TIME" | "MONTHLY" | "HOURLY"; inclusions: string[] };
type Svc = { id: string; name: string; packages: Pkg[] };
export type EditorValues = {
  kind: "PROPOSAL" | "QUOTATION"; title: string; projectId: string; validUntil: string; discount: string; taxMode: "NONE" | "GST_INTRA" | "GST_INTER"; taxRate: string;
  schedule: string; terms: string; paymentTerms: string; internalNotes: string; sections: Record<string, string>; rows: Row[]; version: number;
};

const rupees = (minor: bigint) => `₹${new Intl.NumberFormat("en-IN").format(minor / 100n)}${minor % 100n ? `.${String(minor % 100n).padStart(2, "0")}` : ""}`;
const toMinor = (s: string): bigint | null => { const m = s.replace(/[,\s₹]/g, "").match(/^(\d{1,13})(?:\.(\d{1,2}))?$/); return m ? BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0")) : null; };
let seq = 0;
const newKey = () => `r${Date.now().toString(36)}${seq++}`;
export const blankRow = (): Row => ({ key: newKey(), name: "", desc: "", qty: "1", unit: "", discount: "", billing: "ONE_TIME", optional: false, serviceId: "", packageId: "" });

export function OfferEditor({ id, action, values, projects, services, taxReady }: {
  id: string; action: (id: string, f: FormData) => Promise<ActionResult>; values: EditorValues;
  projects: { id: string; name: string; reference: string }[]; services: Svc[]; taxReady: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(values.rows.length ? values.rows : [blankRow()]);
  const [discount, setDiscount] = useState(values.discount);
  const [taxMode, setTaxMode] = useState(values.taxMode);
  const [taxRate, setTaxRate] = useState(values.taxRate);
  const [schedule, setSchedule] = useState(values.schedule);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const fieldErr = (k: string) => (result && !result.ok ? result.fields?.[k] : undefined);
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => setRows((rs) => { const n = [...rs]; const j = i + d; if (j < 0 || j >= n.length) return rs; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });

  // A browser estimate only: the saved and sent totals are always computed on the server.
  const estimate = useMemo(() => {
    try {
      const lines = rows.filter((r) => r.name || r.unit).map((r) => {
        const unit = toMinor(r.unit); const q = parseQuantity(r.qty || "1"); const d = parsePercent(r.discount);
        if (unit === null || q === null || d === null) throw new Error("x");
        return { name: r.name, quantityMilli: q, unitMinor: unit, discountBps: d, billingType: r.billing, optional: r.optional };
      });
      const sched = schedule.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const m = l.match(/^(.+?)\s*\|\s*([\d.]+)\s*%?$/); const b = m ? parsePercent(m[2]!) : null; if (!m || !b) throw new Error("x"); return { label: m[1]!, percentBps: b }; });
      return priceOffer({ lines, discountMinor: toMinor(discount || "0") ?? 0n, taxMode, taxRateBps: taxMode === "NONE" ? 0 : (parsePercent(taxRate) ?? 0), schedule: sched });
    } catch {
      return null;
    }
  }, [rows, discount, taxMode, taxRate, schedule]);

  function addPackage(value: string) {
    if (!value) return;
    const [sid, pid] = value.split(":");
    const s = services.find((x) => x.id === sid);
    const p = s?.packages.find((x) => x.id === pid);
    if (!s) return;
    const row: Row = p
      ? { ...blankRow(), name: `${s.name}: ${p.name}`, desc: [p.description, p.inclusions.length ? `Includes ${p.inclusions.join(", ")}.` : null].filter(Boolean).join(" "), unit: p.priceMinor ? (BigInt(p.priceMinor) / 100n).toString() + (BigInt(p.priceMinor) % 100n ? `.${String(BigInt(p.priceMinor) % 100n).padStart(2, "0")}` : "") : "", billing: p.billingType, serviceId: s.id, packageId: p.id }
      : { ...blankRow(), name: s.name, serviceId: s.id };
    setRows((rs) => [...rs.filter((r) => r.name || r.unit || r.desc), row]);
  }

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    start(async () => {
      const r = await action(id, fd);
      setResult(r);
      if (r.ok) router.refresh();
    });
  }

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-6" noValidate>
      <input type="hidden" name="version" value={values.version} />
      <section className="card grid gap-5 p-6 md:p-8">
        <div className="grid gap-5 lg:grid-cols-[1fr_12rem]">
          <Field name="title" label="Title" required error={fieldErr("title")}><input id="title" name="title" className="input" defaultValue={values.title} maxLength={200} /></Field>
          <Field name="validUntil" label="Valid until" required error={fieldErr("validUntil")}><input id="validUntil" name="validUntil" type="date" className="input" defaultValue={values.validUntil} /></Field>
        </div>
        <Field name="projectId" label="Project" hint="Optional" error={fieldErr("projectId")}>
          <select id="projectId" name="projectId" className="input" defaultValue={values.projectId}>
            <option value="">No project yet</option>
            {projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
          </select>
        </Field>
      </section>

      {values.kind === "PROPOSAL" ? (
        <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="sec-h">
          <div><h2 id="sec-h" className="text-xl font-semibold">Proposal</h2><p className="mt-1 text-slate">Fill the sections that apply. Empty ones are left out. Start a line with - for a bullet.</p></div>
          <div className="grid gap-5 2xl:grid-cols-2">
            {proposalSections.map(([k, label]) => (
              <Field key={k} name={`section_${k}`} label={label}><textarea id={`section_${k}`} name={`section_${k}`} className="input min-h-28" defaultValue={values.sections[k] ?? ""} maxLength={12000} /></Field>
            ))}
          </div>
        </section>
      ) : null}

      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="items-h">
        <div className="grid gap-3 2xl:grid-cols-[1fr_18rem] 2xl:items-end">
          <div><h2 id="items-h" className="text-xl font-semibold">Pricing</h2><p className="mt-1 text-slate">Prices exclude tax. Optional extras are shown to the client but not counted.</p></div>
          <div className="min-w-0">
            <label htmlFor="add-package" className="sr-only">Add from the catalogue</label>
            <select id="add-package" className="input" value="" onChange={(e) => addPackage(e.target.value)}>
              <option value="">Add from the catalogue</option>
              {services.map((s) => (
                <optgroup key={s.id} label={s.name}>
                  <option value={`${s.id}:`}>{s.name} (custom price)</option>
                  {s.packages.map((p) => <option key={p.id} value={`${s.id}:${p.id}`}>{p.name}{p.priceMinor ? ` · ${rupees(BigInt(p.priceMinor))}` : " · price on request"}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
        </div>
        {fieldErr("items") ? <p className="field-error">{fieldErr("items")}</p> : null}
        <ol className="grid gap-3">
          {rows.map((r, i) => {
            const e = (k: string) => fieldErr(`items.${i}.${k}`);
            return (
              <li key={r.key} className={`grid gap-3 rounded-2xl p-4 ${r.optional ? "bg-[#fff8f3]" : "bg-panel"}`}>
                <input type="hidden" name="item_optional" value={r.optional ? "1" : "0"} />
                <input type="hidden" name="item_service" value={r.serviceId} />
                <input type="hidden" name="item_package" value={r.packageId} />
                <Field name={`item-name-${i}`} label={`Line ${i + 1}`} error={e("name")}><input id={`item-name-${i}`} name="item_name" className="input" value={r.name} onChange={(ev) => set(r.key, { name: ev.target.value })} placeholder="Homepage design" maxLength={200} /></Field>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field name={`item-qty-${i}`} label="Qty" error={e("quantity")}><input id={`item-qty-${i}`} name="item_qty" className="input" inputMode="decimal" value={r.qty} onChange={(ev) => set(r.key, { qty: ev.target.value })} /></Field>
                  <Field name={`item-unit-${i}`} label="Rate (₹)" error={e("unit")}><input id={`item-unit-${i}`} name="item_unit" className="input" inputMode="decimal" value={r.unit} onChange={(ev) => set(r.key, { unit: ev.target.value })} placeholder="25000" /></Field>
                  <Field name={`item-disc-${i}`} label="Discount %" error={e("discount")}><input id={`item-disc-${i}`} name="item_discount" className="input" inputMode="decimal" value={r.discount} onChange={(ev) => set(r.key, { discount: ev.target.value })} placeholder="0" /></Field>
                  <Field name={`item-bill-${i}`} label="Billing">
                    <select id={`item-bill-${i}`} name="item_billing" className="input" value={r.billing} onChange={(ev) => set(r.key, { billing: ev.target.value as Row["billing"] })}>
                      {Object.entries(billingLabel).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                    </select>
                  </Field>
                </div>
                <label htmlFor={`item-desc-${i}`} className="sr-only">Line {i + 1} description</label>
                <textarea id={`item-desc-${i}`} name="item_desc" className="input min-h-16" value={r.desc} onChange={(ev) => set(r.key, { desc: ev.target.value })} placeholder="Description (optional)" maxLength={1000} />
                <div className="flex flex-wrap items-center gap-2">
                  <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={r.optional} onChange={(ev) => set(r.key, { optional: ev.target.checked })} className="h-4 w-4 accent-[#f2521d]" /> Optional extra</label>
                  <span className="flex-1" />
                  <button type="button" className="btn btn-light btn-sm !px-3" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move line ${i + 1} up`}>↑</button>
                  <button type="button" className="btn btn-light btn-sm !px-3" disabled={i === rows.length - 1} onClick={() => move(i, 1)} aria-label={`Move line ${i + 1} down`}>↓</button>
                  <button type="button" className="btn btn-danger btn-sm !px-3" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blankRow()]))} aria-label={`Remove line ${i + 1}`}>✕</button>
                </div>
              </li>
            );
          })}
        </ol>
        <div><button type="button" className="btn btn-light btn-sm" onClick={() => setRows((rs) => [...rs, blankRow()])} disabled={rows.length >= 60}>Add a line</button></div>

        <div className="grid gap-5 border-t border-line pt-5 sm:grid-cols-2 2xl:grid-cols-3">
          <Field name="discount" label="Overall discount (₹)" hint="Taken off the one time subtotal." error={fieldErr("discount")}><input id="discount" name="discount" className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></Field>
          <Field name="taxMode" label="Tax" error={fieldErr("taxMode")} hint={taxReady ? undefined : "Record your GST registration in Settings to add GST."}>
            <select id="taxMode" name="taxMode" className="input" value={taxMode} onChange={(e) => setTaxMode(e.target.value as EditorValues["taxMode"])}>
              {Object.entries(taxModeLabel).map(([k, l]) => <option key={k} value={k} disabled={k !== "NONE" && !taxReady}>{l}</option>)}
            </select>
          </Field>
          {taxMode !== "NONE" ? <Field name="taxRate" label="GST rate (%)" error={fieldErr("taxRate")}><input id="taxRate" name="taxRate" className="input" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field> : <input type="hidden" name="taxRate" value="" />}
        </div>
        <Field name="schedule" label="Payment schedule" hint='One instalment per line, adding up to 100%: "Advance | 50". Leave empty for none.' error={fieldErr("schedule") ?? fieldErr("paymentSchedule")}>
          <textarea id="schedule" name="schedule" className="input min-h-24" value={schedule} onChange={(e) => setSchedule(e.target.value)} placeholder={"Advance | 50\nOn launch | 50"} maxLength={2000} />
        </Field>

        <div className="rounded-2xl bg-ink p-5 text-white" aria-live="polite">
          <p className="text-xs font-bold uppercase tracking-wider text-mist">Estimate</p>
          {estimate ? (
            <dl className="mt-3 grid max-w-md gap-2 text-[.95rem]">
              <div className="flex justify-between gap-4"><dt className="text-mist">One time subtotal</dt><dd>{rupees(estimate.oneTime.subtotalMinor)}</dd></div>
              {estimate.oneTime.discountMinor ? <div className="flex justify-between gap-4"><dt className="text-mist">Discount</dt><dd>minus {rupees(estimate.oneTime.discountMinor)}</dd></div> : null}
              {estimate.oneTime.tax.map((t) => <div key={t.label} className="flex justify-between gap-4"><dt className="text-mist">{t.label}</dt><dd>{rupees(t.amountMinor)}</dd></div>)}
              <div className="flex justify-between gap-4 font-semibold"><dt>One time total</dt><dd className="text-orange">{rupees(estimate.oneTime.totalMinor)}</dd></div>
              {estimate.monthly.totalMinor ? <div className="flex justify-between gap-4 font-semibold"><dt>Monthly total</dt><dd>{rupees(estimate.monthly.totalMinor)}</dd></div> : null}
              {estimate.optionalMinor ? <div className="flex justify-between gap-4"><dt className="text-mist">Optional extras</dt><dd>{rupees(estimate.optionalMinor)}</dd></div> : null}
            </dl>
          ) : <p className="mt-2 text-sm text-mist">Fix the highlighted values to see totals.</p>}
          <p className="mt-3 text-xs text-mist">The exact totals are calculated on the server when you save and send.</p>
        </div>
      </section>

      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="terms-h">
        <h2 id="terms-h" className="text-xl font-semibold">Terms</h2>
        <Field name="paymentTerms" label="Payment terms" error={fieldErr("paymentTerms")}><textarea id="paymentTerms" name="paymentTerms" className="input min-h-24" defaultValue={values.paymentTerms} maxLength={6000} /></Field>
        <Field name="terms" label="Terms and conditions" error={fieldErr("terms")}><textarea id="terms" name="terms" className="input min-h-32" defaultValue={values.terms} maxLength={12000} /></Field>
        <div className="rounded-2xl bg-[#fff8f3] p-4"><Field name="internalNotes" label="Internal notes" hint="Only your team sees these." error={fieldErr("internalNotes")}><textarea id="internalNotes" name="internalNotes" className="input min-h-20" defaultValue={values.internalNotes} maxLength={6000} /></Field></div>
      </section>

      {result ? <p role={result.ok ? "status" : "alert"} className={`alert ${result.ok ? "alert-success" : "alert-error"}`}>{result.ok ? result.message : result.error}</p> : null}
      <div className="sticky bottom-4 z-10 flex justify-end">
        <button type="submit" className="btn btn-orange shadow-lg" disabled={pending} aria-busy={pending}>{pending ? <><Spinner />Saving</> : "Save draft"}</button>
      </div>
    </form>
  );
}
