import { NextResponse, type NextRequest } from "next/server";
import { enquirySchema, type Enquiry } from "@/lib/enquiry";
import { customerEmail, enquiryRef, hostedAssets, inlineAssets, receivedAt, serviceNames, teamEmail } from "@/lib/email/templates";
import { mailProvider, sendMail, supportsInlineImages, teamRecipients } from "@/lib/email/send";
import { siteConfig } from "@/config/site";

/**
 * Project enquiry endpoint.
 * Delivery (first configured wins):
 *   1. Email, SMTP_* (Brevo relay), BREVO_API_KEY or RESEND_API_KEY + SUPPORT_NOTIFICATION_EMAIL (+ MAIL_FROM).
 *      Sends a full-detail alert to the team AND a branded confirmation to the customer.
 *   2. ENQUIRY_WEBHOOK_URL → JSON POST (Make, Zapier, Slack workflow, CRM…)
 * With neither configured the enquiry is only checked here: the form then opens WhatsApp with the
 * enquiry written out, and the visitor sends it to us from their own WhatsApp. The answer says
 * `delivered: false` so nothing claims it reached us by email.
 */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const MAX_TRACKED = 5000;
/** A real enquiry is a few KB; anything far larger is refused before it is parsed. */
const MAX_BODY_BYTES = 32 * 1024;
/** Outbound calls (webhook) must not hold the request open indefinitely. */
const WEBHOOK_TIMEOUT_MS = 10_000;

/**
 * Best-effort, per-instance limiter (serverless instances don't share memory, so this slows abuse
 * rather than guaranteeing a global cap, put a WAF / platform rate limit in front for that).
 * When full, the oldest entries are evicted instead of resetting everyone's counters.
 */
const hits = new Map<string, number[]>();

function rateLimited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.delete(ip); // re-insert so Map order tracks recency
  hits.set(ip, list);
  while (hits.size > MAX_TRACKED) hits.delete(hits.keys().next().value!);
  return list.length > MAX_PER_WINDOW;
}

/** Client address. On Vercel the first X-Forwarded-For entry is set by the platform edge. */
function clientIp(req: NextRequest) {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
}

/** Same-site check: a browser always sends Origin on a cross-site POST. "null" or garbage is refused. */
function crossSite(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return false; // non-browser clients; still validated and rate-limited below
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  try {
    return !host || new URL(origin).host !== host;
  } catch {
    return true;
  }
}

const fail = (status: number, error: string, extra?: Record<string, unknown>) => NextResponse.json({ ok: false, error, ...extra }, { status });

async function deliver(e: Enquiry, origin: string): Promise<"sent" | "logged" | "unconfigured"> {
  const now = new Date();
  const meta = { ref: enquiryRef(now), at: receivedAt(now) };
  const team = teamRecipients();
  // Inline (cid:) logos with SMTP; otherwise images from this deployment (or the live domain when run locally).
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  const assets = supportsInlineImages() ? inlineAssets : hostedAssets(local ? undefined : origin);

  if (mailProvider() && team.length) {
    // 1) The team alert must succeed, otherwise the visitor is told to retry.
    const t = teamEmail(e, meta, assets);
    await sendMail({ to: team, subject: t.subject, html: t.html, text: t.text, replyTo: { email: e.email, name: e.name }, tag: "enquiry-team" });

    // 2) The customer confirmation is best-effort: a failure here must not lose the enquiry.
    try {
      const c = customerEmail(e, meta, assets);
      const replyTo = siteConfig.contact.email || team[0];
      await sendMail({ to: [e.email], subject: c.subject, html: c.html, text: c.text, replyTo: { email: replyTo, name: siteConfig.name }, tag: "enquiry-confirmation" });
    } catch (err) {
      console.error(`[enquiry ${meta.ref}] confirmation email failed`, err);
    }
    return "sent";
  }

  const { ENQUIRY_WEBHOOK_URL } = process.env;
  if (ENQUIRY_WEBHOOK_URL) {
    const res = await fetch(ENQUIRY_WEBHOOK_URL, {
      method: "POST",
      signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "enquiry", ref: meta.ref, receivedAt: now.toISOString(), ...e, services: serviceNames(e), consent: undefined, website: undefined, startedAt: undefined }),
    });
    if (!res.ok) throw new Error(`Webhook responded ${res.status}`);
    return "sent";
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(`[enquiry ${meta.ref}] (dev: no delivery configured)\n` + teamEmail(e, meta).text);
    return "logged";
  }
  return "unconfigured";
}

export async function POST(req: NextRequest) {
  if (rateLimited(clientIp(req))) {
    return fail(429, "Too many enquiries from this connection. Please try again in a few minutes.");
  }
  if (crossSite(req)) {
    return fail(403, "Enquiries must be sent from this website.");
  }
  if (!(req.headers.get("content-type") || "").toLowerCase().startsWith("application/json")) {
    return fail(415, "The enquiry could not be read. Please try again.");
  }
  if (Number(req.headers.get("content-length") || 0) > MAX_BODY_BYTES) {
    return fail(413, "That enquiry is too large to send. Please shorten the message.");
  }

  let body: unknown;
  try {
    const raw = await req.text(); // also guards chunked bodies that carry no Content-Length
    if (raw.length > MAX_BODY_BYTES) return fail(413, "That enquiry is too large to send. Please shorten the message.");
    body = JSON.parse(raw);
  } catch {
    return fail(400, "The enquiry could not be read. Please try again.");
  }

  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return fail(422, "Some details need another look.", { fieldErrors });
  }

  const e = parsed.data;
  // Bots: honeypot filled, or submitted faster than a human could type.
  if (e.website || Date.now() - e.startedAt < 3000) {
    return NextResponse.json({ ok: true }); // pretend success, deliver nothing
  }

  try {
    const result = await deliver(e, req.nextUrl.origin);
    if (result === "unconfigured") return NextResponse.json({ ok: true, delivered: false });
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[enquiry] delivery failed", err instanceof Error ? err.message : err);
    return fail(502, "We couldn't send your enquiry just now. Please try again in a moment.");
  }
}

/** Any other method on this endpoint. */
export function GET() {
  return fail(405, "Method not allowed.");
}
