import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { parseMoney } from "../money";
import { optionalText, parse } from "../validation";
import { assertAdmin, type Actor } from "../auth/policy";
import { addMonths } from "../retainers/service";
import { DEFAULT_MINOR_DEFINITION, DEFAULT_TEMPLATES, STANDARD_EXCLUSIONS, STANDARD_INCLUSIONS, TEMPLATE_VARIABLES, type MessageTemplate, type TemplateKey } from "./types";

export { addMonths };
export const DAY = 86_400_000;
/** Today's date in India, as a UTC midnight Date (the database stores plain dates). */
export const today = () => new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())}T00:00:00Z`);
export const ymd = (d: Date) => d.toISOString().slice(0, 10);
export const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
/** Whole days from today to a date (negative when past). Both are UTC midnights, so leap years and DST cannot skew it. */
export const daysUntil = (d: Date, from = today()) => Math.round((d.getTime() - from.getTime()) / DAY);

/** Refuses anything that looks like a password, recovery code or key: those never go in ordinary fields. */
const SECRET = /(pass(word|wd|code)?|pwd|otp|pin|api[ _-]?key|secret|token|recovery[ _-]?code|auth[ _-]?code|epp)\s*[:=]\s*\S+/i;
export function refuseSecrets(fields: Record<string, unknown>) {
  const bad: Record<string, string> = {};
  for (const [k, v] of Object.entries(fields)) if (typeof v === "string" && SECRET.test(v)) bad[k] = "Remove passwords, codes or keys. Use delegated access instead (invite hello@worksbeyond.com).";
  if (Object.keys(bad).length) throw new AppError("INVALID", "Passwords, codes and keys are never stored here. Ask the client to give Works Beyond delegated access instead.", bad);
}

export const httpUrl = (max = 500) => optionalText(max).transform((v, ctx) => {
  if (!v) return undefined;
  const withScheme = /^https?:\/\//i.test(v) ? v : `https://${v}`;
  try {
    const u = new URL(withScheme);
    if (!["http:", "https:"].includes(u.protocol) || !u.hostname.includes(".") || u.username || u.password) throw new Error();
    return u.toString();
  } catch {
    ctx.addIssue({ code: "custom", message: "Enter a web address like https://example.com" });
    return z.NEVER;
  }
});

export const moneyField = (label: string) => optionalText(20).transform((v, ctx) => {
  if (!v) return undefined;
  try { const m = parseMoney(v); if (m === null || m < 0n) throw new Error(); return m; } catch { ctx.addIssue({ code: "custom", message: `Enter ${label} like 3000 or 3,000.00` }); return z.NEVER; }
});

export const lines = (v: string | undefined) => (v ?? "").split(/\r?\n/).map((s) => s.trim()).filter(Boolean).slice(0, 40).map((s) => s.slice(0, 200));

export async function lockRow(tx: Tx, table: "care_agreements" | "care_terms" | "update_requests" | "renewals" | "digital_assets" | "care_services" | "care_reports", id: string) {
  const rows = await tx.$queryRawUnsafe<{ id: string }[]>(`SELECT id FROM ${table} WHERE id = $1 FOR UPDATE`, id);
  if (!rows[0]) throw notFound("Record");
}

export const checkVersion = (current: number, given: unknown) => {
  if (given !== undefined && given !== null && given !== "" && Number(given) !== current) throw new AppError("CONFLICT", "Someone else changed this a moment ago. Reload the page and try again.");
};

/* ─── Settings ───────────────────────────────────────────────────────────── */

export type CareSettings = {
  defaultFeeMinor: bigint;
  defaultAllowance: number;
  /** Days before a renewal when the owner is alerted. */
  reminderOffsets: number[];
  /** Days before a renewal when the client is emailed automatically. Empty: only when the owner sends one. */
  clientReminderOffsets: number[];
  /** Hours between website checks. */
  monitorHours: number;
  minorDefinition: string;
  inclusions: string[];
  exclusions: string[];
  templates: Record<TemplateKey, MessageTemplate>;
};
const DEFAULTS = { defaultFeeMinor: "300000", defaultAllowance: 4, reminderOffsets: [30, 15, 7, 3, 1, 0], clientReminderOffsets: [] as number[], monitorHours: 6, minorDefinition: DEFAULT_MINOR_DEFINITION, inclusions: STANDARD_INCLUSIONS, exclusions: STANDARD_EXCLUSIONS, templates: DEFAULT_TEMPLATES };
const KEY = "care";

