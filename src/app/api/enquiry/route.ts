import { NextResponse, type NextRequest } from "next/server";
import { enquirySchema, type Enquiry } from "@/lib/enquiry";
import { customerEmail, enquiryRef, hostedAssets, inlineAssets, receivedAt, serviceNames, teamEmail } from "@/lib/email/templates";
import { mailProvider, sendMail, supportsInlineImages, teamRecipients } from "@/lib/email/send";
import { siteConfig } from "@/config/site";

/**
 * Project enquiry endpoint.
 * Delivery (first configured wins):
 *   1. Email — SMTP_* (Brevo relay), BREVO_API_KEY or RESEND_API_KEY + SUPPORT_NOTIFICATION_EMAIL (+ MAIL_FROM).
 *      Sends a full-detail alert to the team AND a branded confirmation to the customer.
 *   2. ENQUIRY_WEBHOOK_URL → JSON POST (Make, Zapier, Slack workflow, CRM…)
 * With neither configured, development logs the enquiry; production
 * returns 503 so no enquiry is ever silently lost.
 */

const WINDOW_MS = 10 * 60 * 1000;
const MAX_PER_WINDOW = 5;
const hits = new Map<string, number[]>();

function rateLimited(ip: string) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < WINDOW_MS);
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return list.length > MAX_PER_WINDOW;
}

async function deliver(e: Enquiry, origin: string): Promise<"sent" | "logged" | "unconfigured"> {
  const now = new Date();
  const meta = { ref: enquiryRef(now), at: receivedAt(now) };
  const team = teamRecipients();
  // Inline (cid:) logos with SMTP; otherwise images from this deployment (or the live domain when run locally).
  const local = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin);
  const assets = supportsInlineImages() ? inlineAssets : hostedAssets(local ? undefined : origin);

  if (mailProvider() && team.length) {
    // 1) The team alert must succeed — otherwise the visitor is told to retry.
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
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: "enquiry", ref: meta.ref, receivedAt: now.toISOString(), ...e, services: serviceNames(e), consent: undefined, website: undefined, startedAt: undefined }),
    });
    if (!res.ok) throw new Error(`Webhook responded ${res.status}`);
    return "sent";
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(`[enquiry ${meta.ref}] (dev — no delivery configured)\n` + teamEmail(e, meta).text);
    return "logged";
  }
  return "unconfigured";
}

export async function POST(req: NextRequest) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  if (rateLimited(ip)) {
    return NextResponse.json({ ok: false, error: "Too many enquiries from this connection. Please try again in a few minutes." }, { status: 429 });
  }

  const origin = req.headers.get("origin");
  const host = req.headers.get("host");
  if (origin && host && new URL(origin).host !== host) {
    return NextResponse.json({ ok: false, error: "Enquiries must be sent from this website." }, { status: 403 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ ok: false, error: "The enquiry could not be read. Please try again." }, { status: 400 });
  }

  const parsed = enquirySchema.safeParse(body);
  if (!parsed.success) {
    const fieldErrors = Object.fromEntries(parsed.error.issues.map((i) => [String(i.path[0]), i.message]));
    return NextResponse.json({ ok: false, error: "Some details need another look.", fieldErrors }, { status: 422 });
  }

  const e = parsed.data;
  // Bots: honeypot filled, or submitted faster than a human could type.
  if (e.website || Date.now() - e.startedAt < 3000) {
    return NextResponse.json({ ok: true }); // pretend success, deliver nothing
  }

  try {
    const result = await deliver(e, req.nextUrl.origin);
    if (result === "unconfigured") {
      return NextResponse.json({ ok: false, error: "Online enquiries aren't connected yet. Please reach us directly using the details on this page." }, { status: 503 });
    }
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[enquiry] delivery failed", err);
    return NextResponse.json({ ok: false, error: "We couldn't send your enquiry just now. Please try again in a moment." }, { status: 502 });
  }
}
