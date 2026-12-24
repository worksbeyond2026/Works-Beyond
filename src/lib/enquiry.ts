import { z } from "zod";
import { services } from "@/content/services";

export const BUDGETS = ["Under ₹50,000", "₹50,000 – ₹2 lakh", "₹2 – 5 lakh", "₹5 lakh+", "Not sure yet"] as const;
export const TIMELINES = ["As soon as possible", "Within 1–3 months", "3 months or more", "Just exploring"] as const;
export const CONTACT_PREFS = ["Email", "Phone call", "WhatsApp"] as const;
export const SERVICE_OPTIONS = [...services.map((s) => s.slug), "not-sure"] as const;

/** Shared by the client form (instant feedback) and the API route (authoritative). */
export const enquirySchema = z.object({
  services: z.array(z.enum(SERVICE_OPTIONS as unknown as [string, ...string[]])).min(1, "Choose at least one option."),
  budget: z.enum(BUDGETS).optional(),
  timeline: z.enum(TIMELINES).optional(),
  message: z.string().trim().min(20, "Tell us a little more — at least 20 characters.").max(4000, "Please keep it under 4,000 characters."),
  name: z.string().trim().min(2, "Please enter your name.").max(120),
  email: z.string().trim().email("Please enter a valid email address.").max(200),
  phone: z
    .string()
    .trim()
    .max(25)
    .regex(/^[+()\-\s\d]*$/, "Use digits, spaces, + or - only.")
    .optional()
    .or(z.literal("")),
  company: z.string().trim().max(160).optional().or(z.literal("")),
  contactPref: z.enum(CONTACT_PREFS).default("Email"),
  consent: z.literal(true, { message: "Please agree so we can reply to you." }),
  // anti-spam
  website: z.string().max(0).optional().or(z.literal("")), // honeypot — must stay empty
  startedAt: z.number().int().positive(),
});

export type Enquiry = z.infer<typeof enquirySchema>;
