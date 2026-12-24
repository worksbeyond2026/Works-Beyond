/**
 * Branded transactional emails for project enquiries.
 *
 * Email-client rules: table layout, inline styles, PNG images. Urbanist (the site font) loads
 * where the client allows web fonts (Apple Mail, iOS); others fall back to Helvetica/Arial.
 * The layout is fluid (100% wide up to 600px), so it fits any screen even in clients
 * that ignore <style>. Media queries then refine phones: stacked columns, full-width buttons.
 * Every user-supplied value is escaped.
 *
 *  - teamEmail():     internal lead alert with every detail + one-tap reply / call / WhatsApp
 *  - customerEmail(): premium acknowledgement for the person who enquired
 */
import { siteConfig, absoluteUrl, whatsappHref } from "@/config/site";
import { services } from "@/content/services";
import type { Enquiry } from "@/lib/enquiry";

/* ── tokens (brand kit) ─────────────────────────────────────────────── */
const INK = "#0D0D0F";
const INK_DEEP = "#0A0A0C";
const INK_RAISED = "#1F1F24";
const ORANGE = "#F2521D";
const ORANGE_SOFT = "#FDE7DE";
const PAPER = "#F1F1F3";
const SLATE = "#606067";
const MIST = "#A3A3AA";
const LINE = "#E6E6EA";
const FONT = "'Urbanist','Helvetica Neue',Helvetica,Arial,sans-serif";
/** Page canvas, matching the website's light-grey background. */
const CANVAS = "#ECECEE";

/** Where the logo images come from: inline attachments (cid:) or hosted URLs. */
export type EmailAssets = { logo: string; mark: string };
export const CID = { logo: "wb-logo", mark: "wb-mark" } as const;
export const inlineAssets: EmailAssets = { logo: `cid:${CID.logo}`, mark: `cid:${CID.mark}` };
export const hostedAssets = (origin = siteConfig.url): EmailAssets => ({
  logo: `${origin}/brand/email/logo-white.png`,
  mark: `${origin}/brand/email/mark-navy.png`,
});

/* ── helpers ────────────────────────────────────────────────────────── */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const multiline = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const host = siteConfig.url.replace(/^https?:\/\//, "");

export function serviceNames(e: Enquiry) {
  return e.services.map((s) => services.find((x) => x.slug === s)?.name || "Not sure yet — advise me");
}

/** Short human-readable reference, e.g. WB-261223-K7Q2. */
export function enquiryRef(d = new Date()) {
  const ist = new Date(d.getTime() + 5.5 * 3600 * 1000);
  const ymd = ist.toISOString().slice(2, 10).replace(/-/g, "");
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"[b % 32]).join("");
  return `WB-${ymd}-${rand}`;
}

export function receivedAt(d = new Date()) {
  return new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }).format(d) + " IST";
}

const digits = (s: string) => s.replace(/\D/g, "");
/** Indian 10-digit numbers get +91; anything else is used as typed. */
function intlDigits(phone: string) {
  const d = digits(phone);
  if (d.length === 10) return `91${d}`;
  if (d.length === 11 && d.startsWith("0")) return `91${d.slice(1)}`;
  return d;
}

/* ── building blocks ────────────────────────────────────────────────── */
const T = (inner: string, attrs = "") =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" ${attrs}>${inner}</table>`;

const preheader = (text: string) =>
  `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${PAPER};">${esc(text)}${"&#8199;&#847;".repeat(40)}</div>`;

function button(href: string, label: string, kind: "primary" | "ghost" | "ghost-dark" = "primary") {
  const styles = {
    primary: `background:${ORANGE};background-image:linear-gradient(180deg,#F2622B,#C8340B);color:#ffffff;border:1px solid #D23D10;box-shadow:0 10px 22px -10px rgba(226,70,22,.7);`,
    ghost: `background:#ffffff;color:${INK};border:1px solid ${LINE};box-shadow:0 6px 16px -10px rgba(13,13,15,.4);`,
    "ghost-dark": `background:#ffffff;color:${INK};border:1px solid #ffffff;`,
  }[kind];
  return `<a class="wb-btn" href="${esc(href)}" target="_blank" style="${styles}display:inline-block;margin:0 8px 10px 0;padding:14px 26px;border-radius:999px;font-family:${FONT};font-size:14px;font-weight:700;line-height:1;text-decoration:none;letter-spacing:.2px;">${esc(label)}</a>`;
}

