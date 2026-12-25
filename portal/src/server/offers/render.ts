import { formatMoney } from "../money";
import { formatPercent, formatQuantity } from "./pricing";
import { billingLabel, proposalSections, type Snapshot } from "./types";

const fmtDate = (ymd: string) => new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(new Date(`${ymd}T00:00:00Z`));
const m = (minor: string, currency: string) => formatMoney(BigInt(minor), currency)!;
/** Free text into markup: one paragraph per blank line; lines starting with - stay list items. */
const prose = (s: string) => s.trim().replace(/\r\n?/g, "\n").replace(/^#+\s*/gm, "").replace(/\[\[page-break\]\]/g, "");
const cell = (s: string) => s.replace(/\s*\n\s*/g, " ").replace(/\|/g, "/").replace(/\*\*/g, "").trim();

/**
 * The client facing text of a sent version, in the document markup (escaped when rendered).
 * Used for the portal view and the PDF, so both always show the same numbers.
 */
export function offerMarkup(s: Snapshot) {
  const c = s.currency;
  const out: string[] = [];
  const kindWord = s.kind === "PROPOSAL" ? "proposal" : "quotation";
  out.push(`Prepared for **${s.client.companyName}**${s.client.contactName ? ` (attention: ${s.client.contactName})` : ""}. This ${kindWord} is valid until **${fmtDate(s.validUntil)}**.`, "");

  out.push("## Details", "", "| Item | Detail |", "| --- | --- |",
    `| Date | ${fmtDate(s.issuedOn)} |`,
    `| Client | ${cell(s.client.companyName)} (${s.client.reference}) |`,
    ...(s.client.gstin ? [`| Client GSTIN | ${s.client.gstin} |`] : []),
    ...(s.project ? [`| Project | ${cell(s.project.name)} (${s.project.reference}) |`] : []),
    ...(s.company.gstin ? [`| Our GSTIN | ${s.company.gstin}${s.company.legalName ? `, ${cell(s.company.legalName)}` : ""} |`] : []),
    "");

  for (const [key, label] of proposalSections) {
    const text = s.sections[key];
    if (text?.trim()) out.push(`## ${label}`, "", prose(text), "");
  }

  const included = s.lines.filter((l) => !l.optional);
  const optional = s.lines.filter((l) => l.optional);
  const showDiscount = s.lines.some((l) => l.discountBps > 0);
  const showBilling = s.lines.some((l) => l.billingType !== "ONE_TIME");
  const row = (l: Snapshot["lines"][number]) =>
    `| **${cell(l.name)}**${l.description ? ` ${cell(l.description)}` : ""} | ${formatQuantity(l.quantityMilli)} | ${m(l.unitMinor, c)}${l.billingType === "MONTHLY" ? " a month" : l.billingType === "HOURLY" ? " an hour" : ""} |${showDiscount ? ` ${l.discountBps ? `${formatPercent(l.discountBps)}%` : ""} |` : ""}${showBilling ? ` ${billingLabel[l.billingType]} |` : ""} ${m(l.totalMinor, c)} |`;
  const head = `| Item | Qty | Rate |${showDiscount ? " Discount |" : ""}${showBilling ? " Billing |" : ""} Amount |`;
  const sep = `| --- | --- | --- |${showDiscount ? " --- |" : ""}${showBilling ? " --- |" : ""} --- |`;

  if (included.length) {
    out.push("## Pricing", "", head, sep, ...included.map(row), "");
    const t = s.oneTime;
    const hasOneTime = included.some((l) => l.billingType === "ONE_TIME");
    if (hasOneTime) {
      out.push("| Summary | Amount |", "| --- | --- |", `| Subtotal | ${m(t.subtotalMinor, c)} |`);
      if (BigInt(t.discountMinor) > 0n) out.push(`| Discount | minus ${m(t.discountMinor, c)} |`);
      for (const x of t.tax) out.push(`| ${x.label} at ${formatPercent(x.rateBps)}% on ${m(t.taxableMinor, c)} | ${m(x.amountMinor, c)} |`);
      out.push(`| **Total** | **${m(t.totalMinor, c)}** |`, "");
    }
    if (BigInt(s.monthly.subtotalMinor) > 0n) {
      out.push("| Monthly charges | Amount |", "| --- | --- |", `| Monthly subtotal | ${m(s.monthly.subtotalMinor, c)} |`);
      for (const x of s.monthly.tax) out.push(`| ${x.label} at ${formatPercent(x.rateBps)}% | ${m(x.amountMinor, c)} |`);
      out.push(`| **Monthly total** | **${m(s.monthly.totalMinor, c)}** |`, "");
    }
    if (s.hourlyLines) out.push("Hourly items are billed on the hours actually worked, at the rates above.", "");
  }
  if (optional.length) {
    out.push("## Optional extras", "", "Not included in the totals above. Ask us to add any of them.", "", head, sep, ...optional.map(row), "");
  }
  if (s.schedule.length) {
    out.push("## Payment schedule", "", "| Instalment | Share | Amount |", "| --- | --- | --- |", ...s.schedule.map((x) => `| ${cell(x.label)} | ${formatPercent(x.percentBps)}% | ${m(x.amountMinor, c)} |`), "");
  }
  if (s.paymentTerms?.trim()) out.push("## Payment terms", "", prose(s.paymentTerms), "");
  if (s.terms?.trim()) out.push("## Terms and conditions", "", prose(s.terms), "");
  out.push("## Acceptance", "",
    `To accept this ${kindWord}, sign in to your Works Beyond client portal, open ${s.reference} and choose Accept. Your acceptance is recorded with your name and the date and time, against this exact version.`,
    "", `Questions? Write to ${s.company.email} or call ${s.company.phone}.`);
  return out.join("\n");
}
