import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { AppError } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { parsePercent } from "../offers/pricing";

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export async function getBusinessProfile() {
  return (await db.businessProfile.findUnique({ where: { id: "default" } })) ?? (await db.businessProfile.upsert({ where: { id: "default" }, create: {}, update: {} }));
}

/** Tax can only be applied once the owner has recorded a GST registration and a rate. */
export const taxReady = (p: { taxRegistered: boolean; gstin: string | null; defaultTaxRateBps: number | null; state: string | null }) =>
  p.taxRegistered && !!p.gstin && p.defaultTaxRateBps !== null && !!p.state;

const schema = z
  .object({
    legalName: optionalText(200),
    gstin: optionalText(15).transform((v) => v?.toUpperCase()),
    state: optionalText(60),
    taxRegistered: z.enum(["on"]).optional().transform((v) => v === "on"),
    taxRate: z.string().trim().max(6).optional(),
    offerValidityDays: z.coerce.number({ message: "Enter a number of days." }).int().min(1, "At least 1 day.").max(365, "At most 365 days."),
    defaultTerms: optionalText(8000),
    defaultPaymentTerms: optionalText(4000),
    version: z.coerce.number().int().min(1),
  })
  .transform((v, ctx) => {
    const rate = v.taxRate ? parsePercent(v.taxRate, 50) : null;
    if (v.taxRate && rate === null) ctx.addIssue({ code: "custom", path: ["taxRate"], message: "Enter a rate like 18." });
    if (v.gstin && !GSTIN.test(v.gstin)) ctx.addIssue({ code: "custom", path: ["gstin"], message: "Enter a valid 15 character GSTIN." });
    if (v.taxRegistered) {
      if (!v.gstin) ctx.addIssue({ code: "custom", path: ["gstin"], message: "Enter the GSTIN to charge GST." });
      if (!v.state) ctx.addIssue({ code: "custom", path: ["state"], message: "Enter the state of registration." });
      if (rate === null || rate === 0) ctx.addIssue({ code: "custom", path: ["taxRate"], message: "Enter the GST rate to charge." });
    }
    return { ...v, defaultTaxRateBps: rate };
  });

export async function updateBusinessProfile(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(schema, raw);
  await getBusinessProfile();
  const r = await db.businessProfile.updateMany({
    where: { id: "default", version: input.version },
    data: {
      legalName: input.legalName ?? null, gstin: input.gstin ?? null, state: input.state ?? null, taxRegistered: input.taxRegistered,
      defaultTaxRateBps: input.defaultTaxRateBps, offerValidityDays: input.offerValidityDays, defaultTerms: input.defaultTerms ?? null,
      defaultPaymentTerms: input.defaultPaymentTerms ?? null, version: { increment: 1 },
    },
  });
  if (!r.count) throw new AppError("CONFLICT", "Someone else changed the settings. Reload and try again.");
  await audit(actor, { action: "settings.updated", entityType: "BusinessProfile", entityId: "default", details: { taxRegistered: input.taxRegistered, taxRateBps: input.defaultTaxRateBps } });
}

/* ─── Payment settings ────────────────────────────────────────────────────── */

const paymentSchema = z
  .object({
    invoiceDueDays: z.coerce.number({ message: "Enter a number of days." }).int().min(0, "0 or more days.").max(120, "At most 120 days."),
    paymentInstructions: optionalText(3000),
    upiId: optionalText(120),
    bankAccountName: optionalText(120),
    bankName: optionalText(120),
    bankAccountNumber: optionalText(24).transform((v) => v?.replace(/\s+/g, "")),
    bankIfsc: optionalText(11).transform((v) => v?.toUpperCase()),
    razorpayEnabled: z.enum(["on"]).optional().transform((v) => v === "on"),
    removeQr: z.enum(["on"]).optional().transform((v) => v === "on"),
    version: z.coerce.number().int().min(1),
  })
  .superRefine((v, ctx) => {
    if (v.upiId && !/^[A-Za-z0-9._-]{2,100}@[A-Za-z][A-Za-z0-9]{1,30}$/.test(v.upiId)) ctx.addIssue({ code: "custom", path: ["upiId"], message: "Enter a UPI ID like name@bank." });
    if (v.bankAccountNumber && !/^\d{6,20}$/.test(v.bankAccountNumber)) ctx.addIssue({ code: "custom", path: ["bankAccountNumber"], message: "Digits only, 6 to 20." });
    if (v.bankIfsc && !/^[A-Z]{4}0[A-Z0-9]{6}$/.test(v.bankIfsc)) ctx.addIssue({ code: "custom", path: ["bankIfsc"], message: "Enter an 11 character IFSC like HDFC0001234." });
  });