const label = (text: string, color = SLATE) =>
  `<p style="margin:0 0 14px;font-family:${FONT};font-size:11px;line-height:16px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:${color};">${esc(text)}</p>`;

const badge = (text: string) =>
  `<span style="display:inline-block;padding:7px 14px;border-radius:999px;background:${INK_RAISED};border:1px solid rgba(255,255,255,.14);font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;letter-spacing:1.6px;text-transform:uppercase;color:#ffffff;white-space:nowrap;"><span style="color:${ORANGE};">&#9679;</span>&nbsp;&nbsp;${esc(text)}</span>`;

const pill = (text: string) =>
  `<span style="display:inline-block;margin:0 6px 8px 0;padding:8px 15px;border-radius:999px;background:${ORANGE_SOFT};font-family:${FONT};font-size:13px;line-height:16px;font-weight:700;color:${INK};"><span style="color:${ORANGE};">&#9679;</span>&nbsp;${esc(text)}</span>`;

/** The brand motif: fourteen dots in line, one orange dot that went beyond. */
const dotRule = () => {
  const dots = Array.from({ length: 14 }, () => `<span style="display:inline-block;width:6px;height:6px;margin-right:6px;border-radius:6px;background:#3A3A40;font-size:0;line-height:0;">&nbsp;</span>`).join("");
  return `<div style="font-size:0;line-height:0;">${dots}<span style="display:inline-block;width:10px;height:10px;margin-left:8px;border-radius:10px;background:${ORANGE};font-size:0;line-height:0;vertical-align:top;">&nbsp;</span></div>`;
};

/** Key/value rows that become stacked label-over-value on phones. */
function rows(items: [string, string | null | undefined][], opts: { html?: boolean } = {}) {
  const list = items.filter(([, v]) => v);
  return T(
    list
      .map(([k, v], i) => {
        const line = i < list.length - 1 ? `border-bottom:1px solid ${LINE};` : "";
        return `<tr>
        <td class="wb-k" valign="top" style="width:36%;padding:13px 12px 13px 0;${line}font-family:${FONT};font-size:13px;line-height:20px;color:${SLATE};">${esc(k)}</td>
        <td class="wb-v" valign="top" style="padding:13px 0;${line}font-family:${FONT};font-size:15px;line-height:21px;font-weight:700;color:${INK};word-break:break-word;">${opts.html ? v : esc(v!)}</td>
      </tr>`;
      })
      .join(""),
  );
}

/** Three-up highlight tiles; stack on phones. */
function tiles(items: [string, string][]) {
  const cells = items
    .map(
      ([k, v], i) => `<td class="wb-col" valign="top" width="${Math.floor(100 / items.length)}%" style="padding:${i < items.length - 1 ? "0 10px 0 0" : "0"};">
        ${T(`<tr><td style="padding:18px 18px 16px;background:${PAPER};border-radius:14px;border:1px solid ${LINE};">
          <p style="margin:0 0 6px;font-family:${FONT};font-size:10px;line-height:14px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:${SLATE};">${esc(k)}</p>
          <p style="margin:0;font-family:${FONT};font-size:16px;line-height:22px;font-weight:800;color:${INK};">${esc(v)}</p>
        </td></tr>`)}
      </td>`,
    )
    .join("");
  return T(`<tr>${cells}</tr>`);
}

function quote(message: string) {
  return T(`<tr><td style="padding:20px 24px 22px;background:${PAPER};border-radius:14px;border-left:4px solid ${ORANGE};font-family:${FONT};font-size:15px;line-height:25px;color:${INK};">
    <span style="display:block;margin-bottom:4px;font-family:Georgia,serif;font-size:36px;line-height:24px;color:${ORANGE};">&ldquo;</span>${multiline(message)}
  </td></tr>`);
}

/** A white rounded card on the paper background. */
const card = (inner: string, pad = "32px") =>
  `<tr><td class="wb-gap" style="padding:0 0 14px;">${T(`<tr><td class="wb-x" style="padding:${pad};background:#ffffff;border-radius:22px;border:1px solid ${LINE};box-shadow:0 18px 36px -26px rgba(13,13,15,.35);">${inner}</td></tr>`)}</td></tr>`;

