/**
 * Money is stored as BIGINT minor units (paise) and never as floating point.
 * These helpers convert between what people type ("12,500.50") and minor units.
 */
const MAX_MAJOR = 10_000_000_000n; // ten thousand crore: a sanity ceiling, not a business rule

/** Parses a typed amount. Returns null for empty input; throws a readable error for bad input. */
export function parseMoney(input: string | null | undefined): bigint | null {
  const raw = (input ?? "").replace(/[,\s₹]/g, "");
  if (!raw) return null;
  const m = raw.match(/^(\d{1,13})(?:\.(\d{1,2}))?$/);
  if (!m) throw new Error("Enter an amount like 25000 or 25000.50");
  const major = BigInt(m[1]!);
  if (major > MAX_MAJOR) throw new Error("That amount is too large.");
  return major * 100n + BigInt((m[2] ?? "").padEnd(2, "0"));
}

export function formatMoney(minor: bigint | number | null | undefined, currency = "INR") {
  if (minor === null || minor === undefined) return null;
  const v = BigInt(minor);
  const major = v / 100n;
  const paise = Number(v % 100n);
  const whole = new Intl.NumberFormat("en-IN").format(major);
  const symbol = currency === "INR" ? "₹" : `${currency} `;
  return `${symbol}${whole}${paise ? `.${String(paise).padStart(2, "0")}` : ""}`;
}

/** For form inputs: minor units back to a plain typed value. */
export const moneyInput = (minor: bigint | null | undefined) =>
  minor === null || minor === undefined ? "" : `${minor / 100n}${minor % 100n ? `.${String(minor % 100n).padStart(2, "0")}` : ""}`;
