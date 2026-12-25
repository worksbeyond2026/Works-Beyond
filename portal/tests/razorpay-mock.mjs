// A local stand-in for the parts of the Razorpay API the portal uses, so tests never touch Razorpay.
// The app is pointed here only through RAZORPAY_API_BASE / RAZORPAY_CHECKOUT_URL, which the app
// honours only for localhost URLs with a rzp_test_ key.
import { createServer } from "node:http";
import { createHmac, randomBytes } from "node:crypto";

const id = (p) => `${p}_${randomBytes(7).toString("hex")}`;

export function startRazorpayMock(port = 3299) {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  const orders = new Map();
  const payments = new Map();
  const refunds = new Map();
  const state = { outcome: "captured", refundStatus: "pending", calls: [], siteUp: true, rdap: {} };

  const sign = (orderId, paymentId) => createHmac("sha256", secret).update(`${orderId}|${paymentId}`).digest("hex");
  const pay = (orderId, status, over = {}) => {
    const o = orders.get(orderId);
    const p = { id: id("pay"), entity: "payment", order_id: orderId, amount: o.amount, currency: o.currency, status, method: "upi", captured: status === "captured", error_description: status === "failed" ? "Payment declined by the test bank" : null, created_at: Math.floor(Date.now() / 1000), ...over };
    payments.set(p.id, p);
    if (status === "captured") { o.status = "paid"; o.amount_paid = p.amount; }
    return p;
  };

  const checkoutJs = `(function(){
    function R(o){ this.o = o; this.h = {}; }
    R.prototype.on = function(ev, fn){ this.h[ev] = fn; };
    R.prototype.open = function(){
      var self = this;
      fetch(${JSON.stringify(`http://127.0.0.1:${port}`)} + "/_pay", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ order_id: self.o.order_id, key: self.o.key, amount: self.o.amount }) })
        .then(function(r){ return r.json(); })
        .then(function(r){
          if (r.dismiss) { self.o.modal && self.o.modal.ondismiss && self.o.modal.ondismiss(); return; }
          if (r.error) { self.h["payment.failed"] && self.h["payment.failed"]({ error: r.error }); return; }
          self.o.handler(r);
        });
    };
    window.Razorpay = R;
  })();`;

  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : null;
    const url = new URL(req.url, `http://127.0.0.1:${port}`);
    let m0;
    const send = (status, json, type = "application/json") => {
      res.writeHead(status, { "content-type": type, "access-control-allow-origin": "*", "access-control-allow-headers": "content-type" });
      res.end(typeof json === "string" ? json : JSON.stringify(json));
    };
    if (req.method === "OPTIONS") return send(204, "", "text/plain");
    if (url.pathname === "/checkout.js") return send(200, checkoutJs, "application/javascript");
    // A client website for availability checks, and public domain registration data (RDAP).
    if (url.pathname === "/site") return state.siteUp ? send(200, "<!doctype html><title>Client site</title>", "text/html") : send(503, "down", "text/plain");
    if (url.pathname === "/site/private") { res.writeHead(302, { location: "http://169.254.169.254/latest/meta-data/" }); return res.end(); }
    if ((m0 = url.pathname.match(/^\/rdap\/domain\/([^/]+)$/))) {
      const d = state.rdap[decodeURIComponent(m0[1])];
      return d ? send(200, { objectClassName: "domain", ldhName: m0[1], events: [{ eventAction: "registration", eventDate: d.registered }, { eventAction: "expiration", eventDate: d.expires }], entities: [{ roles: ["registrar"], vcardArray: ["vcard", [["version", {}, "text", "4.0"], ["fn", {}, "text", d.registrar]]] }] }, "application/rdap+json") : send(404, { errorCode: 404 }, "application/rdap+json");
    }
    if (url.pathname === "/_pay" && req.method === "POST") {
      const o = orders.get(body.order_id);
      if (!o || body.key !== keyId || body.amount !== o.amount) return send(400, { error: { description: "bad checkout options" } });
      if (state.outcome === "dismiss") return send(200, { dismiss: true });
      if (state.outcome === "failed") { const p = pay(o.id, "failed"); return send(200, { error: { description: p.error_description, metadata: { payment_id: p.id } } }); }
      const p = pay(o.id, state.outcome === "authorized" ? "authorized" : "captured");
      const signature = state.outcome === "badsig" ? "0".repeat(64) : sign(o.id, p.id);
      return send(200, { razorpay_order_id: o.id, razorpay_payment_id: p.id, razorpay_signature: signature });
    }

    // REST API: Basic auth with the test key, as the real API.
    const auth = Buffer.from(`${keyId}:${secret}`).toString("base64");
    if (req.headers.authorization !== `Basic ${auth}`) return send(401, { error: { code: "BAD_REQUEST_ERROR", description: "Authentication failed" } });
    state.calls.push(`${req.method} ${url.pathname}`);
    let m;
    if (url.pathname === "/v1/orders" && req.method === "POST") {
      if (!Number.isInteger(body.amount) || body.amount < 100) return send(400, { error: { description: "amount too small" } });
      const o = { id: id("order"), entity: "order", amount: body.amount, amount_paid: 0, currency: body.currency, receipt: body.receipt, notes: body.notes, status: "created", created_at: Math.floor(Date.now() / 1000) };
      orders.set(o.id, o);
      return send(200, o);
    }
    if ((m = url.pathname.match(/^\/v1\/orders\/([^/]+)\/payments$/))) return send(200, { entity: "collection", items: [...payments.values()].filter((p) => p.order_id === m[1]) });
    if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)$/)) && req.method === "GET") { const p = payments.get(m[1]); return p ? send(200, p) : send(404, { error: { description: "not found" } }); }
    if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/capture$/)) && req.method === "POST") {
      const p = payments.get(m[1]);
      if (!p || p.status !== "authorized" || body.amount !== p.amount) return send(400, { error: { description: "cannot capture" } });
      p.status = "captured"; p.captured = true;
      const o = orders.get(p.order_id); o.status = "paid"; o.amount_paid = p.amount;
      return send(200, p);
    }
    if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refund$/)) && req.method === "POST") {
      const p = payments.get(m[1]);
      const done = [...refunds.values()].filter((r) => r.payment_id === m[1] && r.status !== "failed").reduce((s, r) => s + r.amount, 0);
      if (!p || p.status !== "captured" && p.status !== "refunded" || body.amount + done > p.amount) return send(400, { error: { description: "refund amount exceeds payment" } });
      const r = { id: id("rfnd"), entity: "refund", payment_id: p.id, amount: body.amount, currency: p.currency, status: state.refundStatus };
      refunds.set(r.id, r);
      return send(200, r);
    }
    if ((m = url.pathname.match(/^\/v1\/payments\/([^/]+)\/refunds\/([^/]+)$/))) { const r = refunds.get(m[2]); return r && r.payment_id === m[1] ? send(200, r) : send(404, { error: { description: "not found" } }); }
    return send(404, { error: { description: `no mock for ${req.method} ${url.pathname}` } });
  });

  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve({
    state, orders, payments, refunds, pay,
    stop: () => new Promise((r) => server.close(() => r())),
  })));
}

/** Posts a webhook the way Razorpay does: the signature is the HMAC of the exact raw body. */
export async function sendWebhook(base, event, entities, { eventId = id("evt"), secret = process.env.RAZORPAY_WEBHOOK_SECRET, signature, raw } = {}) {
  const body = raw ?? JSON.stringify({ entity: "event", event, payload: Object.fromEntries(Object.entries(entities).map(([k, v]) => [k, { entity: v }])), created_at: Math.floor(Date.now() / 1000) });
  const sig = signature ?? createHmac("sha256", secret).update(body).digest("hex");
  const res = await fetch(`${base}/api/webhooks/razorpay`, { method: "POST", headers: { "content-type": "application/json", "x-razorpay-signature": sig, "x-razorpay-event-id": eventId }, body });
  return { status: res.status, text: await res.text(), eventId };
}