function hero(a: EmailAssets, opts: { badge: string; title: string; intro: string; extra?: string }) {
  return `<tr><td class="wb-gap" style="padding:0 0 14px;">${T(`<tr><td class="wb-x" style="padding:30px 36px 34px;background:${INK};background-image:radial-gradient(120% 90% at 90% 0%,#4a1f0f 0%,#1b1b1f 45%,#0d0d0f 100%);border-radius:24px;">
    ${T(`<tr>
      <td valign="middle"><a href="${esc(siteConfig.url)}" target="_blank" style="text-decoration:none;"><img src="${a.logo}" width="190" alt="Works Beyond — From Idea to Impact" style="display:block;width:190px;max-width:100%;height:auto;border:0;outline:none;font-family:${FONT};font-size:18px;font-weight:800;color:#ffffff;"></a></td>
      <td class="wb-hide-sm" valign="middle" align="right">${badge(opts.badge)}</td>
    </tr>`)}
    <div style="height:40px;line-height:40px;font-size:0;">&nbsp;</div>
    <div class="wb-show-sm" style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${badge(opts.badge)}<div style="height:16px;line-height:16px;font-size:0;">&nbsp;</div></div>
    <h1 class="wb-h1" style="margin:0;font-family:${FONT};font-size:34px;line-height:40px;font-weight:600;letter-spacing:-1px;color:#ffffff;">${opts.title}</h1>
    <p style="margin:16px 0 0;font-family:${FONT};font-size:15px;line-height:24px;color:${MIST};">${opts.intro}</p>
    ${opts.extra || ""}
    <div style="height:30px;line-height:30px;font-size:0;">&nbsp;</div>
    ${dotRule()}
  </td></tr>`)}</td></tr>`;
}

/** Progress tracker: Received ● — Review — Conversation — Proposal. */
function tracker(active = 0) {
  const steps = ["Received", "Review", "Conversation", "Proposal"];
  const dot = (i: number) =>
    i <= active
      ? `<div style="width:22px;height:22px;margin:0 auto;border-radius:22px;background:${ORANGE};text-align:center;font-family:${FONT};font-size:12px;line-height:22px;font-weight:800;color:#ffffff;">&#10003;</div>`
      : `<div style="width:18px;height:18px;margin:2px auto;border-radius:18px;border:2px solid #3A3A40;background:${INK};font-size:0;line-height:0;">&nbsp;</div>`;
  const line = (on: boolean) => `<td valign="middle" style="padding:0 2px;"><div style="height:2px;line-height:2px;font-size:0;background:${on ? ORANGE : "#2E2E34"};">&nbsp;</div></td>`;
  const dotsRow = steps.map((_, i) => `<td width="22" valign="middle" align="center">${dot(i)}</td>${i < steps.length - 1 ? line(i < active) : ""}`).join("");
  const labelsRow = steps
    .map(
      (s, i) =>
        `<td class="wb-track" width="25%" align="${i === 0 ? "left" : i === steps.length - 1 ? "right" : "center"}" style="padding-top:10px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;letter-spacing:.6px;color:${i <= active ? "#ffffff" : MIST};">${s}</td>`,
    )
    .join("");
  return `<div style="height:28px;line-height:28px;font-size:0;">&nbsp;</div>
    <div style="padding:20px 20px 16px;background:${INK_RAISED};border-radius:16px;">
      ${T(`<tr>${dotsRow}</tr>`)}
      ${T(`<tr>${labelsRow}</tr>`)}
    </div>`;
}

