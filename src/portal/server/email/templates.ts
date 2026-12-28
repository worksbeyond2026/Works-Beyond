import "server-only";

/**
 * Branded transactional emails for the portal, in the website's v3 "Soft Studio" look:
 * light canvas, white rounded card with a soft orange glow, black pill buttons.
 * Table layout and inline styles for email clients; every dynamic value is escaped.
 * Copy rule for the brand: no dash characters in visible text.
 */

const INK = "#0D0D0F";
const ORANGE = "#F2521D";
const CANVAS = "#ECECEE";
const SLATE = "#5E5E66";
const LINE = "#E6E6EA";
const FONT = "'Urbanist','Helvetica Neue',Helvetica,Arial,sans-serif";
const LOGO = "https://www.worksbeyond.com/brand/email/logo-white.png";

export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const first = (name: string) => name.trim().split(/\s+/)[0] || name;

type Rendered = { subject: string; html: string; text: string; calendar?: { method: "REQUEST" | "CANCEL"; content: string } };

function layout(opts: { preheader: string; heading: string; body: string; cta?: { label: string; url: string }; footnote?: string }) {
  const button = opts.cta
    ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:28px 0 8px;"><tr><td style="border-radius:999px;background:${INK};">
        <a href="${esc(opts.cta.url)}" style="display:inline-block;padding:15px 28px;font-family:${FONT};font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:999px;">${esc(opts.cta.label)} &rarr;</a>
      </td></tr></table>`
    : "";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(opts.heading)}</title></head>
<body style="margin:0;padding:0;background:${CANVAS};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(opts.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:${CANVAS};"><tr><td align="center" style="padding:28px 14px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;">
    <tr><td style="padding:0 0 14px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="background:${INK};border-radius:999px;"><tr><td style="padding:12px 22px;"><img src="${LOGO}" width="150" alt="Works Beyond" style="display:block;border:0;height:auto;"></td></tr></table>
    </td></tr>
    <tr><td style="background:#ffffff;background-image:radial-gradient(70% 60% at 100% 0%,rgba(242,82,29,.18) 0%,rgba(242,82,29,.05) 45%,rgba(255,255,255,0) 70%);border-radius:28px;padding:40px 36px;font-family:${FONT};color:${INK};">
      <p style="margin:0 0 14px;font-size:12px;font-weight:700;letter-spacing:.16em;text-transform:uppercase;color:${ORANGE};">Client portal</p>
      <h1 style="margin:0 0 18px;font-size:28px;line-height:1.15;font-weight:600;letter-spacing:-.02em;">${esc(opts.heading)}</h1>
      <div style="font-size:16px;line-height:1.65;color:#2B2B30;">${opts.body}</div>
      ${button}
      ${opts.footnote ? `<div style="height:1px;background:${LINE};margin:28px 0 18px;"></div><p style="margin:0;font-size:13px;line-height:1.6;color:${SLATE};">${opts.footnote}</p>` : ""}
    </td></tr>
    <tr><td style="padding:18px 8px;font-family:${FONT};font-size:12px;line-height:1.6;color:${SLATE};text-align:center;">
      Works Beyond &middot; From Idea to Impact &middot; Hyderabad, India<br>This is a transactional email about your account. Please do not share it.
    </td></tr>
  </table>
</td></tr></table></body></html>`;
}

/* ── Sent directly (never stored): one-time codes and reset links ─────────────── */

export function otpEmail({ name, otp }: { name: string; otp: string }): Rendered {
  const html = layout({
    preheader: `Your Works Beyond sign in code is ${otp}`,
    heading: "Your sign in code",
    body: `<p style="margin:0 0 18px;">Hi ${esc(first(name))}, use this code to sign in to your Works Beyond client portal.</p>
      <p style="margin:0;font-size:38px;font-weight:700;letter-spacing:.28em;color:${INK};font-family:${FONT};">${esc(otp)}</p>`,
    footnote: "The code works once and expires in 10 minutes. If you did not try to sign in, you can ignore this email.",
  });
  return { subject: `${otp} is your Works Beyond sign in code`, html, text: `Hi ${first(name)},\n\nYour Works Beyond sign in code is ${otp}\n\nIt works once and expires in 10 minutes. If you did not try to sign in, ignore this email.` };
}

