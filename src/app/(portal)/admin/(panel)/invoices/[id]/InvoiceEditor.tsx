"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, Spinner } from "@/portal/components/forms";
import type { ActionResult } from "@/portal/server/errors";
import { priceOffer, parsePercent, parseQuantity } from "@/portal/server/offers/pricing";
import { taxModeLabel } from "@/portal/server/offers/types";
import { invoiceKinds } from "@/portal/server/billing/types";

export type Row = { key: string; name: string; desc: string; sac: string; qty: string; unit: string; discount: string };
export type InvoiceValues = {
  title: string; kind: string; projectId: string; dueDate: string; discount: string; taxMode: "NONE" | "GST_INTRA" | "GST_INTER"; taxRate: string;
  notes: string; paymentTerms: string; internalNotes: string; allowManual: boolean; allowRazorpay: boolean; allowPartial: boolean; repeatMonthly: boolean; rows: Row[]; version: number;
};

const rupees = (minor: bigint) => `₹${new Intl.NumberFormat("en-IN").format(minor / 100n)}${minor % 100n ? `.${String(minor % 100n).padStart(2, "0")}` : ""}`;
const toMinor = (s: string): bigint | null => { const m = s.replace(/[,\s₹]/g, "").match(/^(\d{1,13})(?:\.(\d{1,2}))?$/); return m ? BigInt(m[1]!) * 100n + BigInt((m[2] ?? "").padEnd(2, "0")) : null; };
let seq = 0;
const newKey = () => `r${Date.now().toString(36)}${seq++}`;
export const blankRow = (): Row => ({ key: newKey(), name: "", desc: "", sac: "", qty: "1", unit: "", discount: "" });

