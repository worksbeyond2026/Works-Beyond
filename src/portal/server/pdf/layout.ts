import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { escapeHtml } from "../documents/markup";
import { company } from "../company";

/**
 * The branded A4 document shell shared by every document type. Fonts and the logo are inlined
 * (data: URLs) so rendering never touches the network.
 */
let cache: { fonts: string; logo: string } | null = null;

// Fixed paths (not computed) so the build traces exactly these three files.
const read = {
  latin: () => readFileSync(path.join(process.cwd(), "src/portal/server/pdf/fonts/urbanist-latin.woff2")),
  latinExt: () => readFileSync(path.join(process.cwd(), "src/portal/server/pdf/fonts/urbanist-latin-ext.woff2")),
  logo: () => readFileSync(path.join(process.cwd(), "public/portal-assets/brand/logo-primary-dark.svg")),
};

function assets() {
  if (!cache) {
    const font = (b: Buffer) => `data:font/woff2;base64,${b.toString("base64")}`;
    cache = {
      fonts: `
        @font-face{font-family:Urbanist;font-weight:100 900;src:url(${font(read.latin())}) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD;}
        @font-face{font-family:Urbanist;font-weight:100 900;src:url(${font(read.latinExt())}) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1E00-1EFF,U+20A0-20C4,U+2113,U+2C60-2C7F,U+A720-A7FF;}`,
      logo: `data:image/svg+xml;base64,${read.logo().toString("base64")}`,
    };
  }
  return cache;
}

export type DocShell = { typeLabel: string; title: string; reference: string; meta: [string, string][]; bodyHtml: string; draft?: boolean; /** Trusted, server built CSS only. */ extraCss?: string };

export function documentHtml(d: DocShell) {
  const a = assets();
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(d.title)}</title><style>
${a.fonts}
@page{size:A4;margin:16mm 0 18mm;}
@page:first{margin-top:0;}
*{box-sizing:border-box;}
html,body{margin:0;padding:0;}
body{font-family:Urbanist,"Noto Sans","Segoe UI",Arial,sans-serif;color:#1b1b1f;font-size:10.5pt;line-height:1.6;-webkit-print-color-adjust:exact;print-color-adjust:exact;}
.wrap{padding-left:18mm;padding-right:18mm;}
.band{margin:0;padding:13mm 18mm 8mm;background:#0d0d0f;color:#fff;position:relative;overflow:hidden;}
.band:after{content:"";position:absolute;right:-30mm;top:-40mm;width:110mm;height:110mm;border-radius:50%;background:radial-gradient(closest-side,rgba(242,82,29,.38),rgba(242,82,29,0));}
.brand{display:flex;justify-content:space-between;align-items:flex-start;position:relative;z-index:1;}
.brand img{height:13mm;}
.brand .contact{text-align:right;font-size:8pt;line-height:1.5;color:#c9c9cf;}
.eyebrow{margin:9mm 0 0;font-size:7.5pt;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#f2521d;position:relative;z-index:1;}
.title{margin:2mm 0 0;font-size:24pt;line-height:1.08;font-weight:650;letter-spacing:-.02em;position:relative;z-index:1;overflow-wrap:anywhere;}
.meta{display:grid;grid-template-columns:repeat(4,1fr);gap:4mm;margin:7mm 0 0;padding:4.5mm 0 0;border-top:1px solid rgba(255,255,255,.14);position:relative;z-index:1;}
.meta dt{font-size:7pt;letter-spacing:.12em;text-transform:uppercase;color:#a3a3aa;}
.meta dd{margin:1mm 0 0;font-size:9.5pt;font-weight:600;overflow-wrap:anywhere;}
.draft{position:fixed;top:45%;left:0;right:0;text-align:center;font-size:72pt;font-weight:800;color:rgba(242,82,29,.07);transform:rotate(-24deg);letter-spacing:.1em;}
main{padding-top:9mm;}
h1{display:none;}
h2{font-size:13pt;font-weight:700;margin:7mm 0 2.5mm;padding-bottom:1.6mm;border-bottom:1.5px solid #f2521d;letter-spacing:-.01em;break-after:avoid;}
h3{font-size:11pt;font-weight:700;margin:5mm 0 1.5mm;break-after:avoid;}
p{margin:0 0 3mm;orphans:3;widows:3;}
ul{margin:0 0 3.5mm;padding-left:5mm;}
li{margin:0 0 1.2mm;padding-left:1mm;}
li::marker{color:#f2521d;}
strong{font-weight:700;color:#0d0d0f;}
table{width:100%;border-collapse:collapse;margin:1mm 0 4.5mm;font-size:9.5pt;page-break-inside:auto;}
thead{display:table-header-group;}
tr{break-inside:avoid;}
th{text-align:left;font-size:7.5pt;letter-spacing:.1em;text-transform:uppercase;color:#606067;background:#f4f4f6;padding:2.4mm 3mm;border-bottom:1px solid #e4e4e8;}
td{padding:2.4mm 3mm;border-bottom:1px solid #ececef;vertical-align:top;overflow-wrap:anywhere;}
th,td:not(:first-child){white-space:nowrap;overflow-wrap:normal;}
table:has(tbody > tr:nth-child(-n+8):last-child){break-inside:avoid;}
td:first-child{font-weight:600;color:#0d0d0f;}
.page-break{break-after:page;}
.end{margin-top:8mm;break-inside:avoid;padding-top:4mm;border-top:1px solid #ececef;font-size:8pt;color:#8a8a92;}
${d.extraCss ?? ""}
</style></head><body>
${d.draft ? '<div class="draft">DRAFT</div>' : ""}
<header class="band">
  <div class="brand"><img src="${a.logo}" alt="Works Beyond"><div class="contact">${escapeHtml(company.website)}<br>${escapeHtml(company.email)}<br>${escapeHtml(company.phone)}</div></div>
  <p class="eyebrow">${escapeHtml(d.typeLabel)}</p>
  <div class="title">${escapeHtml(d.title)}</div>
  <dl class="meta">${d.meta.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join("")}</dl>
</header>
<main class="wrap">${d.bodyHtml}<p class="end">${escapeHtml(company.name)} · ${escapeHtml(company.tagline)} · Reference ${escapeHtml(d.reference)}</p></main>
</body></html>`;
}
