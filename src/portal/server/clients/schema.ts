import { z } from "zod";

/** Shared input rules. Used by server actions (authoritative) and forms (for early feedback). */

const trimmed = (max: number) => z.string().trim().max(max);
const optional = (max: number) =>
  z.string().trim().max(max).optional().transform((v) => (v ? v : undefined));

export const PHONE = /^\+?[0-9 ()]{7,20}$/;
/** Indian GSTIN: 2 digit state code, PAN, entity number, Z, checksum. */
export const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export const SERVICE_SLUGS = ["branding", "ui-ux-design", "websites", "mobile-apps", "software", "ai-automation", "video-editing", "digital-marketing"] as const;

export const clientStatusValues = ["NEW", "ONBOARDING", "ACTIVE", "INACTIVE", "ARCHIVED"] as const;
export type ClientStatusValue = (typeof clientStatusValues)[number];

export const companyFields = {
  companyName: trimmed(160).min(2, "Enter the company or business name."),
  industry: optional(80),
  businessType: optional(80),
  description: optional(1000),
  whatsapp: optional(20).refine((v) => !v || PHONE.test(v), "Enter a valid WhatsApp number with the country code."),
  relationshipSince: optional(10).refine((v) => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v))), "Enter a valid date.").transform((v) => (v ? new Date(`${v}T00:00:00Z`) : undefined)),
  website: optional(200).refine((v) => !v || /^https?:\/\/[^\s]+\.[^\s]+$/i.test(v), "Enter a full web address starting with https://"),
  phone: optional(20).refine((v) => !v || PHONE.test(v), "Enter a valid phone number."),
  altPhone: optional(20).refine((v) => !v || PHONE.test(v), "Enter a valid phone number."),
  addressLine1: optional(160),
  addressLine2: optional(160),
  city: optional(80),
  state: optional(80),
  postalCode: optional(12),
  country: z.string().trim().length(2).default("IN"),
  gstin: optional(15).transform((v) => v?.toUpperCase()).refine((v) => !v || GSTIN.test(v), "Enter a valid 15 character GSTIN."),
  registrationNumber: optional(40),
  source: optional(80),
  preferredChannel: z.enum(["EMAIL", "PHONE", "WHATSAPP"]).default("EMAIL"),
  servicesRequested: z.array(z.enum(SERVICE_SLUGS)).max(SERVICE_SLUGS.length).default([]),
  internalNotes: optional(4000),
};

export const contactFields = {
  contactName: trimmed(120).min(2, "Enter the contact person's full name."),
  contactEmail: z.email("Enter a valid email address.").trim().max(254).transform((v) => v.toLowerCase()),
  contactPhone: optional(20).refine((v) => !v || PHONE.test(v), "Enter a valid phone number."),
  designation: optional(80),
  contactWhatsapp: optional(20).refine((v) => !v || PHONE.test(v), "Enter a valid WhatsApp number with the country code."),
};

export const createClientSchema = z.object({
  ...companyFields,
  ...contactFields,
  /** The admin saw the "similar company already exists" warning and chose to continue. */
  confirmSimilar: z.boolean().default(false),
  sendInvitation: z.boolean().default(true),
});
export type CreateClientInput = z.input<typeof createClientSchema>;

export const updateClientSchema = z.object({ ...companyFields, version: z.coerce.number().int().positive() });

export const addContactSchema = z.object({ ...contactFields, sendInvitation: z.boolean().default(true) });

export const listClientsSchema = z.object({
  q: z.string().trim().max(100).optional(),
  status: z.enum(clientStatusValues).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

/** Allowed status changes. Archived clients can be restored to inactive only. */
export const statusTransitions: Record<ClientStatusValue, ClientStatusValue[]> = {
  NEW: ["ONBOARDING", "ACTIVE", "INACTIVE", "ARCHIVED"],
  ONBOARDING: ["ACTIVE", "INACTIVE", "ARCHIVED"],
  ACTIVE: ["INACTIVE", "ARCHIVED"],
  INACTIVE: ["ACTIVE", "ARCHIVED"],
  ARCHIVED: ["INACTIVE"],
};

/** Lower case, accents and punctuation removed, common suffixes dropped: "Tiny Treats Pvt. Ltd." → "tiny treats". */
export function companyKey(name: string) {
  return name
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(pvt|private|ltd|limited|llp|inc|co|company|india|the)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
