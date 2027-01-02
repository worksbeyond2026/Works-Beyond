/**
 * Branded transactional emails for project enquiries, v3 "Soft Studio" look, matching the site:
 * light-grey canvas, white rounded cards with a warm orange glow, a dark glass header pill,
 * black pill buttons, FAQ-style numbered rows and dark "process" panels.
 *
 * Email-client rules: table layout, inline styles, PNG images, no background-clip text tricks
 * (Gmail strips them and the text would vanish). Gradients and shadows are progressive: clients
 * that drop them fall back to the solid colour set alongside. Urbanist loads where web fonts are
 * allowed (Apple Mail, iOS); others fall back to Helvetica/Arial. Fluid to 600px; media queries
 * refine phones. Every user-supplied value is escaped.
 *
 *  - teamEmail():     internal lead alert with every detail + one-tap reply / call / WhatsApp
 *  - customerEmail(): premium acknowledgement for the person who enquired
 */
import { describeAttribution } from "@/lib/attribution";
import { siteConfig, absoluteUrl, whatsappHref } from "@/config/site";
import { services } from "@/content/services";
import { PACKAGE_OPTIONS, type Enquiry } from "@/lib/enquiry";

const packageName = (e: Enquiry) => { const p = PACKAGE_OPTIONS.find((x) => x.id === e.package); return p ? `${p.group}: ${p.label}` : "None chosen"; };

/* ── tokens (site v3) ───────────────────────────────────────────────── */
const INK = "#0D0D0F";
const ORANGE = "#F2521D";
const EMBER = "#C4380C"; // orange text on white (AA contrast)
const ORANGE_SOFT = "#FDEDE6";
const CANVAS = "#ECECEE";
const SOFT = "#F5F5F7";
const SLATE = "#5E5E66";
const NUM = "#66666D";
const MIST = "#A3A3AA";
const LINE = "#E6E6EA";
const FONT = "'Urbanist','Helvetica Neue',Helvetica,Arial,sans-serif";
const DARK_BG = `background:#121215;background-image:linear-gradient(165deg,#26262b 0%,#121215 55%,#0b0b0d 100%);`;
const GLOW = `background:#ffffff;background-image:radial-gradient(70% 60% at 100% 0%,rgba(242,82,29,.20) 0%,rgba(242,82,29,.06) 45%,rgba(255,255,255,0) 70%),radial-gradient(60% 50% at 0% 100%,rgba(242,82,29,.07) 0%,rgba(255,255,255,0) 70%);`;

/** Where the logo images come from: inline attachments (cid:) or hosted URLs. */
export type EmailAssets = { logo: string; mark: string };
export const CID = { logo: "wb-logo", mark: "wb-mark" } as const;
export const inlineAssets: EmailAssets = { logo: `cid:${CID.logo}`, mark: `cid:${CID.mark}` };
export const hostedAssets = (origin = siteConfig.url): EmailAssets => ({
  logo: `${origin}/brand/email/logo-white.png`,
  mark: `${origin}/brand/email/mark-ink.png`,
});