/** QR images only (PNG or JPEG), checked by content. */
function qrType(b: Uint8Array) {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}

export async function updatePaymentSettings(actor: Actor | null, raw: unknown, qr: { bytes: Uint8Array; filename: string } | null) {
  assertAdmin(actor);
  const input = parse(paymentSchema, raw);
  const type = qr ? qrType(qr.bytes) : null;
  if (qr && (!type || qr.bytes.length > 600_000)) throw new AppError("INVALID", "Upload the UPI QR as a PNG or JPEG under 600 KB.", { qr: "PNG or JPEG under 600 KB." });
  const { razorpayStatus } = await import("../payments/razorpay");
  if (input.razorpayEnabled && !razorpayStatus().ok) throw new AppError("INVALID", "Razorpay keys are not configured on the server, so it cannot be turned on yet.", { razorpayEnabled: "Configure the keys first." });
  await getBusinessProfile();
  await db.$transaction(async (tx) => {
    const { putFile } = await import("../storage");
    const file = qr ? await putFile(tx, { bytes: qr.bytes, filename: `upi-qr.${type === "image/png" ? "png" : "jpg"}`, contentType: type!, prefix: "settings" }) : null;
    const r = await tx.businessProfile.updateMany({
      where: { id: "default", version: input.version },
      data: {
        invoiceDueDays: input.invoiceDueDays, paymentInstructions: input.paymentInstructions ?? null, upiId: input.upiId ?? null, bankAccountName: input.bankAccountName ?? null,
        bankName: input.bankName ?? null, bankAccountNumber: input.bankAccountNumber ?? null, bankIfsc: input.bankIfsc ?? null, razorpayEnabled: input.razorpayEnabled,
        ...(file ? { upiQrFileId: file.id } : input.removeQr ? { upiQrFileId: null } : {}), version: { increment: 1 },
      },
    });
    if (!r.count) throw new AppError("CONFLICT", "Someone else changed the settings. Reload and try again.");
    // Account details are not written to the audit log; only which ones changed.
    await audit(actor, { action: "settings.payments.updated", entityType: "BusinessProfile", entityId: "default", details: { razorpayEnabled: input.razorpayEnabled, upi: !!input.upiId, bank: !!input.bankAccountNumber, qr: file ? "replaced" : input.removeQr ? "removed" : "kept" } }, tx);
  });
}

export async function getUpiQr() {
  const p = await getBusinessProfile();
  if (!p.upiQrFileId) return null;
  const { readFile } = await import("../storage");
  return readFile(p.upiQrFileId);
}

export async function setClientPaymentOptions(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ allowManualPayment: z.enum(["on"]).optional().transform((x) => x === "on"), allowRazorpay: z.enum(["on"]).optional().transform((x) => x === "on") }), raw);
  if (!v.allowManualPayment && !v.allowRazorpay) throw new AppError("INVALID", "Allow at least one way to pay.");
  const r = await db.client.updateMany({ where: { id: clientId }, data: { allowManualPayment: v.allowManualPayment, allowRazorpay: v.allowRazorpay } });
  if (!r.count) throw new AppError("NOT_FOUND", "Client not found.");
  await audit(actor, { action: "client.payment-options.updated", entityType: "Client", entityId: clientId, clientId, details: v });
}
