/** Browser safe billing labels and the invoice state shown everywhere (admin, portal, emails). */

export const invoiceKinds = [
  ["ADVANCE", "Advance"],
  ["PARTIAL", "Part payment"],
  ["MILESTONE", "Milestone"],
  ["FINAL", "Final"],
  ["RECURRING", "Recurring"],
  ["RENEWAL", "Renewal"],
  ["CUSTOM", "Custom"],
] as const;
export type InvoiceKindValue = (typeof invoiceKinds)[number][0];
export const invoiceKindLabel = Object.fromEntries(invoiceKinds) as Record<InvoiceKindValue, string>;

export const manualMethods = [
  ["UPI", "UPI"],
  ["BANK_TRANSFER", "Bank transfer"],
  ["CHEQUE", "Cheque"],
  ["CASH", "Cash"],
  ["OTHER", "Other"],
] as const;
export type ManualMethod = (typeof manualMethods)[number][0];
export const methodLabel: Record<string, string> = { ...Object.fromEntries(manualMethods), RAZORPAY: "Razorpay" };
/** Methods where a bank or cheque reference is required. */
export const needsReference = (m: string) => m === "UPI" || m === "BANK_TRANSFER" || m === "CHEQUE";

export type InvoiceState = "DRAFT" | "UNPAID" | "PARTIAL" | "PAID" | "OVERDUE" | "CANCELLED" | "CREDITED";
export const invoiceStateLabel: Record<InvoiceState, string> = { DRAFT: "Draft", UNPAID: "Unpaid", PARTIAL: "Partially paid", PAID: "Paid", OVERDUE: "Overdue", CANCELLED: "Cancelled", CREDITED: "Credited" };
/** Maps onto the shared badge colours. */
export const invoiceStateTone: Record<InvoiceState, string> = { DRAFT: "DRAFT", UNPAID: "ONBOARDING", PARTIAL: "SENDING", PAID: "COMPLETED", OVERDUE: "FAILED", CANCELLED: "CANCELLED", CREDITED: "ARCHIVED" };

type Money = bigint | number | string;
const big = (v: Money) => BigInt(v);

/** What the client still owes. Negative means they paid too much. */
export const balanceOf = (i: { totalMinor: Money; paidMinor: Money; creditedMinor: Money }) => big(i.totalMinor) - big(i.creditedMinor) - big(i.paidMinor);

/** today: UTC midnight of today's date in India, as @db.Date columns store it. */
export function invoiceState(i: { status: string; dueDate: Date; totalMinor: Money; paidMinor: Money; creditedMinor: Money }, today: Date): InvoiceState {
  if (i.status === "DRAFT") return "DRAFT";
  if (i.status === "CANCELLED") return "CANCELLED";
  if (i.status === "CREDITED") return "CREDITED";
  if (balanceOf(i) <= 0n) return "PAID";
  if (i.dueDate.getTime() < today.getTime()) return "OVERDUE";
  return big(i.paidMinor) > 0n ? "PARTIAL" : "UNPAID";
}

/** The stored status after money changes. CREDITED only when nothing was paid. */
export function settledStatus(i: { totalMinor: bigint; paidMinor: bigint; creditedMinor: bigint }): "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CREDITED" {
  if (i.paidMinor + i.creditedMinor >= i.totalMinor) return i.paidMinor > 0n ? "PAID" : "CREDITED";
  return i.paidMinor > 0n ? "PARTIALLY_PAID" : "ISSUED";
}

/** Indian financial year (April to March) of a yyyy-mm-dd date, as "2026-27". */
export function financialYear(ymd: string) {
  const [y, m] = ymd.split("-").map(Number) as [number, number];
  const start = m >= 4 ? y : y - 1;
  return `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
}

export type InvoiceSnapshot = {
  number: string;
  kind: InvoiceKindValue;
  title: string;
  issueDate: string;
  dueDate: string;
  currency: string;
  client: { companyName: string; reference: string; contactName: string | null; gstin: string | null; state: string | null; address: string | null; email: string };
  project: { name: string; reference: string } | null;
  quotation: { reference: string; title: string } | null;
  company: { name: string; legalName: string | null; gstin: string | null; state: string | null; email: string; phone: string; website: string };
  lines: { name: string; description: string | null; sacCode: string | null; quantityMilli: number; unitMinor: string; discountBps: number; amountMinor: string; discountMinor: string; totalMinor: string }[];
  totals: { subtotalMinor: string; discountMinor: string; taxableMinor: string; tax: { label: string; rateBps: number; amountMinor: string }[]; taxMinor: string; totalMinor: string };
  taxMode: "NONE" | "GST_INTRA" | "GST_INTER";
  taxRateBps: number;
  notes: string | null;
  paymentTerms: string | null;
  payment: { manual: boolean; razorpay: boolean; instructions: string | null; upiId: string | null; bank: { accountName: string | null; bankName: string | null; accountNumber: string | null; ifsc: string | null } | null };
};