export function passwordResetEmail({ name, url }: { name: string; url: string }): Rendered {
  const html = layout({
    preheader: "Reset your Works Beyond admin password",
    heading: "Reset your password",
    body: `<p style="margin:0;">Hi ${esc(first(name))}, a password reset was requested for your Works Beyond admin account.</p>`,
    cta: { label: "Choose a new password", url },
    footnote: "This link works once and expires in 30 minutes. All signed in sessions are signed out after the reset. If you did not ask for this, you can ignore this email and your password stays the same.",
  });
  return { subject: "Reset your Works Beyond admin password", html, text: `Hi ${first(name)},\n\nReset your Works Beyond admin password: ${url}\n\nThe link works once and expires in 30 minutes.` };
}

/* ── Queued templates (content stored in email_messages) ──────────────────────── */

type Templates = {
  "client.link": { name: string; companyName: string; heading: string; intro: string; cta: string; url: string; expiresOn: string };
  "client.welcome": { name: string; companyName: string; url: string | null; expiresOn: string | null };
  "client.invitation": { name: string; companyName: string; reference: string; url: string; expiresOn: string };
  "admin.contact-activated": { contactName: string; companyName: string; reference: string; url: string };
  "project.update": { name: string; projectName: string; reference: string; title: string; body: string; url: string };
  "meeting.invite": MeetingMail & { rescheduled: boolean; ics: string };
  "meeting.cancelled": MeetingMail & { reason: string | null; ics: string };
  "meeting.reminder": MeetingMail;
  "document.shared": { name: string; title: string; reference: string; url: string };
  "offer.sent": { name: string; kind: string; title: string; reference: string; revised: boolean; validUntil: string; url: string };
  "admin.offer-response": { kind: string; reference: string; title: string; companyName: string; what: string; by: string; note: string | null; url: string };
  "signature.request": { name: string; title: string; kind: string; reference: string; message: string | null; due: string | null; url: string };
  "signature.code": { name: string; code: string; title: string; minutes: number };
  "signature.reminder": { name: string; title: string; reference: string; url: string };
  "signature.cancelled": { name: string; title: string; reference: string; reason: string };
  "signature.completed": { name: string; title: string; reference: string; url: string };
  "invoice.issued": { name: string; number: string; title: string; total: string; due: string; url: string };
  "invoice.reminder": { name: string; number: string; title: string; balance: string; due: string; overdue: boolean; url: string };
  "invoice.cancelled": { name: string; number: string; title: string; reason: string };
  "credit.issued": { name: string; number: string; invoice: string; amount: string; balance: string; url: string };
  "payment.received": { name: string; invoice: string; amount: string; method: string; receipt: string; balance: string; url: string };
  "payment.rejected": { name: string; invoice: string; amount: string; reason: string; url: string };
  "payment.refunded": { name: string; invoice: string; amount: string; url: string };
  "admin.payment": { what: string; companyName: string; invoice: string; amount: string; note: string | null; url: string };
  "admin.signature-response": { reference: string; title: string; what: string; by: string; note: string | null; url: string };
  /** General portal notice for clients (deliverables, change requests, support, retainers). Every value is escaped. */
  "portal.notice": { name: string; subject: string; heading: string; intro: string; rows?: [string, string][]; quote?: string | null; cta: string; url: string };
  /** General alert for the owner. */
  "admin.notice": { subject: string; heading: string; intro: string; rows?: [string, string][]; quote?: string | null; url: string };
  /** A message the owner wrote or edited (renewals, invoices, requests). Plain text paragraphs only. */
  "care.message": { name: string; subject: string; body: string; cta: string; url: string };
};
type MeetingMail = { name: string; title: string; reference: string; when: string; joinUrl: string | null; where: string; agenda: string | null; url: string };

