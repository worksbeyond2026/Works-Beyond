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
