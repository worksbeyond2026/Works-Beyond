import "server-only";
import { z } from "zod";

/**
 * Server environment, validated once. Importing this from a client component fails the build
 * (server-only), so secrets can never reach the browser bundle.
 */
const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  /** Where this copy runs. Defaults to "production" for production builds. */
  APP_ENV: z.enum(["local", "test", "staging", "production"]).optional(),
  PORTAL_URL: z.url().transform((u) => u.replace(/\/$/, "")),
  DATABASE_URL: z.string().min(1),
  BETTER_AUTH_SECRET: z.string().min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  MAIL_TRANSPORT: z.enum(["brevo", "smtp", "file"]).optional(),
  BREVO_API_KEY: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  MAIL_FROM: z.string().default("Works Beyond <hello@worksbeyond.com>"),
  ADMIN_NOTIFICATION_EMAIL: z.string().optional(),
  CRON_SECRET: z.string().min(16).optional(),
  /** Public domain registration data (RDAP). Defaults to https://rdap.org. */
  RDAP_BASE_URL: z.url().optional(),
  /** Local tests only: host:port pairs the website monitor may reach although they are private. */
  MONITOR_ALLOW_HOSTS: z.string().optional(),
});

/** The portal is served on the website's own address unless PORTAL_URL says otherwise (local and tests). */
// An empty value means "not set" (hosts and test harnesses often set a variable to "" to switch it off).
const present = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ""));
const source = { ...present, PORTAL_URL: process.env.PORTAL_URL || process.env.NEXT_PUBLIC_SITE_URL || "https://www.worksbeyond.com" };
const parsed = schema.safeParse(source);
// The website builds without the portal's settings (its addresses are then a 404, see src/portal/paths.ts).
// While building, portal modules are only loaded, never run against a database, so placeholders suffice.
const building = process.env.NEXT_PHASE === "phase-production-build";
if (!parsed.success && !building) {
  // Names only, never values.
  const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
  throw new Error(`Invalid server environment: ${names}`);
}

export const env = parsed.success
  ? parsed.data
  : schema.parse({ ...source, DATABASE_URL: "postgresql://build-placeholder/none", BETTER_AUTH_SECRET: "build-placeholder-never-used-to-sign-anything" });
export const isProd = env.NODE_ENV === "production";
export const appEnv = env.APP_ENV ?? (isProd ? "production" : "local");

/**
 * Which mail transport is in use. "file" (writes emails to .storage/mail) is allowed only for
 * APP_ENV local or test AND a localhost PORTAL_URL, so a deployed copy can never silently drop mail.
 */
export function mailTransport(): "brevo" | "smtp" | "file" {
  const t = env.MAIL_TRANSPORT ?? (env.BREVO_API_KEY ? "brevo" : env.SMTP_HOST ? "smtp" : "file");
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.PORTAL_URL).hostname);
  if (t === "file" && !((appEnv === "local" || appEnv === "test") && localHost)) {
    throw new Error("MAIL_TRANSPORT=file is only allowed for a local or test copy on localhost");
  }
  return t;
}

/** Private addresses the monitor may reach: only on a local or test copy served from localhost. */
export function monitorAllowHosts(): string[] {
  const localHost = ["localhost", "127.0.0.1", "[::1]"].includes(new URL(env.PORTAL_URL).hostname);
  if (!env.MONITOR_ALLOW_HOSTS || !((appEnv === "local" || appEnv === "test") && localHost)) return [];
  return env.MONITOR_ALLOW_HOSTS.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}