const meetingRows = (d: MeetingMail) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;width:100%;font-size:15px;">
  <tr><td style="padding:8px 0;color:${SLATE};width:96px;vertical-align:top;">When</td><td style="padding:8px 0;font-weight:600;">${esc(d.when)}</td></tr>
  <tr><td style="padding:8px 0;color:${SLATE};vertical-align:top;border-top:1px solid ${LINE};">Where</td><td style="padding:8px 0;border-top:1px solid ${LINE};">${d.joinUrl ? `<a href="${esc(d.joinUrl)}" style="color:${INK};font-weight:600;">${esc(d.where)}</a>` : esc(d.where)}</td></tr>
  ${d.agenda ? `<tr><td style="padding:8px 0;color:${SLATE};vertical-align:top;border-top:1px solid ${LINE};">Agenda</td><td style="padding:8px 0;border-top:1px solid ${LINE};white-space:pre-line;">${esc(d.agenda)}</td></tr>` : ""}
</table>`;
const meetingText = (d: MeetingMail) => `When: ${d.when}\nWhere: ${d.joinUrl ?? d.where}${d.agenda ? `\nAgenda: ${d.agenda}` : ""}`;
const moneyRows = (rows: [string, string][]) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 0;width:100%;font-size:15px;">${rows.map(([k, v]) => `<tr><td style="padding:6px 0;color:${SLATE};width:42%;">${esc(k)}</td><td style="padding:6px 0;font-weight:600;">${esc(v)}</td></tr>`).join("")}</table>`;
export type TemplateName = keyof Templates;
export type TemplateData<T extends TemplateName> = Templates[T];

