import { formatMoney } from "../money";
import { formatPercent, formatQuantity } from "../offers/pricing";
import { invoiceKindLabel, type InvoiceSnapshot } from "./types";

export const fmtDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${ymd.slice(0, 10)}T00:00:00Z`));
const m = (minor: string | bigint, currency: string) => formatMoney(BigInt(minor), currency)!;
const prose = (s: string) => s.trim().replace(/\r\n?/g, "\n").replace(/^#+\s*/gm, "").replace(/\[\[page-break\]\]/g, "");
const cell = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\|/g, "/").replace(/\*\*/g, "").trim();

/** Tax invoice when GST is charged, otherwise a plain invoice. */
export const invoiceHeading = (s: Pick<InvoiceSnapshot, "taxMode">) => (s.taxMode === "NONE" ? "Invoice" : "Tax invoice");

/**
 * The client facing invoice text (document markup, escaped when rendered). The same text feeds the
 * portal view and the PDF, so both always show the same numbers.
 */
export function invoiceMarkup(s: InvoiceSnapshot) {
  const c = s.currency;
  const out: string[] = [];
  out.push(`${invoiceKindLabel[s.kind]} invoice for **${s.client.companyName}**${s.client.contactName ? ` (attention: ${s.client.contactName})` : ""}. Please pay **${m(s.totals.totalMinor, c)}** by **${fmtDate(s.dueDate)}**.`, "");

  out.push("## Details", "", "| Item | Detail |", "| --- | --- |",
    `| Document | ${invoiceHeading(s)} |`,
    `| Invoice number | ${s.number} |`,
    `| Invoice date | ${fmtDate(s.issueDate)} |`,
    `| Due date | ${fmtDate(s.dueDate)} |`,
    `| Billed to | ${cell(s.client.companyName)} (${s.client.reference}) |`,
    ...(s.client.address ? [`| Billing address | ${cell(s.client.address)} |`] : []),
    ...(s.client.gstin ? [`| Client GSTIN | ${s.client.gstin} |`] : []),
    ...(s.taxMode !== "NONE" && s.client.state ? [`| Place of supply | ${cell(s.client.state)} |`] : []),
    ...(s.project ? [`| Project | ${cell(s.project.name)} (${s.project.reference}) |`] : []),
    ...(s.quotation ? [`| Quotation | ${s.quotation.reference}, ${cell(s.quotation.title)} |`] : []),
    ...(s.company.gstin ? [`| Our GSTIN | ${s.company.gstin}${s.company.legalName ? `, ${cell(s.company.legalName)}` : ""} |`] : s.company.legalName ? [`| Issued by | ${cell(s.company.legalName)} |`] : []),
    "");

  const showDiscount = s.lines.some((l) => l.discountBps > 0);
  const showSac = s.lines.some((l) => l.sacCode);
  out.push("## Services", "",
    `| Item |${showSac ? " SAC |" : ""} Qty | Rate |${showDiscount ? " Discount |" : ""} Amount |`,
    `| --- |${showSac ? " --- |" : ""} --- | --- |${showDiscount ? " --- |" : ""} --- |`,
    ...s.lines.map((l) => `| **${cell(l.name)}**${l.description ? ` ${cell(l.description)}` : ""} |${showSac ? ` ${l.sacCode ?? ""} |` : ""} ${formatQuantity(l.quantityMilli)} | ${m(l.unitMinor, c)} |${showDiscount ? ` ${l.discountBps ? `${formatPercent(l.discountBps)}%` : ""} |` : ""} ${m(l.totalMinor, c)} |`),
    "");

  const t = s.totals;
  out.push("| Summary | Amount |", "| --- | --- |", `| Subtotal | ${m(t.subtotalMinor, c)} |`);
  if (BigInt(t.discountMinor) > 0n) out.push(`| Discount | minus ${m(t.discountMinor, c)} |`);
  if (t.tax.length) out.push(`| Taxable value | ${m(t.taxableMinor, c)} |`);
  for (const x of t.tax) out.push(`| ${x.label} at ${formatPercent(x.rateBps)}% | ${m(x.amountMinor, c)} |`);
  out.push(`| **Total due** | **${m(t.totalMinor, c)}** |`, "");

  const p = s.payment;
  out.push("## How to pay", "");
  const ways: string[] = [];
  if (p.razorpay) ways.push("- **Online:** open the secure link we send you for this invoice and choose Pay online (cards, UPI, net banking and wallets through Razorpay).");
  if (p.manual) {
    if (p.upiId) ways.push(`- **UPI:** ${p.upiId}`);
    if (p.bank && (p.bank.accountNumber || p.bank.bankName)) {
      ways.push(`- **Bank transfer:** ${[p.bank.accountName && `account name ${p.bank.accountName}`, p.bank.bankName, p.bank.accountNumber && `account ${p.bank.accountNumber}`, p.bank.ifsc && `IFSC ${p.bank.ifsc}`].filter(Boolean).join(", ")}`);
    }
    ways.push("- After paying by UPI, bank transfer or cheque, tell us through the invoice link, on WhatsApp or by email with the amount and the transaction reference, so we can match it.");
  }
  out.push(...ways, "");
  if (p.manual && p.instructions?.trim()) out.push(prose(p.instructions), "");
  out.push(`Please quote **${s.number}** with your payment.`, "");
  if (s.paymentTerms?.trim()) out.push("## Payment terms", "", prose(s.paymentTerms), "");
  if (s.notes?.trim()) out.push("## Notes", "", prose(s.notes), "");
  out.push(`Questions about this invoice? Write to ${s.company.email} or call ${s.company.phone}.`);
  return out.join("\n");
}

export function receiptMarkup(r: {
  number: string; date: string; currency: string; companyName: string; clientReference: string; invoiceNumber: string; invoiceTitle: string;
  project: { name: string; reference: string } | null; amountMinor: bigint; method: string; reference: string | null; paidOn: string;
  invoiceTotalMinor: bigint; balanceAfterMinor: bigint; legalName: string | null; gstin: string | null;
}) {
  const c = r.currency;
  return [
    `Received with thanks from **${r.companyName}** the sum of **${m(r.amountMinor, c)}** against invoice **${r.invoiceNumber}**.`, "",
    "## Payment", "", "| Item | Detail |", "| --- | --- |",
    `| Receipt number | ${r.number} |`,
    `| Receipt date | ${fmtDate(r.date)} |`,
    `| Received from | ${cell(r.companyName)} (${r.clientReference}) |`,
    `| Invoice | ${r.invoiceNumber}, ${cell(r.invoiceTitle)} |`,
    ...(r.project ? [`| Project | ${cell(r.project.name)} (${r.project.reference}) |`] : []),
    `| Amount received | **${m(r.amountMinor, c)}** |`,
    `| Payment method | ${r.method} |`,
    ...(r.reference ? [`| Payment reference | ${cell(r.reference)} |`] : []),
    `| Payment date | ${fmtDate(r.paidOn)} |`,
    `| Invoice total | ${m(r.invoiceTotalMinor, c)} |`,
    `| Balance remaining | ${m(r.balanceAfterMinor, c)} |`,
    ...(r.gstin ? [`| Our GSTIN | ${r.gstin}${r.legalName ? `, ${cell(r.legalName)}` : ""} |`] : r.legalName ? [`| Issued by | ${cell(r.legalName)} |`] : []),
    "",
    "This receipt confirms a payment that Works Beyond has verified. It was issued electronically and needs no signature.",
  ].join("\n");
}

export function creditNoteMarkup(n: {
  number: string; date: string; currency: string; companyName: string; clientReference: string; clientGstin: string | null; invoiceNumber: string; invoiceDate: string;
  taxableMinor: bigint; tax: { label: string; rateBps: number; amountMinor: bigint }[]; amountMinor: bigint; reason: string; balanceAfterMinor: bigint; legalName: string | null; gstin: string | null;
}) {
  const c = n.currency;
  return [
    `Credit note for **${n.companyName}** against invoice **${n.invoiceNumber}** dated ${fmtDate(n.invoiceDate)}.`, "",
    "## Details", "", "| Item | Detail |", "| --- | --- |",
    `| Credit note number | ${n.number} |`,
    `| Date | ${fmtDate(n.date)} |`,
    `| Client | ${cell(n.companyName)} (${n.clientReference}) |`,
    ...(n.clientGstin ? [`| Client GSTIN | ${n.clientGstin} |`] : []),
    `| Original invoice | ${n.invoiceNumber} |`,
    ...(n.gstin ? [`| Our GSTIN | ${n.gstin}${n.legalName ? `, ${cell(n.legalName)}` : ""} |`] : []),
    "",
    "## Amount credited", "", "| Item | Amount |", "| --- | --- |",
    `| Value | ${m(n.taxableMinor, c)} |`,
    ...n.tax.map((x) => `| ${x.label} at ${formatPercent(x.rateBps)}% | ${m(x.amountMinor, c)} |`),
    `| **Total credited** | **${m(n.amountMinor, c)}** |`,
    `| Balance on ${n.invoiceNumber} after this credit | ${m(n.balanceAfterMinor, c)} |`,
    "",
    "## Reason", "", prose(n.reason),
  ].join("\n");
}
