/**
 * Offer pricing. Exact integer arithmetic only (BigInt paise, basis points, thousandths of a unit):
 * no floating point touches money. Rounding is half up, once per step, in this fixed order:
 *   line amount = unit × quantity, line discount, line total
 *   one time subtotal (optional lines excluded) − offer discount = taxable amount
 *   tax (split CGST + SGST, or IGST) on the taxable amount, total = taxable + tax
 *   monthly and hourly lines are totalled separately and taxed the same way
 *   payment schedule splits the one time total; the last instalment takes the remainder.
 * The browser may show estimates, but only these server results are stored and sent.
 */

export type BillingKind = "ONE_TIME" | "MONTHLY" | "HOURLY";
export type TaxModeValue = "NONE" | "GST_INTRA" | "GST_INTER";

export type LineInput = { name: string; description?: string | null; quantityMilli: number; unitMinor: bigint; discountBps: number; billingType: BillingKind; optional: boolean };
export type ScheduleInput = { label: string; percentBps: number }[];

/** a × b ÷ d, rounded half up, for non negative integers. */
export function mulDivRound(a: bigint, b: bigint, d: bigint): bigint {
  if (a < 0n || b < 0n || d <= 0n) throw new Error("mulDivRound expects non negative values");
  return (a * b * 2n + d) / (2n * d);
}

export type PricedLine = LineInput & { amountMinor: bigint; discountMinor: bigint; totalMinor: bigint };
export type TaxPart = { label: string; rateBps: number; amountMinor: bigint };
export type GroupTotals = { subtotalMinor: bigint; discountMinor: bigint; taxableMinor: bigint; tax: TaxPart[]; taxMinor: bigint; totalMinor: bigint };
export type Priced = {
  lines: PricedLine[];
  oneTime: GroupTotals;
  monthly: GroupTotals;
  hourlyLines: number;
  optionalMinor: bigint;
  schedule: { label: string; percentBps: number; amountMinor: bigint }[];
};

function taxParts(taxable: bigint, mode: TaxModeValue, rateBps: number): TaxPart[] {
  if (mode === "NONE" || rateBps <= 0 || taxable === 0n) return [];
  if (mode === "GST_INTER") return [{ label: "IGST", rateBps, amountMinor: mulDivRound(taxable, BigInt(rateBps), 10_000n) }];
  // Intra state: half each. Each half is rounded on its own, as it is printed on its own line.
  const half = rateBps / 2;
  const halfAmount = (taxable * BigInt(rateBps) * 2n + 2n * 10_000n) / (2n * 2n * 10_000n); // taxable × rate ÷ 2, half up
  return [
    { label: "CGST", rateBps: half, amountMinor: halfAmount },
    { label: "SGST", rateBps: half, amountMinor: halfAmount },
  ];
}

function group(lines: PricedLine[], discount: bigint, mode: TaxModeValue, rateBps: number): GroupTotals {
  const subtotal = lines.reduce((s, l) => s + l.totalMinor, 0n);
  const applied = discount > subtotal ? subtotal : discount;
  const taxable = subtotal - applied;
  const tax = taxParts(taxable, mode, rateBps);
  const taxMinor = tax.reduce((s, t) => s + t.amountMinor, 0n);
  return { subtotalMinor: subtotal, discountMinor: applied, taxableMinor: taxable, tax, taxMinor, totalMinor: taxable + taxMinor };
}

export class PricingError extends Error {
  readonly field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.field = field;
  }
}

export function priceOffer(input: { lines: LineInput[]; discountMinor: bigint; taxMode: TaxModeValue; taxRateBps: number; schedule: ScheduleInput }): Priced {
  const lines: PricedLine[] = input.lines.map((l) => {
    if (!Number.isInteger(l.quantityMilli) || l.quantityMilli <= 0) throw new PricingError("Quantity must be more than zero.", "items");
    if (!Number.isInteger(l.discountBps) || l.discountBps < 0 || l.discountBps > 10_000) throw new PricingError("A line discount must be between 0 and 100%.", "items");
    if (l.unitMinor < 0n) throw new PricingError("Prices cannot be negative.", "items");
    const amount = mulDivRound(l.unitMinor, BigInt(l.quantityMilli), 1000n);
    const disc = mulDivRound(amount, BigInt(l.discountBps), 10_000n);
    return { ...l, amountMinor: amount, discountMinor: disc, totalMinor: amount - disc };
  });
  const included = lines.filter((l) => !l.optional);
  const oneTimeLines = included.filter((l) => l.billingType === "ONE_TIME");
  const monthlyLines = included.filter((l) => l.billingType === "MONTHLY");
  const oneTime = group(oneTimeLines, input.discountMinor, input.taxMode, input.taxRateBps);
  if (input.discountMinor > oneTime.subtotalMinor) throw new PricingError("The discount is larger than the one time subtotal.", "discount");
  const monthly = group(monthlyLines, 0n, input.taxMode, input.taxRateBps);

  let schedule: Priced["schedule"] = [];
  if (input.schedule.length) {
    const sum = input.schedule.reduce((s, x) => s + x.percentBps, 0);
    if (input.schedule.some((x) => !Number.isInteger(x.percentBps) || x.percentBps <= 0)) throw new PricingError("Each instalment needs a percentage above zero.", "paymentSchedule");
    if (sum !== 10_000) throw new PricingError(`The payment schedule adds up to ${sum / 100}%. It must be 100%.`, "paymentSchedule");
    let allocated = 0n;
    schedule = input.schedule.map((x, i) => {
      const amount = i === input.schedule.length - 1 ? oneTime.totalMinor - allocated : mulDivRound(oneTime.totalMinor, BigInt(x.percentBps), 10_000n);
      allocated += amount;
      return { label: x.label, percentBps: x.percentBps, amountMinor: amount };
    });
  }
  return {
    lines,
    oneTime,
    monthly,
    hourlyLines: included.filter((l) => l.billingType === "HOURLY").length,
    optionalMinor: lines.filter((l) => l.optional).reduce((s, l) => s + l.totalMinor, 0n),
    schedule,
  };
}

/** "1.5" or "2" to thousandths. At most three decimals. */
export function parseQuantity(raw: string): number | null {
  const s = raw.trim().replace(/,/g, "");
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const v = Number(w) * 1000 + Number(f.padEnd(3, "0"));
  return v > 0 ? v : null;
}
export const formatQuantity = (milli: number) => (milli % 1000 === 0 ? String(milli / 1000) : (milli / 1000).toFixed(3).replace(/0+$/, ""));

/** "18" or "12.5" percent to basis points. */
export function parsePercent(raw: string, max = 100): number | null {
  const s = raw.trim().replace(/%$/, "");
  if (s === "") return 0;
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(s)) return null;
  const [w, f = ""] = s.split(".");
  const v = Number(w) * 100 + Number(f.padEnd(2, "0"));
  return v <= max * 100 ? v : null;
}
export const formatPercent = (bps: number) => (bps % 100 === 0 ? String(bps / 100) : (bps / 100).toFixed(2).replace(/0$/, ""));