export async function careSettings(tx: Tx | typeof db = db): Promise<CareSettings> {
  const row = await tx.setting.findUnique({ where: { key: KEY } });
  const v = { ...DEFAULTS, ...((row?.value ?? {}) as Partial<typeof DEFAULTS>) };
  return { ...v, defaultFeeMinor: BigInt(v.defaultFeeMinor), templates: { ...DEFAULT_TEMPLATES, ...v.templates } };
}

const offsets = (max: number) => z.string().trim().max(60).optional().transform((v, ctx) => {
  const xs = (v ?? "").split(/[\s,]+/).filter(Boolean).map(Number);
  if (xs.some((n) => !Number.isInteger(n) || n < 0 || n > max)) { ctx.addIssue({ code: "custom", message: `Whole days from 0 to ${max}, separated by commas.` }); return z.NEVER; }
  return [...new Set(xs)].sort((a, b) => b - a).slice(0, 10);
});
const settingsSchema = z.object({
  defaultFee: z.string().trim().min(1, "Enter the default yearly fee.").max(20),
  defaultAllowance: z.coerce.number({ message: "Enter a number." }).int("A whole number.").min(0).max(100),
  reminderOffsets: offsets(120),
  clientReminderOffsets: offsets(60),
  monitorHours: z.coerce.number({ message: "Enter a number of hours." }).int().min(1, "At least every hour.").max(168, "At least once a week."),
  minorDefinition: z.string().trim().min(20, "Describe what one minor update is.").max(2000),
  inclusions: optionalText(6000),
  exclusions: optionalText(4000),
});

export async function updateCareSettings(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(settingsSchema, raw);
  let fee: bigint | null;
  try { fee = parseMoney(v.defaultFee); } catch { fee = null; }
  if (fee === null || fee < 0n) throw new AppError("INVALID", "Enter the default fee like 3000.", { defaultFee: "Enter an amount like 3000." });
  if (!v.reminderOffsets.length) throw new AppError("INVALID", "Keep at least one reminder day.", { reminderOffsets: "For example: 30, 15, 7, 3, 1, 0" });
  const before = await careSettings();
  const value = { ...(await db.setting.findUnique({ where: { key: KEY } }))?.value as object, defaultFeeMinor: fee.toString(), defaultAllowance: v.defaultAllowance, reminderOffsets: v.reminderOffsets, clientReminderOffsets: v.clientReminderOffsets, monitorHours: v.monitorHours, minorDefinition: v.minorDefinition, inclusions: lines(v.inclusions), exclusions: lines(v.exclusions) };
  await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedBy: actor.userId }, update: { value, updatedBy: actor.userId } });
  // Accepted agreements and issued invoices keep their own frozen values: only new offers use these.
  await audit(actor, { action: "care.settings_updated", entityType: "Setting", entityId: KEY, details: { feeFrom: before.defaultFeeMinor.toString(), feeTo: fee.toString(), allowance: v.defaultAllowance, reminderOffsets: v.reminderOffsets, clientReminderOffsets: v.clientReminderOffsets } });
}

