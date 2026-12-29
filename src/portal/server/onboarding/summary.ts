import "server-only";
import { db } from "../db";
import { escapeHtml } from "../documents/markup";
import { queueEmail } from "../email/send";
import { clientRecipients } from "../notify";
import { documentHtml } from "../pdf/layout";
import { renderPdf } from "../pdf/render";
import { putFile } from "../storage";
import { FORMS, formFor } from "./forms";

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(d);
const fmtTime = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long", timeStyle: "short" }).format(d);
const fileSafe = (s: string) => s.replace(/[^A-Za-z0-9 _-]+/g, "").replace(/\s+/g, "-").slice(0, 80) || "onboarding";

/** The answers of one verified form as print HTML: grouped by step, unanswered questions marked. */
function bodyHtml(service: string, answers: Record<string, string | string[]>, files: string[], signed: { name: string | null; at: Date | null }, reviewedAt: Date | null) {
  const def = formFor(service) ?? FORMS[0]!;
  let html = "";
  let open = false;
  for (const q of def.questions) {
    if (q.section || !open) { if (open) html += "</table>"; html += `<h2>${escapeHtml(q.section ?? def.title)}</h2><table>`; open = true; }
    let v: string;
    if (q.type === "files") v = files.length ? files.map(escapeHtml).join("<br>") : "";
    else { const a = answers[q.key]; v = Array.isArray(a) ? a.map(escapeHtml).join(", ") : a ? escapeHtml(q.type === "date" ? fmtDate(new Date(a)) : a) : ""; }
    html += `<tr><th>${escapeHtml(q.label)}</th><td>${v ? v.replace(/\n/g, "<br>") : '<span class="none">Not answered</span>'}</td></tr>`;
  }
  if (open) html += "</table>";
  html += `<h2>Confirmation</h2><p>Signed electronically by <strong>${escapeHtml(signed.name ?? "the client")}</strong>${signed.at ? ` on ${escapeHtml(fmtTime(signed.at))} (India time)` : ""}, by typing their full name and confirming that these details are correct.${reviewedAt ? ` Verified by Works Beyond on ${escapeHtml(fmtDate(reviewedAt))}.` : ""}</p>`;
  html += `<p class="none">Keep this copy for your records. If anything has changed, reply to the email or message us on WhatsApp and we will update it.</p>`;
  return html;
}

const CSS = `table{width:100%;border-collapse:collapse;margin:0 0 4mm;}th,td{text-align:left;vertical-align:top;padding:2.2mm 0;border-bottom:1px solid #ececef;font-size:10pt;}th{width:38%;padding-right:5mm;color:#5b5b66;font-weight:600;}td{overflow-wrap:anywhere;}.none{color:#8a8a94;}`;

/**
 * Job: once the owner verifies a form, render a PDF copy of the answers, keep it with the form, and
 * email it to the person who signed it (or the client's contacts). Runs once per verified version:
 * a form reopened or changed meanwhile is skipped, and the email is deduplicated.
 */
export async function sendOnboardingSummary(formId: string, version: number) {
  const f = await db.onboardingForm.findUnique({
    where: { id: formId },
    include: { client: { select: { id: true, companyName: true, reference: true } }, files: { include: { file: { select: { filename: true } } } } },
  });
  if (!f || f.status !== "REVIEWED" || f.version !== version) return;
  const def = formFor(f.service);
  if (!def) return;
  const filename = `${fileSafe(`${f.client.companyName} ${def.title}`)}.pdf`;
  let fileId = f.summaryFileId;
  if (!fileId) {
    const html = documentHtml({
      typeLabel: "Onboarding details",
      title: def.title,
      reference: f.client.reference,
      meta: [["Client", f.client.companyName], ["Reference", f.client.reference], ["Signed by", f.submittedByName ?? "Client"], ["Verified", f.reviewedAt ? fmtDate(f.reviewedAt) : fmtDate(new Date())]],
      bodyHtml: bodyHtml(f.service, (f.answers ?? {}) as Record<string, string | string[]>, f.files.map((x) => x.file.filename), { name: f.submittedByName, at: f.submittedAt }, f.reviewedAt),
      extraCss: CSS,
    });
    const pdf = await renderPdf(html, { title: `${def.title}, ${f.client.companyName}`, subject: `Onboarding details ${f.client.reference}`, keywords: [f.client.reference, "Works Beyond"], footer: `Works Beyond · ${f.client.reference} · Confidential` });
    fileId = await db.$transaction(async (tx) => {
      const cur = await tx.onboardingForm.findUnique({ where: { id: formId }, select: { version: true, summaryFileId: true } });
      if (!cur || cur.version !== version) return null;
      if (cur.summaryFileId) return cur.summaryFileId;
      const file = await putFile(tx, { bytes: pdf.bytes, filename, contentType: "application/pdf", clientId: f.clientId, prefix: `onboarding/${formId}` });
      await tx.onboardingForm.update({ where: { id: formId }, data: { summaryFileId: file.id } });
      return file.id;
    });
    if (!fileId) return;
  }
  const id = fileId;
  await db.$transaction(async (tx) => {
    // The person who signed, when we know them and they are still a contact; otherwise every contact.
    const signer = f.submittedById?.startsWith("contact:")
      ? await tx.clientContact.findFirst({ where: { id: f.submittedById.slice(8), clientId: f.clientId, status: { not: "DISABLED" } }, select: { id: true, name: true, email: true } })
      : null;
    const to = signer ? [signer] : await clientRecipients(tx, f.clientId);
    for (const c of to) {
      await queueEmail(tx, {
        template: "portal.notice", to: c.email, clientId: f.clientId, dedupeKey: `onboarding-summary:${formId}:${version}:${c.id}`,
        attach: [{ fileId: id, name: filename }],
        data: {
          name: c.name, subject: `Your details are verified: ${def.title}`, heading: "Your details are verified",
          intro: `thank you for filling in ${def.title.toLowerCase()}. We have checked your answers, and a PDF copy is attached for your records. We will be in touch about the next step.`,
          rows: [["Form", def.title], ["Signed by", f.submittedByName ?? c.name], ["Verified", f.reviewedAt ? fmtDate(f.reviewedAt) : fmtDate(new Date())]],
          cta: "Message us on WhatsApp", url: null,
        },
      });
    }
  });
}