function footer(note: string) {
  const { email, phone } = siteConfig.contact;
  const wa = whatsappHref();
  const links = [
    email ? `<a href="mailto:${esc(email)}" style="color:#ffffff;text-decoration:none;">${esc(email)}</a>` : "",
    phone ? `<a href="tel:+${digits(phone)}" style="color:#ffffff;text-decoration:none;">${esc(phone)}</a>` : "",
    wa ? `<a href="${esc(wa)}" style="color:#ffffff;text-decoration:none;">WhatsApp</a>` : "",
  ].filter(Boolean);
  const nav = [["Work", "/work"], ["Services", "/services"], ["Process", "/process"], ["Studio", "/about"]]
    .map(([l, p]) => `<a href="${absoluteUrl(p)}" target="_blank" style="color:${MIST};text-decoration:none;">${l}</a>`)
    .join(`&nbsp;&nbsp;&middot;&nbsp;&nbsp;`);
  return `<tr><td>${T(`<tr><td class="wb-x" style="padding:34px 36px 30px;background:${INK_DEEP};background-image:radial-gradient(90% 80% at 50% 0%,#2a1408 0%,#141416 55%,#0a0a0c 100%);border-radius:24px;">
    <p class="wb-h2" style="margin:0;font-family:${FONT};font-size:26px;line-height:32px;font-weight:600;letter-spacing:-.6px;color:#ffffff;">From idea to impact<span style="color:${ORANGE};">.</span></p>
    <p style="margin:8px 0 22px;font-family:${FONT};font-size:13px;line-height:21px;color:${MIST};">Branding &middot; Websites &middot; Apps &middot; Software &middot; AI automation &middot; Video &middot; Marketing<br>One studio in ${esc(siteConfig.base.city)}, working with businesses across India and worldwide.</p>
    <p style="margin:0 0 8px;font-family:${FONT};font-size:14px;line-height:24px;font-weight:600;color:#ffffff;">${links.join(`<span class="wb-sep" style="color:#3A3A40;">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`)}</p>
    <p style="margin:0 0 22px;font-family:${FONT};font-size:13px;line-height:22px;">${nav}</p>
    <div style="height:1px;line-height:1px;font-size:0;background:rgba(255,255,255,.12);">&nbsp;</div>
    <p style="margin:18px 0 0;font-family:${FONT};font-size:11px;line-height:18px;color:${MIST};">${note}</p>
    <p style="margin:6px 0 0;font-family:${FONT};font-size:11px;line-height:18px;color:#7A7A82;">&copy; ${new Date().getFullYear()} ${esc(siteConfig.legalName)} &middot; ${esc(siteConfig.base.city)}, India &middot; <a href="${esc(siteConfig.url)}" style="color:${MIST};text-decoration:underline;">${esc(host)}</a></p>
  </td></tr>`)}</td></tr>`;
}