export function InvoiceEditor({ id, action, values, projects, taxReady, razorpay }: {
  id: string; action: (id: string, f: FormData) => Promise<ActionResult>; values: InvoiceValues; projects: { id: string; name: string; reference: string }[]; taxReady: boolean; razorpay: boolean;
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Row[]>(values.rows.length ? values.rows : [blankRow()]);
  const [discount, setDiscount] = useState(values.discount);
  const [taxMode, setTaxMode] = useState(values.taxMode);
  const [taxRate, setTaxRate] = useState(values.taxRate);
  const [pending, start] = useTransition();
  const [result, setResult] = useState<ActionResult | null>(null);
  const fieldErr = (k: string) => (result && !result.ok ? result.fields?.[k] : undefined);
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => setRows((rs) => { const n = [...rs]; const j = i + d; if (j < 0 || j >= n.length) return rs; [n[i], n[j]] = [n[j]!, n[i]!]; return n; });

  // A browser estimate only: issued totals are always computed on the server.
  const estimate = useMemo(() => {
    try {
      const lines = rows.filter((r) => r.name || r.unit).map((r) => {
        const unit = toMinor(r.unit); const q = parseQuantity(r.qty || "1"); const d = parsePercent(r.discount);
        if (unit === null || q === null || d === null) throw new Error("x");
        return { name: r.name, quantityMilli: q, unitMinor: unit, discountBps: d, billingType: "ONE_TIME" as const, optional: false };
      });
      return priceOffer({ lines, discountMinor: toMinor(discount || "0") ?? 0n, taxMode, taxRateBps: taxMode === "NONE" ? 0 : (parsePercent(taxRate) ?? 0), schedule: [] }).oneTime;
    } catch {
      return null;
    }
  }, [rows, discount, taxMode, taxRate]);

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
          <Field name="dueDate" label="Due date" required error={fieldErr("dueDate")}><input id="dueDate" name="dueDate" type="date" className="input" defaultValue={values.dueDate} /></Field>
        </div>
        <div className="grid gap-5 sm:grid-cols-2">
          <Field name="kind" label="Kind" error={fieldErr("kind")}>
            <select id="kind" name="kind" className="input" defaultValue={values.kind}>{invoiceKinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </Field>
          <Field name="projectId" label="Project" hint="Optional" error={fieldErr("projectId")}>
            <select id="projectId" name="projectId" className="input" defaultValue={values.projectId}>
              <option value="">No project</option>
              {projects.map((p) => <option key={p.id} value={p.id}>{p.name} · {p.reference}</option>)}
            </select>
          </Field>
        </div>
      </section>

      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="items-h">
        <div><h2 id="items-h" className="text-lg font-semibold">Services</h2><p className="mt-1 text-slate">Rates exclude tax. Add the SAC code if your accountant uses one.</p></div>
        {fieldErr("items") ? <p className="field-error">{fieldErr("items")}</p> : null}
        <ol className="grid gap-3">
          {rows.map((r, i) => {
            const e = (k: string) => fieldErr(`items.${i}.${k}`);
            return (
              <li key={r.key} className="grid gap-3 rounded-2xl bg-panel p-4">
                <Field name={`item-name-${i}`} label={`Line ${i + 1}`} error={e("name")}><input id={`item-name-${i}`} name="item_name" className="input" value={r.name} onChange={(ev) => set(r.key, { name: ev.target.value })} placeholder="Website design and build" maxLength={200} /></Field>
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                  <Field name={`item-qty-${i}`} label="Qty" error={e("quantity")}><input id={`item-qty-${i}`} name="item_qty" className="input" inputMode="decimal" value={r.qty} onChange={(ev) => set(r.key, { qty: ev.target.value })} /></Field>
                  <Field name={`item-unit-${i}`} label="Rate (₹)" error={e("unit")}><input id={`item-unit-${i}`} name="item_unit" className="input" inputMode="decimal" value={r.unit} onChange={(ev) => set(r.key, { unit: ev.target.value })} placeholder="25000" /></Field>
                  <Field name={`item-disc-${i}`} label="Discount %" error={e("discount")}><input id={`item-disc-${i}`} name="item_discount" className="input" inputMode="decimal" value={r.discount} onChange={(ev) => set(r.key, { discount: ev.target.value })} placeholder="0" /></Field>
                  <Field name={`item-sac-${i}`} label="SAC" hint="Optional" error={e("sacCode")}><input id={`item-sac-${i}`} name="item_sac" className="input" inputMode="numeric" value={r.sac} onChange={(ev) => set(r.key, { sac: ev.target.value })} maxLength={8} /></Field>
                </div>
                <label htmlFor={`item-desc-${i}`} className="sr-only">Line {i + 1} description</label>
                <textarea id={`item-desc-${i}`} name="item_desc" className="input min-h-16" value={r.desc} onChange={(ev) => set(r.key, { desc: ev.target.value })} placeholder="Description (optional)" maxLength={1000} />
                <div className="flex flex-wrap items-center justify-end gap-2">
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
          <Field name="discount" label="Overall discount (₹)" error={fieldErr("discount")}><input id="discount" name="discount" className="input" inputMode="decimal" value={discount} onChange={(e) => setDiscount(e.target.value)} placeholder="0" /></Field>
          <Field name="taxMode" label="Tax" error={fieldErr("taxMode")} hint={taxReady ? undefined : "Record your GST registration in Settings to add GST."}>
            <select id="taxMode" name="taxMode" className="input" value={taxMode} onChange={(e) => setTaxMode(e.target.value as InvoiceValues["taxMode"])}>
              {Object.entries(taxModeLabel).map(([k, l]) => <option key={k} value={k} disabled={k !== "NONE" && !taxReady}>{l}</option>)}
            </select>
          </Field>
          {taxMode !== "NONE" ? <Field name="taxRate" label="GST rate (%)" error={fieldErr("taxRate")}><input id="taxRate" name="taxRate" className="input" inputMode="decimal" value={taxRate} onChange={(e) => setTaxRate(e.target.value)} /></Field> : <input type="hidden" name="taxRate" value="" />}
        </div>

        <div className="rounded-2xl bg-ink p-5 text-white" aria-live="polite">
          <p className="text-xs font-bold uppercase tracking-wider text-mist">Estimate</p>
          {estimate ? (
            <dl className="mt-3 grid max-w-md gap-2 text-[.95rem]">
              <div className="flex justify-between gap-4"><dt className="text-mist">Subtotal</dt><dd>{rupees(estimate.subtotalMinor)}</dd></div>
              {estimate.discountMinor ? <div className="flex justify-between gap-4"><dt className="text-mist">Discount</dt><dd>minus {rupees(estimate.discountMinor)}</dd></div> : null}
              {estimate.tax.map((t) => <div key={t.label} className="flex justify-between gap-4"><dt className="text-mist">{t.label}</dt><dd>{rupees(t.amountMinor)}</dd></div>)}
              <div className="flex justify-between gap-4 font-semibold"><dt>Total due</dt><dd className="text-orange">{rupees(estimate.totalMinor)}</dd></div>
            </dl>
          ) : <p className="mt-2 text-sm text-mist">Fix the highlighted values to see totals.</p>}
          <p className="mt-3 text-xs text-mist">The exact totals are calculated on the server when you save and issue.</p>
        </div>
      </section>

      <section className="card grid gap-5 p-6 md:p-8" aria-labelledby="pay-h">
        <h2 id="pay-h" className="text-lg font-semibold">Payment</h2>
        <fieldset className="grid gap-3">
          <legend className="sr-only">Ways to pay</legend>
          <label className="flex items-start gap-3"><input type="checkbox" name="allowManual" defaultChecked={values.allowManual} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Bank transfer, UPI, cheque or cash</span><span className="block text-sm text-slate">The client tells you through the invoice link or on WhatsApp; you confirm it against your bank records.</span></span></label>
          <label className="flex items-start gap-3"><input type="checkbox" name="allowRazorpay" defaultChecked={values.allowRazorpay} disabled={!razorpay} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Pay online with Razorpay</span><span className="block text-sm text-slate">{razorpay ? "Cards, UPI, net banking and wallets. Confirmed automatically." : "Not available until Razorpay keys are configured and it is turned on in Settings."}</span></span></label>
          {!razorpay && values.allowRazorpay ? <input type="hidden" name="allowRazorpay" value="on" /> : null}
          <label className="flex items-start gap-3"><input type="checkbox" name="allowPartial" defaultChecked={values.allowPartial} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Allow part payments</span><span className="block text-sm text-slate">The client may pay some of the balance at a time.</span></span></label>
          <label className="flex items-start gap-3"><input type="checkbox" name="repeatMonthly" defaultChecked={values.repeatMonthly} className="mt-1 h-4 w-4 accent-[#f2521d]" /><span><span className="block font-medium">Repeat every month</span><span className="block text-sm text-slate">A month after issuing, a copy is drafted for you to check and issue.</span></span></label>
          {fieldErr("allowManual") ? <p className="field-error">{fieldErr("allowManual")}</p> : null}
        </fieldset>
        <Field name="paymentTerms" label="Payment terms" error={fieldErr("paymentTerms")}><textarea id="paymentTerms" name="paymentTerms" className="input min-h-20" defaultValue={values.paymentTerms} maxLength={4000} /></Field>
        <Field name="notes" label="Notes for the client" hint="Optional" error={fieldErr("notes")}><textarea id="notes" name="notes" className="input min-h-20" defaultValue={values.notes} maxLength={4000} /></Field>
        <div className="rounded-2xl bg-[#fff8f3] p-4"><Field name="internalNotes" label="Internal notes" hint="Only your team sees these." error={fieldErr("internalNotes")}><textarea id="internalNotes" name="internalNotes" className="input min-h-20" defaultValue={values.internalNotes} maxLength={4000} /></Field></div>
      </section>

      {result ? <p role={result.ok ? "status" : "alert"} className={`alert ${result.ok ? "alert-success" : "alert-error"}`}>{result.ok ? result.message : result.error}</p> : null}
      <div className="sticky bottom-4 z-10 flex justify-end">
        <button type="submit" className="btn btn-orange shadow-lg" disabled={pending} aria-busy={pending}>{pending ? <><Spinner />Saving</> : "Save draft"}</button>
      </div>
    </form>
  );
}
