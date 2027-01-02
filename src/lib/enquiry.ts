import { z } from "zod";
import { services } from "@/content/services";
import { packageGroups, rupees } from "@/content/packages";

// No runtime code generation: the strict CSP (no 'unsafe-eval') would otherwise report zod's `new Function` probe.
z.config({ jitless: true });

export const BUDGETS = ["Under ₹10,000", "₹10,000 to ₹25,000", "₹25,000 to ₹1 lakh", "₹1 lakh+", "Not sure yet"] as const;
export const TIMELINES = ["As soon as possible", "Within 1 to 3 months", "3 months or more", "Just exploring"] as const;
export const CONTACT_PREFS = ["WhatsApp", "Phone call", "Email"] as const;
export const SERVICE_OPTIONS = [...services.map((s) => s.slug), "not-sure"] as const;
/** Every package a visitor can pick on the form, grouped as on the Packages page. */
export const PACKAGE_OPTIONS = packageGroups.flatMap((g) => g.packages.map((p) => ({ id: p.id, group: g.label, label: `${p.name} (${rupees(p.price)}${p.unit ? ` ${p.unit}` : ""})` })));
/** WhatsApp links get long fast; the message is capped so the whole enquiry fits in one chat. */
export const MESSAGE_MAX = 1500;

/** Single-line fields end up in email headers (Subject, Reply-To): no control characters / line breaks. */
const NO_CONTROL = /^[^\u0000-\u001f\u007f]*$/;

/** Shared by the client form (instant feedback) and the API route (authoritative). */
export const enquirySchema = z.object({
  services: z.array(z.enum(SERVICE_OPTIONS as unknown as [string, ...string[]])).min(1, "Choose at least one option."),
  budget: z.enum(BUDGETS).optional(),
  timeline: z.enum(TIMELINES).optional(),
  message: z.string().trim().min(20, "Tell us a little more (at least 20 characters).").max(MESSAGE_MAX, "Please keep it under 1,500 characters."),
  name: z.string().trim().min(2, "Please enter your name.").max(120).regex(NO_CONTROL, "Please use plain text only."),
  email: z.string().trim().email("Please enter a valid email address.").max(200),
  phone: z
    .string()
    .trim()
    .max(25)
    .regex(/^[+()\-\s\d]*$/, "Use digits, spaces, + or - only.")
    .optional()
    .or(z.literal("")),
  company: z.string().trim().max(160).regex(NO_CONTROL, "Please use plain text only.").optional().or(z.literal("")),
  package: z.enum(["", ...PACKAGE_OPTIONS.map((p) => p.id)] as [string, ...string[]]).optional(),
  contactPref: z.enum(CONTACT_PREFS).default("WhatsApp"),
  consent: z.literal(true, { message: "Please agree so we can reply to you." }),
  // anti-spam
  // Honeypot, humans never see it. Any value is accepted here on purpose: the API answers a
  // filled honeypot with a decoy success instead of a validation error that would reveal the trap.
  website: z.string().max(500).optional().or(z.literal("")),
  startedAt: z.number().int().positive(),
  // first-touch source of the visit (see lib/attribution.ts); optional, no personal data
  attribution: z
    .object(Object.fromEntries(["source", "medium", "campaign", "term", "content", "referrer", "landing"].map((k) => [k, z.string().max(120).regex(NO_CONTROL).optional()])))
    .optional(),
});

export type Enquiry = z.infer<typeof enquirySchema>;

/**
 * The enquiry as a WhatsApp message. The visitor sends it themselves from their own WhatsApp,
 * so nothing is sent on their behalf and their number reaches us only when they press send.
 */
type WhatsAppEnquiry = { services: string[]; message: string; name: string; email: string; contactPref: string; package?: string; budget?: string; timeline?: string; phone?: string; company?: string };

export function enquiryWhatsAppText(e: WhatsAppEnquiry) {
  const names = e.services.map((s) => services.find((x) => x.slug === s)?.name || "Not sure yet");
  const pkg = e.package ? PACKAGE_OPTIONS.find((p) => p.id === e.package) : undefined;
  const line = (k: string, v?: string) => (v ? `*${k}:* ${v}` : null);
  return [
    "Hi Works Beyond, I'd like to start a project.",
    "",
    line("Name", e.name),
    line("Business", e.company || undefined),
    line("Email", e.email),
    line("Phone", e.phone || undefined),
    line("Services", names.join(", ")),
    line("Package", pkg ? `${pkg.group}: ${pkg.label}` : undefined),
    line("Budget", e.budget),
    line("Timeline", e.timeline),
    line("Best way to reply", e.contactPref),
    "",
    "*About the project:*",
    e.message.trim(),
  ].filter((l) => l !== null).join("\n");
}
