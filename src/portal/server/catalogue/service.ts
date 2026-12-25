import "server-only";
import { z } from "zod";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { parseMoney } from "../money";
import { optionalText, parse } from "../validation";

const moneyField = z.string().optional().transform((v, ctx) => {
  try {
    return parseMoney(v);
  } catch (e) {
    ctx.addIssue({ code: "custom", message: (e as Error).message });
    return z.NEVER;
  }
});

const serviceSchema = z.object({
  name: z.string().trim().min(2, "Enter a service name.").max(80),
  summary: optionalText(400),
  active: z.boolean(),
});

const packageSchema = z.object({
  name: z.string().trim().min(2, "Enter a package name.").max(100),
  description: optionalText(1000),
  price: moneyField,
  billingType: z.enum(["ONE_TIME", "MONTHLY", "HOURLY"]),
  inclusions: z.string().max(4000).optional().transform((v) => (v ?? "").split("\n").map((l) => l.trim()).filter(Boolean).slice(0, 40)),
  timelineDays: z.string().optional().transform((v, ctx) => {
    if (!v?.trim()) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 1 || n > 3650) { ctx.addIssue({ code: "custom", message: "Enter whole working days, 1 or more." }); return z.NEVER; }
    return n;
  }),
  active: z.boolean(),
});

export async function listServices(actor: Actor | null) {
  assertAdmin(actor);
  return db.service.findMany({
    orderBy: { sortOrder: "asc" },
    include: { packages: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] }, _count: { select: { projects: true } } },
  });
}

/** Active services for pickers (project forms). */
export async function activeServices(actor: Actor | null) {
  assertAdmin(actor);
  return db.service.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true } });
}

export async function getService(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const s = await db.service.findUnique({ where: { id }, include: { packages: { orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] } } });
  if (!s) throw notFound("Service");
  return s;
}

export async function updateService(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(serviceSchema, raw);
  await db.$transaction(async (tx) => {
    const r = await tx.service.updateMany({ where: { id }, data: input });
    if (!r.count) throw notFound("Service");
    await audit(actor, { action: "service.updated", entityType: "Service", entityId: id }, tx);
  });
}

export async function savePackage(actor: Actor | null, serviceId: string, packageId: string | null, raw: unknown) {
  assertAdmin(actor);
  const p = parse(packageSchema, raw);
  const data = { name: p.name, description: p.description ?? null, priceMinor: p.price, billingType: p.billingType, inclusions: p.inclusions, timelineDays: p.timelineDays, active: p.active };
  await db.$transaction(async (tx) => {
    const svc = await tx.service.findUnique({ where: { id: serviceId }, select: { id: true } });
    if (!svc) throw notFound("Service");
    if (packageId) {
      const r = await tx.servicePackage.updateMany({ where: { id: packageId, serviceId }, data });
      if (!r.count) throw notFound("Package");
      await audit(actor, { action: "service.package.updated", entityType: "ServicePackage", entityId: packageId }, tx);
    } else {
      const count = await tx.servicePackage.count({ where: { serviceId } });
      if (count >= 30) throw new AppError("INVALID", "A service can have up to 30 packages.");
      const created = await tx.servicePackage.create({ data: { ...data, serviceId, sortOrder: count + 1 }, select: { id: true } });
      await audit(actor, { action: "service.package.created", entityType: "ServicePackage", entityId: created.id }, tx);
    }
  });
}