const render: { [K in TemplateName]: (d: Templates[K]) => Rendered } = {
  "client.link": (d) => ({
    subject: `${d.heading}: ${d.companyName}`,
    html: layout({
      preheader: d.intro,
      heading: d.heading,
      body: `<p style="margin:0 0 14px;">Hello ${esc(first(d.name))},</p>
        <p style="margin:0;">${esc(d.intro)}</p>`,
      cta: { label: d.cta, url: d.url },
      footnote: `This link is personal to ${esc(d.companyName)} and expires on ${esc(d.expiresOn)}. Please do not forward it. If anything looks wrong, reply to this email or message us on WhatsApp.`,
    }),
    text: `Hello ${first(d.name)},\n\n${d.intro}\n\n${d.cta}: ${d.url}\n\nThis link is personal to ${d.companyName} and expires on ${d.expiresOn}. Please do not forward it.`,
  }),
  "client.welcome": (d) => ({
    subject: `Welcome to Works Beyond, ${first(d.name)}`,
    html: layout({
      preheader: `Thank you for choosing Works Beyond for ${d.companyName}.`,
      heading: "Welcome to Works Beyond",
      body: `<p style="margin:0 0 14px;">Hello ${esc(first(d.name))},</p>
        <p style="margin:0 0 14px;">Thank you for choosing Works Beyond for ${esc(d.companyName)}. We are glad to be working with you.</p>
        <p style="margin:0;">We will keep you updated on WhatsApp at +91 90146 21810. Whenever we need you to review, approve, sign or pay something, we will send you a secure link for it.${d.url ? " To get started, please tell us a little about your business." : ""}</p>`,
      cta: d.url ? { label: "Fill in the onboarding form", url: d.url } : undefined,
      footnote: d.url ? `This link is personal to ${esc(d.companyName)} and expires on ${esc(d.expiresOn ?? "")}. Please do not forward it.` : "If anything looks wrong, reply to this email or message us on WhatsApp.",
    }),
    text: `Hello ${first(d.name)},\n\nThank you for choosing Works Beyond for ${d.companyName}. We will keep you updated on WhatsApp at +91 90146 21810, and send you a secure link whenever something needs your review, approval, signature or payment.${d.url ? `\n\nTo get started, please fill in the onboarding form: ${d.url}\n\nThis link is personal to ${d.companyName} and expires on ${d.expiresOn}. Please do not forward it.` : ""}`,
  }),
  "client.invitation": (d) => ({
    subject: `Welcome to Works Beyond, ${first(d.name)}: activate your client portal`,
    html: layout({
      preheader: "Your private Works Beyond client portal is ready",
      heading: `Welcome to Works Beyond, ${first(d.name)}`,
      body: `<p style="margin:0 0 14px;">We are delighted to be working with <strong>${esc(d.companyName)}</strong>.</p>
        <p style="margin:0 0 14px;">Your private client portal is where everything for your project lives: requirements, meetings, proposals, agreements, invoices, files and updates, in one secure place.</p>
        <p style="margin:0;">Your client reference is <strong>${esc(d.reference)}</strong>.</p>`,
      cta: { label: "Activate my portal", url: d.url },
      footnote: `This invitation is personal to you, works once and expires on ${esc(d.expiresOn)}. There is no password: each time you sign in we email you a one time code.`,
    }),
    text: `Welcome to Works Beyond, ${first(d.name)}.\n\nYour private client portal for ${d.companyName} is ready. Client reference: ${d.reference}\n\nActivate it here: ${d.url}\n\nThe invitation works once and expires on ${d.expiresOn}.`,
  }),
  "admin.contact-activated": (d) => ({
    subject: `${d.contactName} activated the portal for ${d.companyName}`,
    html: layout({
      preheader: `${d.companyName} is now active in the client portal`,
      heading: "Client portal activated",
      body: `<p style="margin:0;"><strong>${esc(d.contactName)}</strong> from <strong>${esc(d.companyName)}</strong> (${esc(d.reference)}) has activated their client portal.</p>`,
      cta: { label: "Open the client", url: d.url },
    }),
    text: `${d.contactName} from ${d.companyName} (${d.reference}) activated their client portal.\n${d.url}`,
  }),
  "project.update": (d) => ({
    subject: `${d.projectName}: ${d.title}`,
    html: layout({
      preheader: `A new update on ${d.projectName}`,
      heading: d.title,
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, here is the latest on <strong>${esc(d.projectName)}</strong> (${esc(d.reference)}).</p>
        <p style="margin:0;white-space:pre-line;">${esc(d.body)}</p>`,
      cta: { label: "View the project", url: d.url },
    }),
    text: `Hi ${first(d.name)},\n\n${d.title}\n\n${d.body}\n\nView the project: ${d.url}`,
  }),
  "meeting.invite": (d) => ({
    subject: `${d.rescheduled ? "Rescheduled" : "Invitation"}: ${d.title}`,
    html: layout({
      preheader: `${d.title}, ${d.when}`,
      heading: d.rescheduled ? "Your meeting has a new time" : "You are invited to a meeting",
      body: `<p style="margin:0 0 10px;">Hi ${esc(first(d.name))}, ${d.rescheduled ? "we have moved" : "we have scheduled"} <strong>${esc(d.title)}</strong> (${esc(d.reference)}).</p>${meetingRows(d)}`,
      cta: d.joinUrl ? { label: "Join the meeting", url: d.joinUrl } : { label: "View in your portal", url: d.url },
      footnote: "The attached calendar invitation adds this meeting to Google Calendar, Outlook or Apple Calendar. It updates automatically if the time changes.",
    }),
    text: `Hi ${first(d.name)},\n\n${d.rescheduled ? "We have moved" : "We have scheduled"} ${d.title} (${d.reference}).\n${meetingText(d)}\n\nPortal: ${d.url}`,
    calendar: { method: "REQUEST", content: d.ics },
  }),
  "meeting.cancelled": (d) => ({
    subject: `Cancelled: ${d.title}`,
    html: layout({
      preheader: `${d.title} on ${d.when} is cancelled`,
      heading: "Meeting cancelled",
      body: `<p style="margin:0 0 10px;">Hi ${esc(first(d.name))}, <strong>${esc(d.title)}</strong> on ${esc(d.when)} is cancelled.</p>${d.reason ? `<p style="margin:0;white-space:pre-line;">${esc(d.reason)}</p>` : ""}`,
      cta: { label: "Open your portal", url: d.url },
      footnote: "The attached update removes the event from your calendar.",
    }),
    text: `Hi ${first(d.name)},\n\n${d.title} on ${d.when} is cancelled.${d.reason ? `\n\n${d.reason}` : ""}\n\n${d.url}`,
    calendar: { method: "CANCEL", content: d.ics },
  }),
  "meeting.reminder": (d) => ({
    subject: `Reminder: ${d.title}, ${d.when}`,
    html: layout({
      preheader: `Starting soon: ${d.title}`,
      heading: "Your meeting is coming up",
      body: `<p style="margin:0 0 10px;">Hi ${esc(first(d.name))}, a reminder about <strong>${esc(d.title)}</strong>.</p>${meetingRows(d)}`,
      cta: d.joinUrl ? { label: "Join the meeting", url: d.joinUrl } : { label: "View in your portal", url: d.url },
    }),
    text: `Hi ${first(d.name)},\n\nReminder: ${d.title}\n${meetingText(d)}\n\n${d.url}`,
  }),
  "document.shared": (d) => ({
    subject: `${d.title} (${d.reference})`,
    html: layout({
      preheader: `${d.reference} is ready in your portal`,
      heading: "A document is ready for you",
      body: `<p style="margin:0;">Hi ${esc(first(d.name))}, <strong>${esc(d.title)}</strong> (${esc(d.reference)}) is ready to view and download in your client portal.</p>`,
      cta: { label: "View the document", url: d.url },
    }),
    text: `Hi ${first(d.name)},\n\n${d.title} (${d.reference}) is ready in your client portal: ${d.url}`,
  }),
  "offer.sent": (d) => ({
    subject: `${d.revised ? "Updated " + d.kind.toLowerCase() : d.kind}: ${d.title} (${d.reference})`,
    html: layout({
      preheader: `${d.reference} is ready for your review`,
      heading: d.revised ? `An updated ${d.kind.toLowerCase()} is ready` : `Your ${d.kind.toLowerCase()} is ready`,
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, ${d.revised ? "we have updated" : "we have prepared"} <strong>${esc(d.title)}</strong> (${esc(d.reference)}) for you.</p>
        <p style="margin:0;">Review it in your client portal, where you can accept it, decline it or ask us for changes. It is valid until <strong>${esc(d.validUntil)}</strong>.</p>`,
      cta: { label: `Review the ${d.kind.toLowerCase()}`, url: d.url },
      footnote: d.revised ? "This replaces the earlier version, which can no longer be accepted." : undefined,
    }),
    text: `Hi ${first(d.name)},\n\n${d.revised ? "We have updated" : "We have prepared"} ${d.title} (${d.reference}). Review it in your client portal: ${d.url}\n\nValid until ${d.validUntil}.`,
  }),
  "admin.offer-response": (d) => ({
    subject: `${d.companyName} ${d.what} ${d.reference}`,
    html: layout({
      preheader: `${d.kind} ${d.reference}: ${d.title}`,
      heading: `${d.kind} ${d.what}`,
      body: `<p style="margin:0 0 14px;"><strong>${esc(d.by)}</strong> from <strong>${esc(d.companyName)}</strong> ${esc(d.what)} ${esc(d.reference)}, ${esc(d.title)}.</p>${d.note ? `<p style="margin:0;white-space:pre-line;">${esc(d.note)}</p>` : ""}`,
      cta: { label: "Open it", url: d.url },
    }),
    text: `${d.by} from ${d.companyName} ${d.what} ${d.reference} (${d.title}).${d.note ? `\n\n${d.note}` : ""}\n\n${d.url}`,
  }),
  "signature.request": (d) => ({
    subject: `Please sign: ${d.title}`,
    html: layout({
      preheader: `${d.reference} is waiting for your signature`,
      heading: "Your signature is needed",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, please review and sign <strong>${esc(d.title)}</strong> (${esc(d.kind.toLowerCase())}).</p>${d.message ? `<p style="margin:0 0 14px;white-space:pre-line;">${esc(d.message)}</p>` : ""}<p style="margin:0;">Sign in to your client portal to read the complete document and sign it. It takes about two minutes.${d.due ? ` Please sign by <strong>${esc(d.due)}</strong>.` : ""}</p>`,
      cta: { label: "Review and sign", url: d.url },
      footnote: "For your security we never send documents to sign as links that work without signing in.",
    }),
    text: `Hi ${first(d.name)},\n\nPlease review and sign ${d.title} (${d.reference}) in your client portal: ${d.url}${d.due ? `\n\nPlease sign by ${d.due}.` : ""}`,
  }),
  "signature.code": (d) => ({
    subject: `${d.code} is your signing code`,
    html: layout({
      preheader: "Use this code to confirm your signature",
      heading: "Confirm your signature",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, enter this code to sign <strong>${esc(d.title)}</strong>:</p><p style="margin:0 0 14px;font-size:32px;font-weight:700;letter-spacing:8px;">${esc(d.code)}</p><p style="margin:0;">It expires in ${d.minutes} minutes and works once. If you did not try to sign anything, ignore this email.</p>`,
    }),
    text: `Your signing code for ${d.title} is ${d.code}. It expires in ${d.minutes} minutes and works once.`,
  }),
  "signature.reminder": (d) => ({
    subject: `Reminder: please sign ${d.title}`,
    html: layout({
      preheader: `${d.reference} is still waiting for your signature`,
      heading: "A gentle reminder",
      body: `<p style="margin:0;">Hi ${esc(first(d.name))}, <strong>${esc(d.title)}</strong> is still waiting for your signature.</p>`,
      cta: { label: "Review and sign", url: d.url },
    }),
    text: `Hi ${first(d.name)}, ${d.title} (${d.reference}) is still waiting for your signature: ${d.url}`,
  }),
  "signature.cancelled": (d) => ({
    subject: `No signature needed: ${d.title}`,
    html: layout({
      preheader: `${d.reference} was cancelled`,
      heading: "Signature request cancelled",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, you no longer need to sign <strong>${esc(d.title)}</strong>.</p><p style="margin:0;white-space:pre-line;">${esc(d.reason)}</p>`,
    }),
    text: `Hi ${first(d.name)}, you no longer need to sign ${d.title} (${d.reference}). ${d.reason}`,
  }),
  "signature.completed": (d) => ({
    subject: `Signed: ${d.title}`,
    html: layout({
      preheader: `${d.reference} is complete`,
      heading: "Everyone has signed",
      body: `<p style="margin:0;">Hi ${esc(first(d.name))}, <strong>${esc(d.title)}</strong> has been signed by everyone. The signed copy, with its signature certificate, is in your portal.</p>`,
      cta: { label: "Download the signed copy", url: d.url },
    }),
    text: `Hi ${first(d.name)}, ${d.title} (${d.reference}) has been signed by everyone. Download the signed copy: ${d.url}`,
  }),
  "admin.signature-response": (d) => ({
    subject: `${d.by} ${d.what} ${d.reference}`,
    html: layout({
      preheader: d.title,
      heading: `${d.by} ${d.what} ${d.reference}`,
      body: `<p style="margin:0 0 14px;">${esc(d.title)}</p>${d.note ? `<p style="margin:0;white-space:pre-line;">${esc(d.note)}</p>` : ""}`,
      cta: { label: "Open it", url: d.url },
    }),
    text: `${d.by} ${d.what} ${d.reference} (${d.title}).${d.note ? `\n\n${d.note}` : ""}\n\n${d.url}`,
  }),
  "invoice.issued": (d) => ({
    subject: `Invoice ${d.number}: ${d.total} due ${d.due}`,
    html: layout({
      preheader: `${d.title}, due ${d.due}`,
      heading: "Your invoice is ready",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, invoice <strong>${esc(d.number)}</strong> for ${esc(d.title)} is ready.</p>${moneyRows([["Amount", d.total], ["Due by", d.due]])}<p style="margin:14px 0 0;">You can view it, download the PDF and pay in your client portal.</p>`,
      cta: { label: "View and pay", url: d.url },
    }),
    text: `Hi ${first(d.name)},\n\nInvoice ${d.number} (${d.title}) for ${d.total} is due by ${d.due}. View and pay in your client portal: ${d.url}`,
  }),
  "invoice.reminder": (d) => ({
    subject: d.overdue ? `Overdue: invoice ${d.number}, ${d.balance} outstanding` : `Reminder: invoice ${d.number} is due ${d.due}`,
    html: layout({
      preheader: `${d.balance} outstanding on ${d.number}`,
      heading: d.overdue ? "Your invoice is overdue" : "A friendly payment reminder",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, ${d.overdue ? `invoice <strong>${esc(d.number)}</strong> was due on ${esc(d.due)} and still has a balance.` : `invoice <strong>${esc(d.number)}</strong> is due on ${esc(d.due)}.`}</p>${moneyRows([["Outstanding", d.balance], ["Due by", d.due]])}`,
      cta: { label: "View and pay", url: d.url },
      footnote: "If you have already paid, thank you. It can take a little while for us to confirm a bank transfer.",
    }),
    text: `Hi ${first(d.name)}, invoice ${d.number} has ${d.balance} outstanding, due ${d.due}. ${d.url}`,
  }),
  "invoice.cancelled": (d) => ({
    subject: `Invoice ${d.number} cancelled`,
    html: layout({
      preheader: `${d.title}`,
      heading: "Invoice cancelled",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, invoice <strong>${esc(d.number)}</strong> for ${esc(d.title)} has been cancelled. You do not need to pay it.</p><p style="margin:0;white-space:pre-line;">${esc(d.reason)}</p>`,
    }),
    text: `Hi ${first(d.name)}, invoice ${d.number} (${d.title}) has been cancelled. You do not need to pay it. ${d.reason}`,
  }),
  "credit.issued": (d) => ({
    subject: `Credit note ${d.number} for invoice ${d.invoice}`,
    html: layout({
      preheader: `${d.amount} credited`,
      heading: "A credit note has been issued",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, we have issued credit note <strong>${esc(d.number)}</strong> against invoice ${esc(d.invoice)}.</p>${moneyRows([["Credited", d.amount], ["Balance now", d.balance]])}`,
      cta: { label: "View the invoice", url: d.url },
    }),
    text: `Hi ${first(d.name)}, credit note ${d.number} for ${d.amount} was issued against invoice ${d.invoice}. Balance now ${d.balance}. ${d.url}`,
  }),
  "payment.received": (d) => ({
    subject: `Payment received: ${d.amount} for invoice ${d.invoice}`,
    html: layout({
      preheader: `Receipt ${d.receipt}`,
      heading: "Thank you for your payment",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, we have received and confirmed your payment.</p>${moneyRows([["Amount", d.amount], ["Method", d.method], ["Receipt", d.receipt], ["Balance on " + d.invoice, d.balance]])}`,
      cta: { label: "Download the receipt", url: d.url },
    }),
    text: `Hi ${first(d.name)}, we confirmed your payment of ${d.amount} (${d.method}) for invoice ${d.invoice}. Receipt ${d.receipt}. Balance ${d.balance}. ${d.url}`,
  }),
  "payment.rejected": (d) => ({
    subject: `We could not confirm your payment for invoice ${d.invoice}`,
    html: layout({
      preheader: `${d.amount} could not be matched`,
      heading: "We could not confirm a payment",
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, we could not match the payment of <strong>${esc(d.amount)}</strong> you told us about for invoice ${esc(d.invoice)} with our bank records.</p><p style="margin:0;white-space:pre-line;">${esc(d.reason)}</p>`,
      cta: { label: "Open the invoice", url: d.url },
      footnote: "If you think this is a mistake, reply to this email with your bank statement entry and we will look again.",
    }),
    text: `Hi ${first(d.name)}, we could not confirm the payment of ${d.amount} for invoice ${d.invoice}. ${d.reason} ${d.url}`,
  }),
  "payment.refunded": (d) => ({
    subject: `Refund of ${d.amount} for invoice ${d.invoice}`,
    html: layout({
      preheader: `${d.amount} refunded`,
      heading: "Your refund is on its way",
      body: `<p style="margin:0;">Hi ${esc(first(d.name))}, we have refunded <strong>${esc(d.amount)}</strong> against invoice ${esc(d.invoice)}. Depending on your bank it can take a few working days to arrive.</p>`,
      cta: { label: "Open the invoice", url: d.url },
    }),
    text: `Hi ${first(d.name)}, we have refunded ${d.amount} against invoice ${d.invoice}. ${d.url}`,
  }),
  "portal.notice": (d) => ({
    subject: d.subject,
    html: layout({
      preheader: d.intro.slice(0, 120),
      heading: d.heading,
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))}, ${esc(d.intro)}</p>${d.rows?.length ? moneyRows(d.rows) : ""}${d.quote ? `<p style="margin:16px 0 0;padding:14px 16px;background:#F6F6F7;border-radius:14px;white-space:pre-line;">${esc(d.quote)}</p>` : ""}`,
      cta: { label: d.cta, url: d.url },
    }),
    text: `Hi ${first(d.name)}, ${d.intro}${d.rows?.length ? `\n${d.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}` : ""}${d.quote ? `\n\n${d.quote}` : ""}\n\n${d.url}`,
  }),
  "admin.notice": (d) => ({
    subject: d.subject,
    html: layout({
      preheader: d.intro.slice(0, 120),
      heading: d.heading,
      body: `<p style="margin:0 0 14px;">${esc(d.intro)}</p>${d.rows?.length ? moneyRows(d.rows) : ""}${d.quote ? `<p style="margin:16px 0 0;padding:14px 16px;background:#F6F6F7;border-radius:14px;white-space:pre-line;">${esc(d.quote)}</p>` : ""}`,
      cta: { label: "Open in the admin panel", url: d.url },
    }),
    text: `${d.intro}${d.rows?.length ? `\n${d.rows.map(([k, v]) => `${k}: ${v}`).join("\n")}` : ""}${d.quote ? `\n\n${d.quote}` : ""}\n\n${d.url}`,
  }),
  "care.message": (d) => ({
    subject: d.subject,
    html: layout({
      preheader: d.body.slice(0, 120),
      heading: d.subject,
      body: `<p style="margin:0 0 14px;">Hi ${esc(first(d.name))},</p>${d.body.split(/\n{2,}/).map((p) => `<p style="margin:0 0 14px;white-space:pre-line;">${esc(p.trim())}</p>`).join("")}`,
      cta: { label: d.cta, url: d.url },
      footnote: "Sent by Works Beyond. Reply to this email or write to hello@worksbeyond.com with any question.",
    }),
    text: `Hi ${first(d.name)},\n\n${d.body}\n\n${d.url}`,
  }),
  "admin.payment": (d) => ({
    subject: `${d.what}: ${d.amount} from ${d.companyName} (${d.invoice})`,
    html: layout({
      preheader: d.invoice,
      heading: d.what,
      body: `${moneyRows([["Client", d.companyName], ["Invoice", d.invoice], ["Amount", d.amount]])}${d.note ? `<p style="margin:14px 0 0;white-space:pre-line;">${esc(d.note)}</p>` : ""}`,
      cta: { label: "Open the invoice", url: d.url },
    }),
    text: `${d.what}: ${d.amount} from ${d.companyName} for ${d.invoice}.${d.note ? ` ${d.note}` : ""} ${d.url}`,
  }),
};

export function renderTemplate<T extends TemplateName>(name: T, data: Templates[T]): Rendered {
  const fn = render[name] as (d: Templates[T]) => Rendered;
  if (!fn) throw new Error(`unknown email template ${String(name)}`);
  return fn(data);
}
