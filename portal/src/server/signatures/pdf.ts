import "server-only";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { db } from "../db";
import { env } from "../env";
import { company } from "../company";
import { escapeHtml } from "../documents/markup";
import { documentTypeLabel, type DocumentTypeValue } from "../documents/types";
import { readFile, IntegrityError } from "../storage";
import { strokesToSvg, typedStyles, type Stroke } from "./shared";

// Fixed paths, so the build ships exactly these files with the server function.
const fontFiles: Record<string, () => Buffer> = {
  delafield: () => readFileSync(path.join(process.cwd(), "public/portal-assets/fonts/signature/mrs-saint-delafield-latin-400-normal.woff2")),
  allison: () => readFileSync(path.join(process.cwd(), "public/portal-assets/fonts/signature/allison-latin-400-normal.woff2")),
  muellerhoff: () => readFileSync(path.join(process.cwd(), "public/portal-assets/fonts/signature/herr-von-muellerhoff-latin-400-normal.woff2")),
  nautigal: () => readFileSync(path.join(process.cwd(), "public/portal-assets/fonts/signature/the-nautigal-latin-400-normal.woff2")),
};
const fontCache = new Map<string, string>();
function fontFace(key: string) {
  const st = typedStyles.find((s) => s.key === key)!;
  if (!fontCache.has(key)) fontCache.set(key, fontFiles[key]!().toString("base64"));
  // No fallback family: if the font failed, the render would fail visibly rather than change the signature.
  return `@font-face{font-family:"${st.family}";src:url(data:font/woff2;base64,${fontCache.get(key)}) format("woff2");font-display:block;}`;
}

const ist = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "medium" }).format(d) + " IST";
const dateOnly = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(d);
const methodLabel = { TYPED: "Typed signature", DRAWN: "Drawn signature", UPLOADED: "Uploaded signature image" } as const;

