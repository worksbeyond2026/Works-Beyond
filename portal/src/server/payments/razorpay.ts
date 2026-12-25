import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Razorpay through its official REST API (https://razorpay.com/docs/api/). Credentials stay on the server.
 *
 * Safety rules:
 * - Keys are read from the environment only. Test keys (rzp_test_) work as soon as they are set;
 *   live keys (rzp_live_) are refused unless RAZORPAY_LIVE_APPROVED=yes is also set, which the owner
 *   does only after approving live payments. The owner must also turn Razorpay on in Settings.
 * - RAZORPAY_API_BASE and RAZORPAY_CHECKOUT_URL may point elsewhere only on localhost (the test mock).
 */

const LOCAL = /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//;

export type RazorpayConfig = { keyId: string; keySecret: string; webhookSecret: string | null; mode: "test" | "live"; apiBase: string; checkoutUrl: string };

export type RazorpayStatus =
  | { ok: true; config: RazorpayConfig }
  | { ok: false; reason: "missing" | "live-not-approved" | "invalid" };

export function razorpayStatus(): RazorpayStatus {
  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) return { ok: false, reason: "missing" };
  const m = keyId.match(/^rzp_(test|live)_[A-Za-z0-9]{6,32}$/);
  if (!m) return { ok: false, reason: "invalid" };
  const mode = m[1] as "test" | "live";
  if (mode === "live" && process.env.RAZORPAY_LIVE_APPROVED !== "yes") return { ok: false, reason: "live-not-approved" };
  const apiBase = (process.env.RAZORPAY_API_BASE && LOCAL.test(process.env.RAZORPAY_API_BASE) && mode === "test" ? process.env.RAZORPAY_API_BASE : "https://api.razorpay.com/v1").replace(/\/$/, "");
  const checkoutUrl = process.env.RAZORPAY_CHECKOUT_URL && LOCAL.test(process.env.RAZORPAY_CHECKOUT_URL) && mode === "test" ? process.env.RAZORPAY_CHECKOUT_URL : "https://checkout.razorpay.com/v1/checkout.js";
  return { ok: true, config: { keyId, keySecret, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || null, mode, apiBase, checkoutUrl } };
}

export class RazorpayError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function call<T>(cfg: RazorpayConfig, method: "GET" | "POST", path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${cfg.apiBase}${path}`, {
    method,
    headers: { authorization: `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15_000),
    cache: "no-store",
  });
  const text = await res.text();
  let json: unknown = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (!res.ok) {
    const desc = (json as { error?: { description?: string } } | null)?.error?.description;
    throw new RazorpayError(`Razorpay ${res.status}: ${(desc ?? "request failed").slice(0, 200)}`, res.status);
  }
  return json as T;
}

export type RzpOrder = { id: string; amount: number; amount_paid: number; currency: string; receipt: string | null; status: "created" | "attempted" | "paid" };
export type RzpPayment = { id: string; order_id: string | null; amount: number; currency: string; status: "created" | "authorized" | "captured" | "refunded" | "failed"; method?: string; captured?: boolean; error_description?: string | null; created_at?: number };
export type RzpRefund = { id: string; payment_id: string; amount: number; status: "pending" | "processed" | "failed" };

export const createOrder = (cfg: RazorpayConfig, o: { amount: number; currency: string; receipt: string; notes: Record<string, string> }) => call<RzpOrder>(cfg, "POST", "/orders", o);
export const fetchPayment = (cfg: RazorpayConfig, id: string) => call<RzpPayment>(cfg, "GET", `/payments/${encodeURIComponent(id)}`);
export const orderPayments = (cfg: RazorpayConfig, orderId: string) => call<{ items: RzpPayment[] }>(cfg, "GET", `/orders/${encodeURIComponent(orderId)}/payments`);
export const capturePayment = (cfg: RazorpayConfig, id: string, amount: number, currency: string) => call<RzpPayment>(cfg, "POST", `/payments/${encodeURIComponent(id)}/capture`, { amount, currency });
export const refundPayment = (cfg: RazorpayConfig, id: string, amount: number, notes: Record<string, string>) => call<RzpRefund>(cfg, "POST", `/payments/${encodeURIComponent(id)}/refund`, { amount, notes });
export const fetchRefund = (cfg: RazorpayConfig, paymentId: string, refundId: string) => call<RzpRefund>(cfg, "GET", `/payments/${encodeURIComponent(paymentId)}/refunds/${encodeURIComponent(refundId)}`);

function hmacEquals(secret: string, message: string | Buffer, signature: string) {
  const expected = createHmac("sha256", secret).update(message).digest("hex");
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(signature.trim().toLowerCase(), "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

/** Checkout success: HMAC-SHA256(order_id + "|" + payment_id) with the key secret. */
export const verifyCheckoutSignature = (cfg: RazorpayConfig, orderId: string, paymentId: string, signature: string) =>
  /^[0-9a-f]{64}$/i.test(signature) && hmacEquals(cfg.keySecret, `${orderId}|${paymentId}`, signature);

/** Webhooks: HMAC-SHA256 of the exact raw body with the webhook secret. */
export const verifyWebhookSignature = (secret: string, rawBody: Buffer, signature: string) => /^[0-9a-f]{64}$/i.test(signature) && hmacEquals(secret, rawBody, signature);