function shell(opts: { title: string; preheader: string; body: string }) {
  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="format-detection" content="telephone=no,address=no,email=no,date=no">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(opts.title)}</title>
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
  body{margin:0;padding:0;}
  img{-ms-interpolation-mode:bicubic;}
  a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;}
  @media only screen and (max-width:620px){
    .wb-outer{padding:12px 8px 24px!important;}
    .wb-x{padding-left:22px!important;padding-right:22px!important;}
    .wb-gap{padding-bottom:10px!important;}
    .wb-h1{font-size:27px!important;line-height:33px!important;letter-spacing:-.5px!important;}
    .wb-h2{font-size:20px!important;line-height:26px!important;}
    .wb-col{display:block!important;width:100%!important;padding:0 0 10px 0!important;box-sizing:border-box;}
    .wb-k,.wb-v{display:block!important;width:100%!important;}
    .wb-k{padding:12px 0 2px!important;border-bottom:0!important;}
    .wb-v{padding:0 0 12px!important;}
    .wb-btn{display:block!important;margin:0 0 10px!important;text-align:center!important;}
    .wb-hide-sm{display:none!important;}
    .wb-show-sm{display:block!important;max-height:none!important;overflow:visible!important;}
    .wb-track{font-size:9px!important;letter-spacing:0!important;}
    .wb-sep{display:block!important;height:0!important;overflow:hidden!important;font-size:0!important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${CANVAS};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
${preheader(opts.preheader)}
${T(`<tr><td class="wb-outer" align="center" style="padding:28px 12px 40px;">
  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  ${T(opts.body, `style="width:100%;max-width:600px;margin:0 auto;"`)}
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr>`, `style="background:${CANVAS};"`)}
</body>
</html>`;
}

/* ── 1. Team lead alert ─────────────────────────────────────────────── */
export function teamEmail(e: Enquiry, meta: { ref: string; at: string }, a: EmailAssets = hostedAssets()) {
  const names = serviceNames(e);
  const first = firstName(e.name);
  const replySubject = `Re: your enquiry to Works Beyond (${meta.ref})`;
  const replyHref = `mailto:${e.email}?subject=${encodeURIComponent(replySubject)}&body=${encodeURIComponent(`Hi ${first},\n\nThank you for getting in touch with Works Beyond.\n\n`)}`;
  const phoneD = e.phone ? intlDigits(e.phone) : "";

  const actions = [
    button(replyHref, `Reply to ${first}`),
    phoneD ? button(`tel:+${phoneD}`, "Call now", "ghost-dark") : "",
    phoneD ? button(`https://wa.me/${phoneD}?text=${encodeURIComponent(`Hi ${first}, this is Works Beyond — thank you for your enquiry (${meta.ref}).`)}`, "WhatsApp", "ghost-dark") : "",
  ].join("");

  const subject = `New enquiry · ${e.name}${e.company ? ` (${e.company})` : ""} · ${names.join(", ")} [${meta.ref}]`;

  const html = shell({
    title: subject,
    preheader: `${e.name} · ${names.join(", ")}${e.budget ? ` · ${e.budget}` : ""} — prefers ${e.contactPref}.`,
    body: [
      hero(a, {
        badge: `New lead · ${meta.ref}`,
        title: `${esc(e.name)}<span style="color:${MIST};font-weight:700;"> wants to talk about</span><br><span style="color:${ORANGE};">${esc(names.join(", "))}</span>`,
        intro: `${e.company ? `${esc(e.company)} &middot; ` : ""}Received ${esc(meta.at)} &middot; prefers <strong style="color:#ffffff;">${esc(e.contactPref)}</strong>`,
        extra: `<div style="height:26px;line-height:26px;font-size:0;">&nbsp;</div>${actions}`,
      }),
      card(
        `${label("Lead snapshot")}${tiles([
          ["Budget", e.budget || "Not specified"],
          ["Timeline", e.timeline || "Not specified"],
          ["Reply by", e.contactPref],
        ])}
        <div style="height:22px;line-height:22px;font-size:0;">&nbsp;</div>
        ${label("Services requested")}<div>${names.map(pill).join("")}</div>`,
      ),
      card(
        `${label("Contact details")}${rows(
          [
            ["Name", esc(e.name)],
            ["Email", `<a href="mailto:${esc(e.email)}" style="color:${INK};text-decoration:underline;">${esc(e.email)}</a>`],
            ["Phone / WhatsApp", e.phone ? `<a href="tel:+${phoneD}" style="color:${INK};text-decoration:underline;">${esc(e.phone)}</a>` : null],
            ["Business", e.company ? esc(e.company) : null],
            ["Preferred contact", esc(e.contactPref)],
            ["Reference", esc(meta.ref)],
            ["Received", esc(meta.at)],
          ],
          { html: true },
        )}`,
      ),
      card(`${label("Their message")}${quote(e.message)}`),
      card(
        T(`<tr>
          <td width="44" valign="top"><div style="width:32px;height:32px;border-radius:32px;background:${ORANGE_SOFT};text-align:center;font-family:${FONT};font-size:15px;line-height:32px;color:${ORANGE};">&#9679;</div></td>
          <td valign="top" style="font-family:${FONT};font-size:14px;line-height:22px;color:${SLATE};">
            <strong style="color:${INK};">Reply straight from this email.</strong> It goes to ${esc(e.email)}. ${esc(first)} has already received a branded confirmation quoting <strong style="color:${INK};">${esc(meta.ref)}</strong>, so mention it when you reply.
          </td></tr>`),
        "22px 26px",
      ),
      footer(`Internal notification from the enquiry form on ${esc(host)}. The sender gave consent to be contacted about this enquiry.`),
    ].join(""),
  });

  const text = [
    `NEW LEAD — ${meta.ref}`,
    `Received ${meta.at}`,
    ``,
    `Name: ${e.name}`,
    `Email: ${e.email}`,
    e.phone ? `Phone / WhatsApp: ${e.phone}` : null,
    e.company ? `Business: ${e.company}` : null,
    `Preferred contact: ${e.contactPref}`,
    ``,
    `Services: ${names.join(", ")}`,
    `Budget: ${e.budget || "Not specified"}`,
    `Timeline: ${e.timeline || "Not specified"}`,
    ``,
    `Message:`,
    e.message,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject, html, text };
}

