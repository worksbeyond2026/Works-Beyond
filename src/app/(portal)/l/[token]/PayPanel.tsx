"use client";
import { useActionState, useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Field, FormAlert, Spinner, SubmitButton } from "@/portal/components/forms";
import type { FormState } from "@/portal/server/forms/echo";
import { manualMethods, needsReference } from "@/portal/server/billing/types";
import type { ActionResult } from "@/portal/server/errors";
import type { SettleResult } from "@/portal/server/payments/service";

type RazorpayResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type RazorpayInstance = { open: () => void; on: (ev: "payment.failed", fn: (r: { error?: { description?: string } }) => void) => void };
declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => RazorpayInstance } }

let loading: Promise<void> | null = null;
/** Loads Razorpay Checkout once, only when the client chooses to pay online. */
function loadCheckout(src: string) {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { loading = null; reject(new Error("Checkout could not load")); };
    document.head.appendChild(s);
  });
  return loading;
}

const rupees = (minor: number) => `₹${new Intl.NumberFormat("en-IN").format(Math.floor(minor / 100))}${minor % 100 ? `.${String(minor % 100).padStart(2, "0")}` : ""}`;

type Checkout = { keyId: string; orderId: string; amount: number; currency: string; description: string; prefill: { name: string; email: string }; checkoutUrl: string; mode: string };
/** The payment actions of one invoice link, bound to the link's token. */
type PayActions = {
  start: (id: string, amount: string | null) => Promise<ActionResult<Checkout>>;
  confirm: (id: string, r: { orderId: string; paymentId: string; signature: string }) => Promise<ActionResult<SettleResult>>;
  note: (r: { orderId: string; kind: "failed" | "cancelled"; message?: string }) => Promise<unknown>;
};

export function PayOnline({ id, balanceMinor, allowPartial, balanceInput, act }: { id: string; balanceMinor: number; allowPartial: boolean; balanceInput: string; act: PayActions }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [amount, setAmount] = useState(balanceInput);
  const [msg, setMsg] = useState<{ tone: "ok" | "error" | "wait"; text: string } | null>(null);
  const [polls, setPolls] = useState(0);

  // While a payment is being confirmed (bank approved, capture or webhook pending), refresh for a minute.
  useEffect(() => {
    if (msg?.tone !== "wait" || polls > 12) return;
    const t = setTimeout(() => { router.refresh(); setPolls((n) => n + 1); }, 5000);
    return () => clearTimeout(t);
  }, [msg, polls, router]);

  const pay = () => start(async () => {
    setMsg(null);
    const r = await act.start(id, allowPartial ? amount : null);
    if (!r.ok || !r.data) { setMsg({ tone: "error", text: r.ok ? "Could not start the payment." : r.error }); return; }
    const o = r.data;
    try { await loadCheckout(o.checkoutUrl); } catch { setMsg({ tone: "error", text: "The payment window could not load. Check your connection and try again." }); return; }
    if (!window.Razorpay) { setMsg({ tone: "error", text: "The payment window could not load." }); return; }
    const rzp = new window.Razorpay({
      key: o.keyId, order_id: o.orderId, amount: o.amount, currency: o.currency, name: "Works Beyond", description: o.description,
      prefill: o.prefill, theme: { color: "#F2521D" },
      handler: (resp: RazorpayResponse) => {
        setMsg({ tone: "wait", text: "Confirming your payment with Razorpay." });
        void act.confirm(id, { orderId: resp.razorpay_order_id, paymentId: resp.razorpay_payment_id, signature: resp.razorpay_signature }).then((c) => {
          if (!c.ok || !c.data) { setMsg({ tone: "error", text: c.ok ? "We could not confirm the payment yet." : c.error }); return; }
          const s = c.data;
          if (s.state === "paid") {
            // Paid in full: the payment box goes away on refresh, taking its message with it, so the
            // page itself shows the thank you instead.
            if (o.amount >= balanceMinor - 99) { router.replace(`${window.location.pathname}?done=paid`, { scroll: false }); return; }
            setMsg({ tone: "ok", text: "Payment received. Thank you. Your receipt is on its way by email." }); router.refresh(); return;
          }
          else if (s.state === "pending") { setPolls(0); setMsg({ tone: "wait", text: s.message ?? "We are confirming your payment. This page updates by itself." }); }
          else setMsg({ tone: "error", text: s.message ?? "The payment did not go through. No money was taken." });
          router.refresh();
        });
      },
      modal: { ondismiss: () => { void act.note({ orderId: o.orderId, kind: "cancelled" }); setMsg((m) => m ?? { tone: "error", text: "Payment cancelled. Nothing was charged. You can try again at any time." }); } },
    });
    rzp.on("payment.failed", (f) => {
      void act.note({ orderId: o.orderId, kind: "failed", message: f.error?.description?.slice(0, 300) });
      setMsg({ tone: "error", text: `The payment failed${f.error?.description ? `: ${f.error.description}` : ""}. No money was taken. Try again or use another method.` });
    });
    rzp.open();
  });

  return (
    <div className="grid gap-3">
      {allowPartial ? (
        <Field name="pay-amount" label="Amount to pay now (₹)" hint={`Up to ${rupees(balanceMinor)}`}>
          <input id="pay-amount" className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} />
        </Field>
      ) : null}
      <button type="button" className="btn btn-orange" disabled={pending} aria-busy={pending} onClick={pay}>{pending ? <><Spinner />Opening</> : `Pay ${allowPartial ? "" : `${rupees(balanceMinor)} `}online`}</button>
      <p className="hint">Cards, UPI, net banking and wallets through Razorpay. We never see or store your card details.</p>
      {msg ? <p role={msg.tone === "error" ? "alert" : "status"} className={`alert ${msg.tone === "ok" ? "alert-success" : msg.tone === "error" ? "alert-error" : "alert-info"}`}>{msg.text}</p> : null}
    </div>
  );
}

