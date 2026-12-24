/**
 * Provider-agnostic transactional mail sender (server only). First configured wins:
 *   1. SMTP (SMTP_HOST/PORT/USER/PASS — e.g. Brevo SMTP relay). Logos are embedded inline (cid:),
 *      so they display even before the site is deployed.
 *   2. Brevo HTTP API (BREVO_API_KEY). Logos load from the hosted site.
 *   3. Resend HTTP API (RESEND_API_KEY). Logos load from the hosted site.
 */
import nodemailer, { type Transporter } from "nodemailer";
import { CID } from "./templates";
import { LOGO_WHITE_PNG, MARK_INK_PNG } from "./inline-images";

export type Mail = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  replyTo?: { email: string; name?: string };
  tag?: string;
};

/** "Works Beyond <hello@x.com>" → { name, email }; a bare address works too. */
export function parseAddress(raw: string) {
  const m = raw.trim().match(/^(.*?)\s*<([^>]+)>$/);
  return m ? { name: m[1].replace(/^"|"$/g, "").trim() || undefined, email: m[2].trim() } : { email: raw.trim() };
}

export const addressList = (raw: string) => raw.split(",").map((s) => s.trim()).filter(Boolean);

export function mailProvider() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS, BREVO_API_KEY, RESEND_API_KEY } = process.env;
  if (SMTP_HOST && SMTP_USER && SMTP_PASS) return "smtp" as const;
  if (BREVO_API_KEY) return "brevo" as const;
  if (RESEND_API_KEY) return "resend" as const;
  return null;
}

/** SMTP can embed images; the HTTP APIs reference hosted ones. */
export const supportsInlineImages = () => mailProvider() === "smtp";

/** Where team notifications go. */
export function teamRecipients() {
  return addressList(process.env.SUPPORT_NOTIFICATION_EMAIL || process.env.ENQUIRY_TO_EMAIL || "");
}

function sender() {
  return parseAddress(process.env.MAIL_FROM || process.env.ENQUIRY_FROM_EMAIL || "Works Beyond <hello@worksbeyond.com>");
}

let transport: Transporter | null = null;
function smtp() {
  if (!transport) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465, // 587 upgrades with STARTTLS
      requireTLS: port !== 465,
      auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS },
      // fail fast instead of nodemailer's multi-minute defaults, so a stuck relay can't hang the request
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    });
  }
  return transport;
}

/**
 * SMTP servers sometimes answer 4xx ("454 Temporary authentication failure", greylisting,
 * rate limits) or drop the connection. Those are worth a retry; 5xx and bad credentials are not.
 */
function isTransient(err: unknown) {
  const e = err as { responseCode?: number; code?: string; permanent?: boolean };
  if (e?.permanent === true) return false;
  if (typeof e?.responseCode === "number") return e.responseCode >= 400 && e.responseCode < 500;
  return ["ECONNECTION", "ETIMEDOUT", "ESOCKET", "ECONNRESET"].includes(e?.code ?? "");
}

async function withSmtpRetry<T>(send: () => Promise<T>, attempts = 3): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await send();
    } catch (err) {
      if (i >= attempts || !isTransient(err)) throw err;
      await new Promise((r) => setTimeout(r, 1200 * i));
    }
  }
}

/** Per-call limit for the HTTP mail APIs. */
const API_TIMEOUT_MS = 15_000;

export async function sendMail(mail: Mail) {
  const provider = mailProvider();
  const from = sender();

  if (provider === "smtp") {
    await withSmtpRetry(() => smtp().sendMail({
      from: { name: from.name || "Works Beyond", address: from.email },
      to: mail.to,
      ...(mail.replyTo ? { replyTo: { name: mail.replyTo.name || "", address: mail.replyTo.email } } : {}),
      subject: mail.subject,
      html: mail.html,
      text: mail.text,
      headers: mail.tag ? { "X-Mailin-Tag": mail.tag } : undefined,
      attachments: [
        { filename: "works-beyond-logo.png", content: Buffer.from(LOGO_WHITE_PNG, "base64"), cid: CID.logo, contentType: "image/png", contentDisposition: "inline" },
        ...(mail.html.includes(`cid:${CID.mark}`)
          ? [{ filename: "works-beyond-mark.png", content: Buffer.from(MARK_INK_PNG, "base64"), cid: CID.mark, contentType: "image/png", contentDisposition: "inline" as const }]
          : []),
      ],
    }));
    return;
  }

  if (provider === "brevo") {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { name: from.name || "Works Beyond", email: from.email },
        to: mail.to.map((email) => ({ email })),
        ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
        subject: mail.subject,
        htmlContent: mail.html,
        textContent: mail.text,
        ...(mail.tag ? { tags: [mail.tag] } : {}),
      }),
    });
    if (!res.ok) throw new Error(`Brevo responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return;
  }

  if (provider === "resend") {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: from.name ? `${from.name} <${from.email}>` : from.email,
        to: mail.to,
        ...(mail.replyTo ? { reply_to: mail.replyTo.email } : {}),
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      }),
    });
    if (!res.ok) throw new Error(`Resend responded ${res.status}: ${(await res.text()).slice(0, 300)}`);
    return;
  }

  throw new Error("No mail provider configured");
}