const templateSchema = z.object({
  key: z.enum(["domain", "hosting", "ssl", "email", "software", "amc", "invoice", "request"]),
  subject: z.string().trim().min(3).max(200),
  body: z.string().trim().min(10, "Write the message.").max(4000),
  whatsapp: z.string().trim().min(10, "Write the message.").max(1500),
});
export async function updateTemplate(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(templateSchema, raw);
  const unknown = [...`${v.subject} ${v.body} ${v.whatsapp}`.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]!).filter((k) => !(TEMPLATE_VARIABLES as readonly string[]).includes(k));
  if (unknown.length) throw new AppError("INVALID", `Unknown variable {${unknown[0]}}. Use: ${TEMPLATE_VARIABLES.map((k) => `{${k}}`).join(", ")}.`);
  const row = await db.setting.findUnique({ where: { key: KEY } });
  const cur = (row?.value ?? {}) as { templates?: Record<string, MessageTemplate> };
  const value = { ...cur, templates: { ...(cur.templates ?? {}), [v.key]: { subject: v.subject, body: v.body, whatsapp: v.whatsapp } } };
  await db.setting.upsert({ where: { key: KEY }, create: { key: KEY, value, updatedBy: actor.userId }, update: { value, updatedBy: actor.userId } });
  await audit(actor, { action: "care.template_updated", entityType: "Setting", entityId: `${KEY}.${v.key}` });
}

/* ─── AMC plans ──────────────────────────────────────────────────────────── */

const planSchema = z.object({
  name: z.string().trim().min(2, "Name the plan.").max(80),
  description: optionalText(500),
  fee: optionalText(20),
  allowance: z.coerce.number({ message: "Enter a number." }).int().min(0).max(100),
  inclusions: optionalText(6000),
  exclusions: optionalText(4000),
  active: z.enum(["on"]).optional().transform((v) => v === "on"),
});
function readPlan(raw: unknown) {
  const v = parse(planSchema, raw);
  let feeMinor: bigint | null = null;
  if (v.fee) { try { feeMinor = parseMoney(v.fee); } catch { feeMinor = null; } if (feeMinor === null || feeMinor < 0n) throw new AppError("INVALID", "Enter the fee like 3000, or leave it empty to use the default.", { fee: "Like 3000" }); }
  const inclusions = lines(v.inclusions);
  if (!inclusions.length) throw new AppError("INVALID", "List what the plan includes, one per line.", { inclusions: "One per line." });
  return { name: v.name, description: v.description ?? null, feeMinor, allowance: v.allowance, inclusions, exclusions: lines(v.exclusions), active: v.active };
}
export async function createPlan(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const data = readPlan(raw);
  if (await db.carePlan.findUnique({ where: { name: data.name } })) throw new AppError("CONFLICT", "A plan with this name exists.", { name: "Choose another name." });
  const p = await db.carePlan.create({ data: { ...data, active: true } });
  await audit(actor, { action: "care.plan_created", entityType: "CarePlan", entityId: p.id, details: { feeMinor: data.feeMinor?.toString() ?? "default", allowance: data.allowance } });
  return p;
}
export async function updatePlan(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const data = readPlan(raw);
  const clash = await db.carePlan.findFirst({ where: { name: data.name, id: { not: id } } });
  if (clash) throw new AppError("CONFLICT", "A plan with this name exists.", { name: "Choose another name." });
  await db.carePlan.update({ where: { id }, data });
  await audit(actor, { action: "care.plan_updated", entityType: "CarePlan", entityId: id, details: { feeMinor: data.feeMinor?.toString() ?? "default", allowance: data.allowance, active: data.active } });
}
export async function ensureDefaultPlan() {
  const any = await db.carePlan.findFirst({ select: { id: true } });
  if (any) return;
  const s = await careSettings();
  await db.carePlan.upsert({ where: { name: "Website Care" }, create: { name: "Website Care", description: "Standard annual maintenance for one website.", feeMinor: null, allowance: s.defaultAllowance, inclusions: s.inclusions, exclusions: s.exclusions }, update: {} });
}
export async function listPlans(actor: Actor | null) {
  assertAdmin(actor);
  await ensureDefaultPlan();
  return db.carePlan.findMany({ orderBy: [{ active: "desc" }, { name: "asc" }], include: { _count: { select: { agreements: true } } } });
}

/** End of a term that starts on `start` and lasts `months` calendar months (29 Feb + 12 months = 28 Feb). */
export const termEnd = (start: Date, months = 12) => addMonths(start, months);