export function ManualPayForm({ action, balance, today }: { action: (s: FormState, f: FormData) => Promise<FormState>; balance: string; today: string }) {
  const [state, formAction] = useActionState(action, null);
  const echoed = state && !state.ok ? state.values : undefined;
  const [method, setMethod] = useState(typeof echoed?.method === "string" ? echoed.method : "UPI");
  const err = (k: string) => (state && !state.ok ? state.fields?.[k] : undefined);
  const v = (k: string, d = "") => (typeof echoed?.[k] === "string" ? (echoed[k] as string) : d);
  if (state?.ok) return <p role="status" className="alert alert-success">{state.message}</p>;
  return (
    <form action={formAction} className="grid gap-3" noValidate>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field name="mp-method" label="How you paid" error={err("method")}>
          <select id="mp-method" name="method" className="input" value={method} onChange={(e) => setMethod(e.target.value)}>{manualMethods.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        </Field>
        <Field name="mp-amount" label="Amount paid (₹)" error={err("amount")}><input id="mp-amount" name="amount" className="input" inputMode="decimal" defaultValue={v("amount", balance)} /></Field>
        <Field name="mp-ref" label={method === "CHEQUE" ? "Cheque number" : "UTR or transaction reference"} hint={needsReference(method) ? undefined : "Optional"} error={err("reference")}><input id="mp-ref" name="reference" className="input" maxLength={60} defaultValue={v("reference")} /></Field>
        <Field name="mp-date" label="Date you paid" error={err("paidOn")}><input id="mp-date" name="paidOn" type="date" className="input" max={today} defaultValue={v("paidOn", today)} /></Field>
      </div>
      <Field name="mp-proof" label="Screenshot or bank advice" hint={needsReference(method) ? "PNG, JPEG or PDF, under 1.5 MB" : "Optional. PNG, JPEG or PDF, under 1.5 MB"} error={err("proof")}>
        <input id="mp-proof" name="proof" type="file" accept="image/png,image/jpeg,application/pdf" className="input file:mr-3 file:rounded-full file:border-0 file:bg-ink file:px-4 file:py-1.5 file:text-sm file:font-semibold file:text-white" />
      </Field>
      <Field name="mp-note" label="Anything we should know" hint="Optional" error={err("note")}><input id="mp-note" name="note" className="input" maxLength={1000} defaultValue={v("note")} /></Field>
      <p className="hint">This tells us about a payment. The invoice is marked paid only after we find it in our bank records.</p>
      <FormAlert state={state} />
      <div><SubmitButton className="btn btn-dark" pendingText="Sending">Tell us about this payment</SubmitButton></div>
    </form>
  );
}