/* ── helpers ────────────────────────────────────────────────────────── */
export const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const multiline = (s: string) => esc(s).replace(/\r?\n/g, "<br>");
const firstName = (name: string) => name.trim().split(/\s+/)[0] || name;
const host = siteConfig.url.replace(/^https?:\/\//, "");

export function serviceNames(e: Enquiry) {
  return e.services.map((s) => services.find((x) => x.slug === s)?.name || "Not sure yet, advise me");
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
const space = (h: number) => `<div style="height:${h}px;line-height:${h}px;font-size:0;">&nbsp;</div>`;
const hairline = (color = LINE) => `<div style="height:1px;line-height:1px;font-size:0;background:${color};">&nbsp;</div>`;

const preheader = (text: string) =>
  `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;font-size:1px;line-height:1px;color:${CANVAS};">${esc(text)}${"&#8199;&#847;".repeat(40)}</div>`;

type BtnKind = "ink" | "white" | "orange" | "glass";
function button(href: string, text: string, kind: BtnKind = "ink") {
  const styles: Record<BtnKind, string> = {
    ink: `background:${INK};background-image:linear-gradient(180deg,#2a2a30,#0d0d0f);color:#ffffff;border:1px solid ${INK};box-shadow:0 14px 26px -14px rgba(13,13,15,.75);`,
    white: `background:#ffffff;color:${INK};border:1px solid ${LINE};box-shadow:0 8px 18px -12px rgba(13,13,15,.45);`,
    orange: `background:${ORANGE};background-image:linear-gradient(160deg,#ff7a3d,#d93a0f);color:#ffffff;border:1px solid #d93a0f;box-shadow:0 14px 28px -12px rgba(242,82,29,.8);`,
    glass: `background:#1f1f24;color:#ffffff;border:1px solid #34343b;`,
  };
  return `<a class="wb-btn" href="${esc(href)}" target="_blank" style="${styles[kind]}display:inline-block;margin:0 8px 10px 0;padding:15px 26px;border-radius:999px;font-family:${FONT};font-size:14px;font-weight:700;line-height:1;text-decoration:none;letter-spacing:.1px;">${esc(text)}&nbsp;&nbsp;<span style="font-size:13px;">&#8599;</span></a>`;
}

/** Site "tag" pill: orange dot + label. */
const tag = (text: string, dark = false) =>
  `<span style="display:inline-block;padding:8px 15px;border-radius:999px;background:${dark ? "#1d1d21" : "#ffffff"};border:1px solid ${dark ? "#2e2e34" : LINE};box-shadow:0 6px 14px -10px rgba(13,13,15,.5);font-family:${FONT};font-size:12px;line-height:14px;font-weight:600;color:${dark ? "#ff8a5c" : EMBER};white-space:nowrap;"><span style="color:${ORANGE};">&#9679;</span>&nbsp;&nbsp;${esc(text)}</span>`;

const eyebrow = (text: string, color = NUM) =>
  `<p style="margin:0 0 16px;font-family:${FONT};font-size:11px;line-height:16px;font-weight:700;letter-spacing:2.2px;text-transform:uppercase;color:${color};">${esc(text)}</p>`;

const h2 = (html: string, color = INK) =>
  `<p class="wb-h2" style="margin:0 0 20px;font-family:${FONT};font-size:24px;line-height:30px;font-weight:600;letter-spacing:-.6px;color:${color};">${html}</p>`;

const chip = (text: string) =>
  `<span style="display:inline-block;margin:0 6px 8px 0;padding:9px 15px;border-radius:999px;background:${ORANGE_SOFT};border:1px solid #f9d6c8;font-family:${FONT};font-size:13px;line-height:16px;font-weight:700;color:${INK};"><span style="color:${ORANGE};">&#9679;</span>&nbsp;&nbsp;${esc(text)}</span>`;

/** The brand motif: a line of dots, one orange dot that went beyond. */
const dotRule = (dot = "#C9C9CF") => {
  const dots = Array.from({ length: 12 }, () => `<span style="display:inline-block;width:5px;height:5px;margin-right:6px;border-radius:5px;background:${dot};font-size:0;line-height:0;">&nbsp;</span>`).join("");
  return `<div style="font-size:0;line-height:0;">${dots}<span style="display:inline-block;width:9px;height:9px;margin-left:6px;border-radius:9px;background:${ORANGE};font-size:0;line-height:0;vertical-align:top;">&nbsp;</span></div>`;
};

/** FAQ-style numbered rows: 01 · label · value; stack on phones. */
function numbered(items: [string, string | null | undefined][], opts: { html?: boolean } = {}) {
  const list = items.filter(([, v]) => v);
  return T(
    list
      .map(([k, v], i) => {
        const line = `border-top:1px solid ${LINE};`;
        return `<tr>
        <td class="wb-n" width="38" valign="top" style="padding:15px 0;${line}font-family:${FONT};font-size:12px;line-height:21px;font-weight:600;color:${NUM};">${String(i + 1).padStart(2, "0")}</td>
        <td class="wb-k" valign="top" style="width:34%;padding:15px 12px 15px 0;${line}font-family:${FONT};font-size:13px;line-height:21px;color:${SLATE};">${esc(k)}</td>
        <td class="wb-v" valign="top" style="padding:15px 0;${line}font-family:${FONT};font-size:15px;line-height:21px;font-weight:700;color:${INK};word-break:break-word;">${opts.html ? v : esc(v!)}</td>
      </tr>`;
      })
      .join("") + `<tr><td colspan="3" style="border-top:1px solid ${LINE};font-size:0;line-height:0;">&nbsp;</td></tr>`,
  );
}

/** Three soft stat tiles; stack on phones. */
function tiles(items: [string, string][]) {
  const cells = items
    .map(
      ([k, v], i) => `<td class="wb-col" valign="top" width="${Math.floor(100 / items.length)}%" style="padding:${i < items.length - 1 ? "0 8px 0 0" : "0"};">
        ${T(`<tr><td style="padding:18px 18px 17px;background:${SOFT};border-radius:18px;border:1px solid ${LINE};">
          <p style="margin:0 0 8px;font-family:${FONT};font-size:10px;line-height:14px;font-weight:700;letter-spacing:1.8px;text-transform:uppercase;color:${NUM};">${esc(k)}</p>
          <p style="margin:0;font-family:${FONT};font-size:16px;line-height:21px;font-weight:700;letter-spacing:-.2px;color:${INK};">${esc(v)}</p>
        </td></tr>`)}
      </td>`,
    )
    .join("");
  return T(`<tr>${cells}</tr>`);
}

function quote(message: string) {
  return T(`<tr><td style="padding:22px 24px 24px;background:${SOFT};border-radius:20px;border:1px solid ${LINE};font-family:${FONT};font-size:15px;line-height:25px;color:${INK};">
    <span style="display:block;margin-bottom:6px;font-family:Georgia,serif;font-size:40px;line-height:26px;color:${ORANGE};">&ldquo;</span>${multiline(message)}
  </td></tr>`);
}

const wrapRow = (inner: string) => `<tr><td class="wb-gap" style="padding:0 0 12px;">${inner}</td></tr>`;

/** A white rounded card on the canvas, the site's default surface. */
const card = (inner: string, pad = "34px 36px") =>
  wrapRow(T(`<tr><td class="wb-x" style="padding:${pad};background:#ffffff;border-radius:28px;border:1px solid ${LINE};box-shadow:0 1px 2px rgba(13,13,15,.04),0 24px 48px -32px rgba(13,13,15,.35);">${inner}</td></tr>`));

/** Dark "card-dark" panel, like the Process and FAQ cards on the site. */
const darkCard = (inner: string, pad = "34px 36px") =>
  wrapRow(T(`<tr><td class="wb-x" style="padding:${pad};${DARK_BG}border-radius:28px;border:1px solid #1f1f24;box-shadow:0 30px 60px -34px rgba(0,0,0,.7);">${inner}</td></tr>`));

/** Dark glass navbar pill, as on the site header. */
function navbar(a: EmailAssets, right: string) {
  return wrapRow(
    T(`<tr><td style="padding:12px 14px 12px 22px;background:#16161a;background-image:linear-gradient(180deg,#26262c,#0d0d0f);border-radius:999px;border:1px solid #2a2a30;box-shadow:0 18px 40px -22px rgba(0,0,0,.6);">
      ${T(`<tr>
        <td valign="middle"><a href="${esc(siteConfig.url)}" target="_blank" style="text-decoration:none;"><img src="${a.logo}" width="150" alt="Works Beyond. From Idea to Impact" style="display:block;width:150px;max-width:100%;height:auto;border:0;outline:none;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;"></a></td>
        <td class="wb-hide-sm" valign="middle" align="right">${right}</td>
      </tr>`)}
    </td></tr>`),
  );
}

const refPill = (ref: string) =>
  `<span style="display:inline-block;padding:10px 16px;border-radius:999px;background:#ffffff;background-image:linear-gradient(180deg,#ffffff,#e9e9ed);font-family:${FONT};font-size:12px;line-height:12px;font-weight:700;letter-spacing:.4px;color:${INK};white-space:nowrap;">${esc(ref)}</span>`;

function hero(opts: { tag: string; title: string; intro: string; extra?: string }) {
  return wrapRow(
    T(`<tr><td class="wb-x wb-hero" style="padding:40px 40px 38px;${GLOW}border-radius:32px;border:1px solid ${LINE};box-shadow:0 1px 2px rgba(13,13,15,.04),0 30px 60px -36px rgba(13,13,15,.4);">
      ${tag(opts.tag)}
      ${space(26)}
      <h1 class="wb-h1" style="margin:0;font-family:${FONT};font-size:40px;line-height:44px;font-weight:600;letter-spacing:-1.6px;color:${INK};">${opts.title}</h1>
      <p style="margin:18px 0 0;font-family:${FONT};font-size:16px;line-height:26px;color:${SLATE};">${opts.intro}</p>
      ${opts.extra || ""}
      ${space(30)}
      ${dotRule()}
    </td></tr>`),
  );
}

/** Progress tracker: Received ●, Review, Conversation, Proposal (light). */
function tracker(active = 0) {
  const steps = ["Received", "Review", "Conversation", "Proposal"];
  const dot = (i: number) =>
    i <= active
      ? `<div style="width:24px;height:24px;margin:0 auto;border-radius:24px;background:${ORANGE};background-image:linear-gradient(160deg,#ff7a3d,#d93a0f);box-shadow:0 6px 14px -6px rgba(242,82,29,.8);text-align:center;font-family:${FONT};font-size:12px;line-height:24px;font-weight:800;color:#ffffff;">&#10003;</div>`
      : `<div style="width:16px;height:16px;margin:4px auto;border-radius:16px;border:2px solid #CFCFD5;background:#ffffff;font-size:0;line-height:0;">&nbsp;</div>`;
  const line = (on: boolean) => `<td valign="middle" style="padding:0 3px;"><div style="height:2px;line-height:2px;font-size:0;background:${on ? ORANGE : "#DCDCE1"};">&nbsp;</div></td>`;
  const dotsRow = steps.map((_, i) => `<td width="24" valign="middle" align="center">${dot(i)}</td>${i < steps.length - 1 ? line(i < active) : ""}`).join("");
  const labelsRow = steps
    .map(
      (s, i) =>
        `<td class="wb-track" width="25%" align="${i === 0 ? "left" : i === steps.length - 1 ? "right" : "center"}" style="padding-top:11px;font-family:${FONT};font-size:11px;line-height:14px;font-weight:700;letter-spacing:.4px;color:${i <= active ? EMBER : NUM};">${s}</td>`,
    )
    .join("");
  return `${space(28)}
    <div style="padding:20px 22px 16px;background:#ffffff;border-radius:20px;border:1px solid ${LINE};box-shadow:0 10px 24px -18px rgba(13,13,15,.35);">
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
  const nav = [["Work", "/work"], ["Services", "/services"], ["Process", "/process"], ["Studio", "/about"], ["Insights", "/insights"]]
    .map(([l, p]) => `<a href="${absoluteUrl(p)}" target="_blank" style="color:${MIST};text-decoration:none;">${l}</a>`)
    .join(`&nbsp;&nbsp;&middot;&nbsp;&nbsp;`);
  return `<tr><td>${T(`<tr><td class="wb-x" style="padding:38px 36px 30px;background:#0b0b0d;background-image:radial-gradient(90% 70% at 50% 120%,rgba(242,82,29,.38) 0%,rgba(242,82,29,.08) 45%,rgba(11,11,13,0) 70%),linear-gradient(180deg,#1a1a1e,#0b0b0d);border-radius:32px;">
    ${tag("Let's build what's next", true)}
    ${space(22)}
    <p class="wb-h2" style="margin:0;font-family:${FONT};font-size:28px;line-height:34px;font-weight:600;letter-spacing:-.8px;color:#ffffff;">From Idea to Impact<span style="color:${ORANGE};">.</span></p>
    <p style="margin:10px 0 24px;font-family:${FONT};font-size:13px;line-height:21px;color:${MIST};">Branding &middot; Websites &middot; Apps &middot; Software &middot; AI automation &middot; Video &middot; Marketing<br>One studio in ${esc(siteConfig.base.city)}, working with businesses across India and worldwide.</p>
    <p style="margin:0 0 8px;font-family:${FONT};font-size:14px;line-height:24px;font-weight:600;color:#ffffff;">${links.join(`<span class="wb-sep" style="color:#3A3A40;">&nbsp;&nbsp;|&nbsp;&nbsp;</span>`)}</p>
    <p style="margin:0 0 26px;font-family:${FONT};font-size:13px;line-height:22px;">${nav}</p>
    <p class="wb-wm" style="margin:0;font-family:${FONT};font-size:58px;line-height:56px;font-weight:700;letter-spacing:-3px;color:#ffffff;white-space:nowrap;">Works Beyond<span style="color:${ORANGE};">.</span></p>
    ${space(22)}
    ${hairline("rgba(255,255,255,.12)")}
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
<link href="https://fonts.googleapis.com/css2?family=Urbanist:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
  body{margin:0;padding:0;}
  img{-ms-interpolation-mode:bicubic;}
  a[x-apple-data-detectors]{color:inherit!important;text-decoration:none!important;}
  @media only screen and (max-width:620px){
    .wb-outer{padding:10px 8px 24px!important;}
    .wb-x{padding-left:22px!important;padding-right:22px!important;}
    .wb-hero{padding-top:30px!important;padding-bottom:30px!important;}
    .wb-gap{padding-bottom:10px!important;}
    .wb-h1{font-size:30px!important;line-height:34px!important;letter-spacing:-1px!important;}
    .wb-h2{font-size:21px!important;line-height:27px!important;}
    .wb-wm{font-size:40px!important;line-height:42px!important;letter-spacing:-2px!important;}
    .wb-col{display:block!important;width:100%!important;padding:0 0 8px 0!important;box-sizing:border-box;}
    .wb-n{display:none!important;}
    .wb-k,.wb-v{display:block!important;width:100%!important;}
    .wb-k{padding:13px 0 2px!important;}
    .wb-v{padding:0 0 13px!important;border-top:0!important;}
    .wb-btn{display:block!important;margin:0 0 10px!important;text-align:center!important;}
    .wb-hide-sm{display:none!important;}
    .wb-track{font-size:9px!important;letter-spacing:0!important;}
    .wb-sep{display:block!important;height:0!important;overflow:hidden!important;font-size:0!important;}
  }
</style>
</head>
<body style="margin:0;padding:0;background:${CANVAS};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
${preheader(opts.preheader)}
${T(`<tr><td class="wb-outer" align="center" style="padding:24px 12px 40px;">
  <!--[if mso]><table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
  ${T(opts.body, `style="width:100%;max-width:600px;margin:0 auto;"`)}
  <!--[if mso]></td></tr></table><![endif]-->
</td></tr>`, `style="background:${CANVAS};"`)}
</body>
</html>`;
}

/** Numbered steps on a dark panel, like the site's Process cards. */
function darkSteps(steps: [string, string, string][]) {
  return T(
    steps
      .map(
        ([n, t, d], i) => `<tr>
      <td width="64" valign="top" style="padding:${i ? "20px" : "0"} 0 0;">
        <p style="margin:0;font-family:${FONT};font-size:30px;line-height:30px;font-weight:600;letter-spacing:-1px;color:${i === 0 ? ORANGE : "#4A4A52"};">${n}</p>
      </td>
      <td valign="top" style="padding:${i ? "20px" : "0"} 0 ${i < steps.length - 1 ? "20px" : "0"};${i < steps.length - 1 ? "border-bottom:1px solid rgba(255,255,255,.09);" : ""}">
        <p style="margin:2px 0 0;font-family:${FONT};font-size:17px;line-height:22px;font-weight:700;color:#ffffff;">${t}</p>
        <p style="margin:7px 0 0;font-family:${FONT};font-size:14px;line-height:22px;color:${MIST};">${d}</p>
      </td>
    </tr>`,
      )
      .join(""),
  );
}

/* ── 1. Team lead alert ─────────────────────────────────────────────── */
export function teamEmail(e: Enquiry, meta: { ref: string; at: string }, a: EmailAssets = hostedAssets()) {
  const names = serviceNames(e);
  const first = firstName(e.name);
  const replySubject = `Re: your enquiry to Works Beyond (${meta.ref})`;
  const replyHref = `mailto:${e.email}?subject=${encodeURIComponent(replySubject)}&body=${encodeURIComponent(`Hi ${first},\n\nThank you for getting in touch with Works Beyond.\n\n`)}`;
  const phoneD = e.phone ? intlDigits(e.phone) : "";

  const actions = [
    button(replyHref, `Reply to ${first}`, "ink"),
    phoneD ? button(`tel:+${phoneD}`, "Call now", "white") : "",
    phoneD ? button(`https://wa.me/${phoneD}?text=${encodeURIComponent(`Hi ${first}, this is Works Beyond. Thank you for your enquiry (${meta.ref}).`)}`, "WhatsApp", "white") : "",
  ].join("");

  const subject = `New enquiry · ${e.name}${e.company ? ` (${e.company})` : ""} · ${names.join(", ")} [${meta.ref}]`;

  const html = shell({
    title: subject,
    preheader: `${e.name} · ${names.join(", ")}${e.budget ? ` · ${e.budget}` : ""} · prefers ${e.contactPref}.`,
    body: [
      navbar(a, refPill(meta.ref)),
      hero({
        tag: `New lead · ${meta.ref}`,
        title: `${esc(e.name)}<span style="color:${NUM};"> wants to talk about </span><span style="color:${EMBER};">${esc(names.join(", "))}</span><span style="color:${ORANGE};">.</span>`,
        intro: `${e.company ? `<strong style="color:${INK};">${esc(e.company)}</strong> &middot; ` : ""}Received ${esc(meta.at)} &middot; prefers <strong style="color:${INK};">${esc(e.contactPref)}</strong>`,
        extra: `${space(26)}${actions}`,
      }),
      card(
        `${eyebrow("Lead snapshot")}${tiles([
          ["Package", packageName(e)],
          ["Budget", e.budget || "Not specified"],
          ["Timeline", e.timeline || "Not specified"],
          ["Reply by", e.contactPref],
        ])}
        ${space(24)}
        ${eyebrow("Services requested")}<div>${names.map(chip).join("")}</div>`,
      ),
      card(
        `${eyebrow("Contact details")}${numbered(
          [
            ["Name", esc(e.name)],
            ["Email", `<a href="mailto:${esc(e.email)}" style="color:${INK};text-decoration:underline;">${esc(e.email)}</a>`],
            ["Phone / WhatsApp", e.phone ? `<a href="tel:+${phoneD}" style="color:${INK};text-decoration:underline;">${esc(e.phone)}</a>` : null],
            ["Business", e.company ? esc(e.company) : null],
            ["Preferred contact", esc(e.contactPref)],
            ["Lead source", esc(describeAttribution(e.attribution))],
            ["Reference", esc(meta.ref)],
            ["Received", esc(meta.at)],
          ],
          { html: true },
        )}`,
      ),
      card(`${eyebrow("Their message")}${quote(e.message)}`),
      darkCard(
        T(`<tr>
          <td width="48" valign="top"><div style="width:34px;height:34px;border-radius:34px;background:${ORANGE};background-image:linear-gradient(160deg,#ff7a3d,#d93a0f);text-align:center;font-family:${FONT};font-size:15px;line-height:34px;font-weight:800;color:#ffffff;">&#8617;</div></td>
          <td valign="top" style="font-family:${FONT};font-size:14px;line-height:22px;color:${MIST};">
            <strong style="color:#ffffff;">Reply straight from this email.</strong> It goes to ${esc(e.email)}. ${esc(first)} has already received a branded confirmation quoting <strong style="color:#ffffff;">${esc(meta.ref)}</strong>, so mention it when you reply.
          </td></tr>`),
        "24px 28px",
      ),
      footer(`Internal notification from the enquiry form on ${esc(host)}. The sender gave consent to be contacted about this enquiry.`),
    ].join(""),
  });

  const text = [
    `NEW LEAD · ${meta.ref}`,
    `Received ${meta.at}`,
    ``,
    `Name: ${e.name}`,
    `Email: ${e.email}`,
    e.phone ? `Phone / WhatsApp: ${e.phone}` : null,
    e.company ? `Business: ${e.company}` : null,
    `Preferred contact: ${e.contactPref}`,
    `Lead source: ${describeAttribution(e.attribution)}`,
    ``,
    `Services: ${names.join(", ")}`,
    `Package: ${packageName(e)}`,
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
      ? `by email at <strong style="color:#ffffff;">${esc(e.email)}</strong>`
      : e.contactPref === "Phone call"
        ? `with a call${e.phone ? ` on <strong style="color:#ffffff;">${esc(e.phone)}</strong>` : ""}`
        : `on WhatsApp${e.phone ? ` at <strong style="color:#ffffff;">${esc(e.phone)}</strong>` : ""}`;
  const excerpt = e.message.length > 700 ? `${e.message.slice(0, 700).trimEnd()}…` : e.message;

  const steps: [string, string, string][] = [
    ["01", "We read your brief", "Your enquiry goes to the people who would actually do the work, not a sales queue."],
    ["02", "We get in touch", `We'll contact you ${how} to talk through your goals, audience, scope and timing.`],
    ["03", "You get a clear plan", "Honest recommendations and a proposal you can compare. If we're not the right fit, we'll tell you and point you somewhere better."],
  ];

  const svcChip = (s: (typeof services)[number]) =>
    `<a href="${absoluteUrl(`/services/${s.slug}`)}" target="_blank" style="display:inline-block;margin:0 6px 8px 0;padding:10px 16px;background:#ffffff;border:1px solid ${LINE};border-radius:999px;box-shadow:0 6px 14px -10px rgba(13,13,15,.4);font-family:${FONT};font-size:13px;line-height:16px;font-weight:700;color:${INK};text-decoration:none;"><span style="color:${ORANGE};">&#9679;</span>&nbsp;&nbsp;${esc(s.name)}</a>`;

  const { email, phone } = siteConfig.contact;
  const wa = whatsappHref(`Hi Works Beyond, about my enquiry ${meta.ref}`);
  const subject = `We've received your enquiry | Works Beyond (${meta.ref})`;

  const html = shell({
    title: subject,
    preheader: `Thank you, ${first}. Your enquiry ${meta.ref} is with our team. Here's what happens next.`,
    body: [
      navbar(a, refPill(meta.ref)),
      hero({
        tag: "Enquiry received",
        title: `Thank you, ${esc(first)}.<br>Your idea is in <span style="color:${EMBER};">good hands</span><span style="color:${ORANGE};">.</span>`,
        intro: `We've received your project enquiry and our team will review it personally. Keep this email for your records and quote <strong style="color:${INK};">${esc(meta.ref)}</strong> if you contact us about it.`,
        extra: tracker(0),
      }),
      card(
        `${eyebrow("Your request")}<div style="margin-bottom:8px;">${names.map(chip).join("")}</div>
        ${space(8)}
        ${tiles([
          ["Budget", e.budget || "To discuss"],
          ["Timeline", e.timeline || "To discuss"],
          ["We'll reply by", e.contactPref],
        ])}
        ${space(20)}
        ${numbered([
          ["Reference", meta.ref],
          ["Submitted", meta.at],
          ["Business", e.company || null],
        ])}
        ${space(20)}
        ${quote(excerpt)}`,
      ),
      darkCard(`${eyebrow("What happens next", "#8d8d94")}${h2(`Three simple steps<span style="color:${ORANGE};">.</span>`, "#ffffff")}${darkSteps(steps)}`),
      card(
        `${eyebrow("One studio, every discipline")}
        ${h2(`Strategy, design, engineering, video and marketing, <span style="color:${EMBER};">under one roof</span><span style="color:${ORANGE};">.</span>`)}
        <div>${services.map(svcChip).join("")}</div>
        ${space(14)}
        ${button(absoluteUrl("/work"), "See our work", "ink")}${button(absoluteUrl("/process"), "How we work", "white")}`,
      ),
      card(
        `${eyebrow("Need to add something?")}
        <p style="margin:0 0 16px;font-family:${FONT};font-size:15px;line-height:24px;color:${SLATE};">Just reply to this email with files, links or extra details. It comes straight to our team. Prefer to talk?</p>
        ${numbered(
          [
            ["Email", email ? `<a href="mailto:${esc(email)}?subject=${encodeURIComponent(`Enquiry ${meta.ref}`)}" style="color:${INK};text-decoration:underline;">${esc(email)}</a>` : null],
            ["Phone", phone ? `<a href="tel:+${digits(phone)}" style="color:${INK};text-decoration:underline;">${esc(phone)}</a>` : null],
            ["WhatsApp", wa ? `<a href="${esc(wa)}" style="color:${INK};text-decoration:underline;">Message us on WhatsApp</a>` : null],
          ],
          { html: true },
        )}
        ${space(26)}
        ${T(`<tr>
          <td width="60" valign="middle"><div style="width:48px;height:48px;border-radius:16px;background:${SOFT};border:1px solid ${LINE};"><img src="${a.mark}" width="36" height="36" alt="" style="display:block;width:36px;height:36px;margin:6px;border:0;"></div></td>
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
    `01 We read your brief. It goes to the people who would do the work.`,
    `02 We get in touch (${e.contactPref}) to talk through goals, scope and timing.`,
    `03 You get a clear plan: honest recommendations and a proposal.`,
    ``,
    `Need to add something? Just reply to this email.`,
    email ? `Email: ${email}` : null,
    phone ? `Phone / WhatsApp: ${phone}` : null,
    ``,
    `Warm regards,`,
    `The Works Beyond team. From Idea to Impact. ${siteConfig.url}`,
  ]
    .filter((l) => l !== null)
    .join("\n");

  return { subject, html, text };
}