export async function buildSignedPdf(requestId: string) {
  const r = await db.signatureRequest.findUniqueOrThrow({
    where: { id: requestId },
    include: {
      document: { select: { reference: true, title: true, type: true, client: { select: { companyName: true } } } },
      documentVersion: { select: { version: true, fileId: true } },
      signatories: { orderBy: { sortOrder: "asc" }, include: { record: true } },
    },
  });
  if (!r.documentVersion.fileId) throw new Error("the signed document has no PDF");
  const original = await readFile(r.documentVersion.fileId);
  if (!original) throw new Error("the original PDF is missing");
  const { sha256 } = await import("../storage");
  if (sha256(original.bytes) !== r.documentSha256) throw new IntegrityError("the original PDF does not match the hash fixed at request time");

  const typeLabel = documentTypeLabel[r.document.type as DocumentTypeValue] ?? "Document";
  const verifyUrl = `${env.PORTAL_URL}/verify/${r.verificationCode}`;
  const events = await db.auditLog.findMany({ where: { entityType: "SignatureRequest", entityId: requestId }, orderBy: { at: "asc" }, select: { at: true, action: true, details: true } });
  const usedFonts = new Set<string>();

  const blocks: string[] = [];
  for (const s of r.signatories) {
    const rec = s.record;
    if (!rec) throw new Error("a signatory has no signature record");
    let mark = "";
    if (rec.method === "TYPED") {
      const st = typedStyles.find((x) => x.key === rec.typedStyle)!;
      usedFonts.add(st.key);
      const size = Math.max(20, Math.min(34, 34 - Math.max(0, rec.legalName.length - 16) * 0.7)) * st.scale;
      mark = `<div class="typed" style="font-family:'${st.family}';font-size:${size.toFixed(1)}pt">${escapeHtml(rec.legalName)}</div>`;
    } else if (rec.method === "DRAWN") {
      mark = `<div class="drawn">${strokesToSvg(rec.strokes as unknown as Stroke[])}</div>`;
    } else {
      const img = await readFile(rec.imageFileId!);
      if (!img) throw new Error("a signature image is missing");
      mark = `<img class="upload" alt="" src="data:image/png;base64,${Buffer.from(img.bytes).toString("base64")}">`;
    }
    blocks.push(`<section class="sig">
      <div class="mark">${mark}</div>
      <div class="who"><strong>${escapeHtml(rec.legalName)}</strong>${rec.designation ? `, ${escapeHtml(rec.designation)}` : ""}<br>${s.kind === "CLIENT" ? escapeHtml(r.document.client.companyName) : escapeHtml(company.name)}</div>
      <table><tbody>
        <tr><td>Signed at</td><td>${escapeHtml(ist(rec.signedAt))} (server time)</td></tr>
        ${rec.effectiveDate ? `<tr><td>Effective date chosen</td><td>${escapeHtml(dateOnly(rec.effectiveDate))}</td></tr>` : ""}
        <tr><td>Method</td><td>${methodLabel[rec.method]}</td></tr>
        <tr><td>Email</td><td>${escapeHtml(rec.verifiedEmail)}${rec.emailVerifiedAt ? ", verified with a one time code" : ", signed in account"}</td></tr>
        <tr><td>Consent</td><td>Agreed, wording version ${escapeHtml(rec.consentVersion)}</td></tr>
        ${rec.ip ? `<tr><td>IP address</td><td>${escapeHtml(rec.ip)}</td></tr>` : ""}
      </tbody></table>
    </section>`);
  }
  const consent = r.signatories[0]?.record?.consentText ?? "";
  const eventLabel: Record<string, string> = { "signature.requested": "Sent for signature", "signature.viewed": "Opened", "signature.code.sent": "Verification code emailed", "signature.signed": "Signed", "signature.completed": "All signatures collected" };
  const timeline = events.filter((e) => eventLabel[e.action]).map((e) => {
    const d = (e.details ?? {}) as { signer?: string };
    return `<tr><td>${escapeHtml(ist(e.at))}</td><td>${eventLabel[e.action]}${d.signer ? `: ${escapeHtml(d.signer)}` : ""}</td></tr>`;
  }).join("");

  const pageCount = (await PDFDocument.load(original.bytes)).getPageCount();
  const body = `
    <h2>Signatures</h2>
    <div class="sigs">${blocks.join("")}</div>
    <h2>Document</h2>
    <table><tbody>
      <tr><td>Document</td><td>${escapeHtml(r.document.title)}</td></tr>
      <tr><td>Reference</td><td>${escapeHtml(r.document.reference)}, version ${r.documentVersion.version}</td></tr>
      <tr><td>Pages signed</td><td>${pageCount} page${pageCount === 1 ? "" : "s"}, before this certificate</td></tr>
      <tr><td>SHA-256 of the signed document</td><td class="mono">${r.documentSha256}</td></tr>
    </tbody></table>
    <h2>Consent each signer agreed to</h2>
    <p>${escapeHtml(consent)}</p>
    <h2>Activity</h2>
    <table><thead><tr><th>Time</th><th>Event</th></tr></thead><tbody>${timeline}</tbody></table>
    <h2>Check this document</h2>
    <p>Open <strong>${escapeHtml(verifyUrl)}</strong> to confirm this record exists and to check that a copy of this PDF is unchanged. The check page shows no names or contents.</p>
    <p class="note">These are electronic signatures captured and recorded by the Works Beyond client portal. They are not certificate based digital signatures or Aadhaar eSign.</p>`;

  const { documentHtml } = await import("../pdf/layout");
  const { renderPdf } = await import("../pdf/render");
  const html = documentHtml({
    typeLabel: "Signature certificate",
    title: r.document.title,
    reference: r.reference,
    meta: [["Request", r.reference], ["Document", `${r.document.reference} v${r.documentVersion.version}`], ["Client", r.document.client.companyName], ["Completed", r.completedAt ? ist(r.completedAt) : ""]],
    bodyHtml: body,
    extraCss: `${[...usedFonts].map(fontFace).join("")}
      .sigs{display:grid;grid-template-columns:1fr 1fr;gap:6mm;margin-bottom:4mm;}
      .sig{break-inside:avoid;border:1px solid #e4e4e8;border-radius:3mm;padding:5mm;}
      .sig table{margin:0;font-size:8pt;} .sig td{padding:1.2mm 0;border-bottom:none;} .sig td:first-child{width:28mm;color:#606067;font-weight:500;}
      .sig td:not(:first-child){white-space:normal;}
      .mark{height:22mm;display:flex;align-items:flex-end;border-bottom:1px solid #1b1b1f;margin-bottom:3mm;padding-bottom:1mm;overflow:hidden;}
      .typed{color:#14143c;line-height:1.1;white-space:nowrap;}
      .drawn svg{height:20mm;width:auto;max-width:100%;display:block;}
      .upload{max-height:20mm;max-width:100%;display:block;}
      .who{font-size:9pt;margin-bottom:2mm;}
      .mono{font-family:Consolas,monospace;font-size:8pt;white-space:normal !important;overflow-wrap:anywhere !important;}
      .note{font-size:8.5pt;color:#606067;}`,
  });
  const cert = await renderPdf(html, { title: `${r.document.title} (signature certificate)`, subject: `Signature certificate ${r.reference}`, keywords: [r.reference, r.document.reference, "Works Beyond"], footer: `Works Beyond · ${r.reference} · Signature certificate` });

  // Merge: the original pages untouched except a small verification line, then the certificate.
  const out = await PDFDocument.create();
  const src = await PDFDocument.load(original.bytes);
  const certDoc = await PDFDocument.load(cert.bytes);
  const helv = await out.embedFont(StandardFonts.Helvetica);
  const stamp = `Signed electronically · ${r.reference} · verify at ${verifyUrl}`;
  for (const page of await out.copyPages(src, src.getPageIndices())) {
    out.addPage(page);
    const { width } = page.getSize();
    const size = 6;
    const w = helv.widthOfTextAtSize(stamp, size);
    page.drawText(stamp, { x: Math.max(20, (width - w) / 2), y: 6, size, font: helv, color: rgb(0.45, 0.45, 0.5) });
  }
  for (const page of await out.copyPages(certDoc, certDoc.getPageIndices())) out.addPage(page);
  out.setTitle(`${r.document.title} (signed)`);
  out.setSubject(`${typeLabel} ${r.document.reference}, signed under ${r.reference}`);
  out.setKeywords([r.reference, r.document.reference, "electronically signed"]);
  out.setProducer("Works Beyond client portal");
  out.setCreator("Works Beyond");
  const bytes = await out.save();
  return { bytes, pages: out.getPageCount() };
}