/* ── 2. Customer confirmation ───────────────────────────────────────── */
export function customerEmail(e: Enquiry, meta: { ref: string; at: string }, a: EmailAssets = hostedAssets()) {
  const names = serviceNames(e);
  const first = firstName(e.name);
  const how =
    e.contactPref === "Email"
      ? `by email at <strong style="color:${INK};">${esc(e.email)}</strong>`
      : e.contactPref === "Phone call"
        ? `with a call${e.phone ? ` on <strong style="color:${INK};">${esc(e.phone)}</strong>` : ""}`
        : `on WhatsApp${e.phone ? ` at <strong style="color:${INK};">${esc(e.phone)}</strong>` : ""}`;
  const excerpt = e.message.length > 700 ? `${e.message.slice(0, 700).trimEnd()}…` : e.message;

  const steps: [string, string, string][] = [
    ["01", "We read your brief", "Your enquiry goes to the people who would actually do the work — not a sales queue."],
    ["02", "We get in touch", `We'll contact you ${how} to talk through your goals, audience, scope and timing.`],
    ["03", "You get a clear plan", "Honest recommendations and a proposal you can compare. If we're not the right fit, we'll tell you — and point you somewhere better."],
  ];
  const stepRows = steps
    .map(
      ([n, t, d], i) => `<tr>
      <td width="58" valign="top">
        <div style="width:42px;height:42px;border-radius:42px;background:${i === 0 ? ORANGE : INK};text-align:center;font-family:${FONT};font-size:13px;line-height:42px;font-weight:800;color:#ffffff;">${n}</div>
        ${i < steps.length - 1 ? `<div style="width:2px;height:30px;margin:6px 0 6px 20px;background:${LINE};font-size:0;line-height:0;">&nbsp;</div>` : ""}
      </td>
      <td valign="top" style="padding:8px 0 ${i < steps.length - 1 ? "20px" : "0"};">
        <p style="margin:0;font-family:${FONT};font-size:17px;line-height:22px;font-weight:800;color:${INK};">${t}</p>
        <p style="margin:6px 0 0;font-family:${FONT};font-size:14px;line-height:22px;color:${SLATE};">${d}</p>
      </td>
    </tr>`,
    )
    .join("");

  const svcTile = (s: (typeof services)[number]) =>
    `<a href="${absoluteUrl(`/services/${s.slug}`)}" target="_blank" style="display:block;margin:0 0 10px;padding:14px 16px;background:#ffffff;border:1px solid ${LINE};border-radius:12px;font-family:${FONT};font-size:14px;line-height:18px;font-weight:700;color:${INK};text-decoration:none;"><span style="color:${ORANGE};">&#9679;</span>&nbsp;&nbsp;${esc(s.name)}</a>`;
  const half = Math.ceil(services.length / 2);

  const { email, phone } = siteConfig.contact;
  const wa = whatsappHref(`Hi Works Beyond, about my enquiry ${meta.ref}`);
  const subject = `We've received your enquiry — Works Beyond (${meta.ref})`;

  const html = shell({
    title: subject,
    preheader: `Thank you, ${first}. Your enquiry ${meta.ref} is with our team — here's what happens next.`,
    body: [
      hero(a, {
        badge: `Ref ${meta.ref}`,
        title: `Thank you, ${esc(first)}.<br>Your idea is in good hands<span style="color:${ORANGE};">.</span>`,
        intro: `We've received your project enquiry and our team will review it personally. Keep this email for your records and quote <strong style="color:#ffffff;">${esc(meta.ref)}</strong> if you contact us about it.`,
        extra: tracker(0),
      }),
      card(
        `${label("Your request")}<div style="margin-bottom:6px;">${names.map(pill).join("")}</div>
        <div style="height:10px;line-height:10px;font-size:0;">&nbsp;</div>
        ${tiles([
          ["Budget", e.budget || "To discuss"],
          ["Timeline", e.timeline || "To discuss"],
          ["We'll reply by", e.contactPref],
        ])}
        <div style="height:18px;line-height:18px;font-size:0;">&nbsp;</div>
        ${rows([
          ["Reference", meta.ref],
          ["Submitted", meta.at],
          ["Business", e.company || null],
        ])}
        <div style="height:18px;line-height:18px;font-size:0;">&nbsp;</div>
        ${quote(excerpt)}`,
      ),
      card(`${label("What happens next")}${T(stepRows)}`),
      `<tr><td class="wb-gap" style="padding:0 0 14px;">${T(`<tr><td class="wb-x" style="padding:32px;background:${PAPER};border-radius:18px;border:1px solid ${LINE};">
        ${label("One studio, every discipline")}
        <p class="wb-h2" style="margin:0 0 22px;font-family:${FONT};font-size:22px;line-height:29px;font-weight:800;letter-spacing:-.4px;color:${INK};">Strategy, design, engineering, video and marketing — under one roof, to one standard<span style="color:${ORANGE};">.</span></p>
        ${T(`<tr>
          <td class="wb-col" valign="top" width="50%" style="padding:0 6px 0 0;">${services.slice(0, half).map(svcTile).join("")}</td>
          <td class="wb-col" valign="top" width="50%" style="padding:0 0 0 6px;">${services.slice(half).map(svcTile).join("")}</td>
        </tr>`)}
        <div style="height:12px;line-height:12px;font-size:0;">&nbsp;</div>
        ${button(absoluteUrl("/work"), "See our work")}${button(absoluteUrl("/process"), "How we work", "ghost")}
      </td></tr>`)}</td></tr>`,
      card(
        `${label("Need to add something?")}
        <p style="margin:0 0 14px;font-family:${FONT};font-size:15px;line-height:24px;color:${SLATE};">Just reply to this email with files, links or extra details — it comes straight to our team. Prefer to talk?</p>
        ${rows(
          [
            ["Email", email ? `<a href="mailto:${esc(email)}?subject=${encodeURIComponent(`Enquiry ${meta.ref}`)}" style="color:${INK};text-decoration:underline;">${esc(email)}</a>` : null],
            ["Phone", phone ? `<a href="tel:+${digits(phone)}" style="color:${INK};text-decoration:underline;">${esc(phone)}</a>` : null],
            ["WhatsApp", wa ? `<a href="${esc(wa)}" style="color:${INK};text-decoration:underline;">Message us on WhatsApp</a>` : null],
          ],
          { html: true },
        )}
        <div style="height:26px;line-height:26px;font-size:0;">&nbsp;</div>
        ${T(`<tr>
          <td width="58" valign="middle"><img src="${a.mark}" width="44" height="44" alt="" style="display:block;width:44px;height:44px;border:0;"></td>
          <td valign="middle" style="font-family:${FONT};font-size:14px;line-height:21px;color:${SLATE};">Warm regards,<br><strong style="font-size:16px;color:${INK};">The Works Beyond team</strong></td>
        </tr>`)}`,
      ),
      footer(`You're receiving this one-time email because you submitted an enquiry at ${esc(host)}. We don't add you to any mailing list. If this wasn't you, you can safely ignore it.`),
    ].join(""),
  });

  const text = [
    `Thank you, ${first}. We've received your enquiry.`,
    `Reference: ${meta.ref}  ·  Submitted ${meta.at}`,
    ``,
    `YOUR REQUEST`,
    `Services: ${names.join(", ")}`,
    e.company ? `Business: ${e.company}` : null,
    `Budget: ${e.budget || "To discuss"}`,
    `Timeline: ${e.timeline || "To discuss"}`,
    `We'll reply by: ${e.contactPref}`,
    ``,
    excerpt,
    ``,
    `WHAT HAPPENS NEXT`,
    `01 We read your brief — it goes to the people who would do the work.`,
    `02 We get in touch (${e.contactPref}) to talk through goals, scope and timing.`,
    `03 You get a clear plan — honest recommendations and a proposal.`,
    ``,
    `Need to add something? Just reply to this email.`,
    email ? `Email: ${email}` : null,
    phone ? `Phone / WhatsApp: ${phone}` : null,
    ``,
    `Warm regards,`,
    `The Works Beyond team — From idea to impact. ${siteConfig.url}`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject, html, text };
}
