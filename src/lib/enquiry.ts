import { z } from "zod";
import { services } from "@/content/services";

// No runtime code generation: the strict CSP (no 'unsafe-eval') would otherwise report zod's `new Function` probe.
z.config({ jitless: true });

export const BUDGETS = ["Under ₹50,000", "₹50,000 to ₹2 lakh", "₹2 to 5 lakh", "₹5 lakh+", "Not sure yet"] as const;
export const TIMELINES = ["As soon as possible", "Within 1 to 3 months", "3 months or more", "Just exploring"] as const;
export const CONTACT_PREFS = ["Email", "Phone call", "WhatsApp"] as const;
export const SERVICE_OPTIONS = [...services.map((s) => s.slug), "not-sure"] as const;

/** Single-line fields end up in email headers (Subject, Reply-To): no control characters / line breaks. */
const NO_CONTROL = /^[^\u0000-\u001f\u007f]*$/;

/** Shared by the client form (instant feedback) and the API route (authoritative). */
export const enquirySchema = z.object({
  services: z.array(z.enum(SERVICE_OPTIONS as unknown as [string, ...string[]])).min(1, "Choose at least one option."),
  budget: z.enum(BUDGETS).optional(),
  timeline: z.enum(TIMELINES).optional(),
  message: z.string().trim().min(20, "Tell us a little more (at least 20 characters).").max(4000, "Please keep it under 4,000 characters."),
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
  contactPref: z.enum(CONTACT_PREFS).default("Email"),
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
