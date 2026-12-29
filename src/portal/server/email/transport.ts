import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import nodemailer, { type Transporter } from "nodemailer";
import { env, mailTransport } from "../env";

/** `calendar` is an iCalendar invitation: Gmail, Outlook and Apple Mail show it as an event with RSVP. */
export type OutgoingMail = {
  to: string; subject: string; html: string; text: string;
  calendar?: { method: "REQUEST" | "CANCEL"; content: string };
  /** Files sent with the email, such as a PDF copy. */
  attachments?: { name: string; content: Uint8Array; contentType: string }[];
};
export type SendResult = { providerMessageId: string | null };

function parseFrom(from: string) {
  const m = from.match(/^\s*"?([^"<]*?)"?\s*<([^>]+)>\s*$/);
  return m ? { name: m[1]!.trim() || "Works Beyond", email: m[2]!.trim() } : { name: "Works Beyond", email: from.trim() };
}

let smtp: Transporter | null = null;

/** Sends one email through the configured provider. Throws on failure so callers can retry. */
export async function deliver(mail: OutgoingMail): Promise<SendResult> {
  const transport = mailTransport();

  if (transport === "file") {
    // Development and tests only (refused in production by mailTransport()).
    const dir = path.join(process.cwd(), ".storage", "mail");
    await mkdir(dir, { recursive: true });
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const { attachments, ...rest } = mail;
    const files = attachments?.map((a) => ({ name: a.name, contentType: a.contentType, size: a.content.byteLength, pdf: a.contentType === "application/pdf" && Buffer.from(a.content.slice(0, 5)).toString() === "%PDF-" }));
    await writeFile(path.join(dir, `${id}.json`), JSON.stringify({ ...rest, ...(files ? { attachments: files } : {}), from: env.MAIL_FROM, at: new Date().toISOString() }, null, 2));
    return { providerMessageId: `file:${id}` };
  }

  if (transport === "brevo") {
    const from = parseFrom(env.MAIL_FROM);
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": env.BREVO_API_KEY ?? "", "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        sender: from, to: [{ email: mail.to }], subject: mail.subject, htmlContent: mail.html, textContent: mail.text,
        ...(mail.calendar || mail.attachments?.length ? { attachment: [
          ...(mail.calendar ? [{ name: "invite.ics", content: Buffer.from(mail.calendar.content, "utf8").toString("base64") }] : []),
          ...(mail.attachments ?? []).map((a) => ({ name: a.name, content: Buffer.from(a.content).toString("base64") })),
        ] } : {}),
      }),
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`brevo ${res.status}`);
    const body = (await res.json().catch(() => ({}))) as { messageId?: string };
    return { providerMessageId: body.messageId ?? null };
  }

  smtp ??= nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_PORT === 465,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
  });
  const info = await smtp.sendMail({
    from: env.MAIL_FROM, to: mail.to, subject: mail.subject, html: mail.html, text: mail.text,
    ...(mail.calendar ? { icalEvent: { filename: "invite.ics", method: mail.calendar.method, content: mail.calendar.content } } : {}),
    ...(mail.attachments?.length ? { attachments: mail.attachments.map((a) => ({ filename: a.name, content: Buffer.from(a.content), contentType: a.contentType })) } : {}),
  });
  return { providerMessageId: info.messageId ?? null };
}
