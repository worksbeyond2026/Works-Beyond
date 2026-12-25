import "server-only";
import { z } from "zod";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { env } from "../env";
import { optionalDate, optionalText, parse } from "../validation";
import { assertAdmin, type Actor } from "../auth/policy";
import { notifyClient } from "../notify";
import { checkVersion, fmtDate, httpUrl, lockRow, moneyField, refuseSecrets, today, ymd } from "./common";
import { assertMonitorable } from "./health";
import { serviceKindLabel } from "./types";

/* ─── Digital assets ─────────────────────────────────────────────────────── */

const assetSchema = z.object({
  kind: z.enum(["WEBSITE", "WEB_APP", "MOBILE_APP", "SOFTWARE", "BUSINESS_EMAIL", "SOCIAL_PROFILE", "ANALYTICS", "OTHER"], { message: "Choose what it is." }),
  name: z.string().trim().min(2, "Name it, for example Main website.").max(120),
  url: httpUrl(),
  projectId: optionalText(40),
  description: optionalText(1000),
  launchedOn: optionalDate,
  techStack: optionalText(200),
  repository: optionalText(300),
  deploymentPlatform: optionalText(120),
  deploymentStatus: optionalText(120),
  productionRef: optionalText(200),
  lastMaintenanceOn: optionalDate,
  lastBackupOn: optionalDate,
  lastUpdateOn: optionalDate,
  supportStatus: optionalText(120),
  monitor: z.enum(["on"]).optional().transform((v) => v === "on"),
  internalNotes: optionalText(4000),
  version: z.coerce.number().int().optional(),
});

async function readAsset(tx: Tx, clientId: string, raw: unknown) {
  const v = parse(assetSchema, raw);
  refuseSecrets({ description: v.description, repository: v.repository, productionRef: v.productionRef, internalNotes: v.internalNotes, techStack: v.techStack });
  if (v.projectId && !(await tx.project.findFirst({ where: { id: v.projectId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's projects.", { projectId: "Not this client's project." });
  if (v.monitor) {
    if (v.kind !== "WEBSITE" && v.kind !== "WEB_APP") throw new AppError("INVALID", "Only websites and web applications can be monitored.", { monitor: "Websites only." });
    if (!v.url) throw new AppError("INVALID", "Enter the live address to monitor it.", { url: "The live website address." });
    await assertMonitorable(v.url);
  }
  const t = today();
  for (const k of ["lastMaintenanceOn", "lastBackupOn", "lastUpdateOn"] as const) if (v[k] && v[k] > t) throw new AppError("INVALID", "That date is in the future.", { [k]: "Not in the future." });
  return v;
}

export async function createAsset(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!client) throw notFound("Client");
    const { version: _v, ...v } = await readAsset(tx, clientId, raw);
    void _v;
    const a = await tx.digitalAsset.create({ data: { ...v, projectId: v.projectId ?? null, clientId, createdById: actor.userId }, select: { id: true } });
    await audit(actor, { action: "care.asset_created", entityType: "DigitalAsset", entityId: a.id, clientId, details: { kind: v.kind, name: v.name, monitor: v.monitor } }, tx);
    return a;
  });
}

export async function updateAsset(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "digital_assets", id);
    const cur = await tx.digitalAsset.findUniqueOrThrow({ where: { id } });
    const { version, ...v } = await readAsset(tx, cur.clientId, raw);
    checkVersion(cur.version, version);
    const urlChanged = (v.url ?? null) !== cur.url;
    await tx.digitalAsset.update({ where: { id }, data: { ...v, projectId: v.projectId ?? null, url: v.url ?? null, ...(urlChanged || !v.monitor ? { health: "UNKNOWN", failedRounds: 0, lastCheckedAt: null } : {}), version: { increment: 1 } } });
    await audit(actor, { action: "care.asset_updated", entityType: "DigitalAsset", entityId: id, clientId: cur.clientId, details: { monitor: v.monitor, urlChanged } }, tx);
  });
}

export async function archiveAsset(actor: Actor | null, id: string, archive: boolean) {
  assertAdmin(actor);
  const a = await db.digitalAsset.update({ where: { id }, data: { archivedAt: archive ? new Date() : null, monitor: archive ? false : undefined, version: { increment: 1 } } });
  await audit(actor, { action: archive ? "care.asset_archived" : "care.asset_restored", entityType: "DigitalAsset", entityId: id, clientId: a.clientId });
}

/* ─── Renewable services (domains, hosting, SSL, email, software) ─────────── */

const DOMAIN = /^(?=.{4,253}$)(?!-)([a-z0-9-]{1,63}(?<!-)\.)+[a-z]{2,63}$/;
const serviceSchema = z.object({
  kind: z.enum(["DOMAIN", "HOSTING", "SSL", "BUSINESS_EMAIL", "SOFTWARE", "OTHER"], { message: "Choose the kind of service." }),
  name: z.string().trim().min(2, "Enter the name.").max(200),
  assetId: optionalText(40),
  provider: optionalText(120),
  accountRef: optionalText(120),
  plan: optionalText(120),
  registeredOwner: optionalText(200),
  startedOn: optionalDate,
  expiresOn: optionalDate,
  termMonths: z.string().trim().max(3).optional().transform((v, ctx) => { if (!v) return null; const n = Number(v); if (!Number.isInteger(n) || n < 1 || n > 120) { ctx.addIssue({ code: "custom", message: "Months from 1 to 120." }); return z.NEVER; } return n; }),
  estimated: moneyField("the renewal cost"),
  responsibility: z.enum(["CLIENT", "WORKS_BEYOND"]).default("CLIENT"),
  wbMayRenew: z.enum(["on"]).optional().transform((v) => v === "on"),
  autoRenew: z.enum(["UNKNOWN", "ON", "OFF"]).default("UNKNOWN"),
  manageUrl: httpUrl(),
  nameservers: optionalText(600),
  dnsProvider: optionalText(120),
  status: z.enum(["ACTIVE", "EXPIRED", "CANCELLED", "TRANSFERRED_OUT"]).default("ACTIVE"),
  verificationSource: optionalText(200),
  internalNotes: optionalText(4000),
  version: z.coerce.number().int().optional(),
});

async function readService(tx: Tx, clientId: string, raw: unknown) {
  const v = parse(serviceSchema, raw);
  refuseSecrets({ name: v.name, accountRef: v.accountRef, plan: v.plan, internalNotes: v.internalNotes, registeredOwner: v.registeredOwner, verificationSource: v.verificationSource });
  const name = v.kind === "DOMAIN" ? v.name.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") : v.name;
  if (v.kind === "DOMAIN" && !DOMAIN.test(name)) throw new AppError("INVALID", "Enter the domain name, like example.com.", { name: "Like example.com" });
  if (v.assetId && !(await tx.digitalAsset.findFirst({ where: { id: v.assetId, clientId }, select: { id: true } }))) throw new AppError("INVALID", "Choose one of this client's websites or assets.", { assetId: "Not this client's asset." });
  if (v.startedOn && v.expiresOn && v.expiresOn <= v.startedOn) throw new AppError("INVALID", "The expiry date must be after the start date.", { expiresOn: "After the start date." });
  if (v.wbMayRenew && v.responsibility === "CLIENT") throw new AppError("INVALID", "If the client renews it, Works Beyond cannot also be the one authorised to renew.", { wbMayRenew: "Set responsibility to Works Beyond first." });
  const nameservers = (v.nameservers ?? "").split(/[\s,]+/).map((s) => s.trim().toLowerCase()).filter(Boolean).slice(0, 8);
  const { estimated, nameservers: _n, ...rest } = v;
  void _n;
  return { ...rest, name, nameservers, estimatedMinor: estimated ?? null };
}

/** The open renewal for a service's current expiry date. Created once per date, kept in step with the service. */
export async function syncServiceRenewal(tx: Tx, serviceId: string) {
  const s = await tx.careService.findUniqueOrThrow({ where: { id: serviceId } });
  const open = await tx.renewal.findMany({ where: { serviceId, status: { in: ["UPCOMING", "INVOICED", "PAID"] } } });
  for (const r of open) {
    if (!s.expiresOn || r.dueOn.getTime() !== s.expiresOn.getTime() || s.status !== "ACTIVE") {
      // An expiry date that moved or a service that stopped: a cycle not yet invoiced simply closes.
      if (r.status === "UPCOMING") await tx.renewal.update({ where: { id: r.id }, data: { status: "CANCELLED", note: s.status !== "ACTIVE" ? `Service ${s.status.toLowerCase()}` : "Expiry date changed", version: { increment: 1 } } });
    }
  }
  if (s.status !== "ACTIVE" || !s.expiresOn) return;
  await tx.renewal.upsert({
    where: { serviceId_dueOn: { serviceId, dueOn: s.expiresOn } },
    create: { clientId: s.clientId, category: s.kind, serviceId, dueOn: s.expiresOn, amountMinor: s.estimatedMinor, currency: s.currency, responsibility: s.responsibility },
    update: {},
  });
  // Keep the amount and responsibility of a cycle that has not been invoiced in step with the service.
  await tx.renewal.updateMany({ where: { serviceId, dueOn: s.expiresOn, status: "UPCOMING" }, data: { amountMinor: s.estimatedMinor, responsibility: s.responsibility } });
}

export async function createService(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    if (!(await tx.client.findUnique({ where: { id: clientId }, select: { id: true } }))) throw notFound("Client");
    const { version: _v, ...v } = await readService(tx, clientId, raw);
    void _v;
    const s = await tx.careService.create({ data: { ...v, assetId: v.assetId ?? null, clientId, lastVerifiedOn: v.expiresOn && v.verificationSource ? today() : null, createdById: actor.userId }, select: { id: true } });
    await syncServiceRenewal(tx, s.id);
    await audit(actor, { action: "care.service_created", entityType: "CareService", entityId: s.id, clientId, details: { kind: v.kind, name: v.name, expiresOn: v.expiresOn ? ymd(v.expiresOn) : null } }, tx);
    return s;
  });
}

export async function updateService(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "care_services", id);
    const cur = await tx.careService.findUniqueOrThrow({ where: { id } });
    const { version, ...v } = await readService(tx, cur.clientId, raw);
    checkVersion(cur.version, version);
    const dateChanged = (v.expiresOn?.getTime() ?? null) !== (cur.expiresOn?.getTime() ?? null);
    await tx.careService.update({ where: { id }, data: { ...v, assetId: v.assetId ?? null, ...(dateChanged && v.verificationSource ? { lastVerifiedOn: today() } : {}), version: { increment: 1 } } });
    await syncServiceRenewal(tx, id);
    await audit(actor, { action: "care.service_updated", entityType: "CareService", entityId: id, clientId: cur.clientId, details: { expiresFrom: cur.expiresOn ? ymd(cur.expiresOn) : null, expiresTo: v.expiresOn ? ymd(v.expiresOn) : null, status: v.status } }, tx);
  });
}

/**
 * Confirms that an external renewal really happened: the provider's new expiry date, and where it was
 * seen. This (never a payment) completes the renewal, then the next cycle opens on the new date.
 */
const verifySchema = z.object({ newExpiresOn: optionalDate, evidence: z.string().trim().min(3, "Say where you saw the new date, for example the registrar's dashboard.").max(500), version: z.coerce.number().int().optional() });
export async function confirmRenewal(actor: Actor | null, renewalId: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(verifySchema, raw);
  refuseSecrets({ evidence: v.evidence });
  await db.$transaction(async (tx) => {
    await lockRow(tx, "renewals", renewalId);
    const r = await tx.renewal.findUniqueOrThrow({ where: { id: renewalId }, include: { service: true } });
    checkVersion(r.version, v.version);
    if (!r.service) throw new AppError("CONFLICT", "AMC renewals complete when the new maintenance year is paid and confirmed.");
    if (r.status === "COMPLETED" || r.status === "CANCELLED") throw new AppError("CONFLICT", "This renewal is already closed.");
    if (!v.newExpiresOn) throw new AppError("INVALID", "Enter the new expiry date the provider shows.", { newExpiresOn: "The new expiry date." });
    if (v.newExpiresOn <= r.dueOn) throw new AppError("INVALID", "The new expiry date must be later than the old one.", { newExpiresOn: `After ${fmtDate(r.dueOn)}.` });
    await tx.renewal.update({ where: { id: renewalId }, data: { status: "COMPLETED", completedAt: new Date(), completedById: actor.userId, newExpiresOn: v.newExpiresOn, evidence: v.evidence, version: { increment: 1 } } });
    await lockRow(tx, "care_services", r.service.id);
    await tx.careService.update({ where: { id: r.service.id }, data: { expiresOn: v.newExpiresOn, status: "ACTIVE", lastVerifiedOn: today(), verificationSource: v.evidence, version: { increment: 1 } } });
    await syncServiceRenewal(tx, r.service.id);
    await tx.notification.updateMany({ where: { href: `/admin/renewals/${renewalId}`, resolvedAt: null }, data: { resolvedAt: new Date() } });
    const label = serviceKindLabel[r.service.kind] ?? "Service";
    await notifyClient(tx, r.clientId, {
      kind: "care.renewed", title: `Renewed: ${r.service.name}`, body: `Now valid until ${fmtDate(v.newExpiresOn)}`, href: "/portal/care", key: `renewal:${renewalId}:done`,
      email: { subject: `${label} renewed: ${r.service.name}`, heading: `${label} renewed`, intro: `${r.service.name} has been renewed. The provider now shows it valid until ${fmtDate(v.newExpiresOn)}.`, cta: "See your website care" },
    });
    await audit(actor, { action: "care.renewal_confirmed", entityType: "Renewal", entityId: renewalId, clientId: r.clientId, details: { serviceId: r.service.id, from: ymd(r.dueOn), to: ymd(v.newExpiresOn) } }, tx);
  });
}

/* ─── Domain registration data (RDAP) ─────────────────────────────────────── */

/**
 * Looks up a domain's expiry in public registration data. Only a suggestion: the owner checks it and
 * saves it. Many registries hide or omit the date, so "not found" is a normal answer.
 */
export async function rdapLookup(actor: Actor | null, serviceId: string) {
  assertAdmin(actor);
  const s = await db.careService.findUnique({ where: { id: serviceId }, select: { kind: true, name: true } });
  if (!s || s.kind !== "DOMAIN" || !DOMAIN.test(s.name)) throw new AppError("INVALID", "Only domain names can be looked up.");
  const base = (env.RDAP_BASE_URL ?? "https://rdap.org").replace(/\/$/, "");
  try {
    const res = await fetch(`${base}/domain/${encodeURIComponent(s.name)}`, { headers: { accept: "application/rdap+json" }, redirect: "follow", signal: AbortSignal.timeout(8000) });
    if (res.status === 404) return { found: false as const, message: "The registry has no public record for this domain." };
    if (!res.ok) return { found: false as const, message: `The registry answered ${res.status}. Check the date with the registrar.` };
    const text = await res.text();
    if (text.length > 200_000) return { found: false as const, message: "The registry answer was too large." };
    const j = JSON.parse(text) as { events?: { eventAction?: string; eventDate?: string }[]; entities?: { roles?: string[]; vcardArray?: unknown[] }[] };
    const exp = j.events?.find((e) => e.eventAction === "expiration")?.eventDate;
    const reg = j.events?.find((e) => e.eventAction === "registration")?.eventDate;
    const registrar = (j.entities?.find((e) => e.roles?.includes("registrar"))?.vcardArray?.[1] as unknown[] | undefined)?.find((x) => Array.isArray(x) && x[0] === "fn") as unknown[] | undefined;
    if (!exp || Number.isNaN(Date.parse(exp))) return { found: false as const, message: "The registry does not publish an expiry date for this domain. Check it with the registrar." };
    return { found: true as const, expiresOn: exp.slice(0, 10), registeredOn: reg && !Number.isNaN(Date.parse(reg)) ? reg.slice(0, 10) : null, registrar: typeof registrar?.[3] === "string" ? (registrar[3] as string).slice(0, 120) : null, source: `RDAP via ${new URL(base).hostname}, ${ymd(today())}` };
  } catch {
    return { found: false as const, message: "The registration data service did not answer. Try again later or check with the registrar." };
  }
}

/* ─── Reads ──────────────────────────────────────────────────────────────── */

export async function clientCare(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const [assets, services, agreements, projects] = await Promise.all([
    db.digitalAsset.findMany({ where: { clientId }, orderBy: [{ archivedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }], include: { project: { select: { name: true } } } }),
    db.careService.findMany({ where: { clientId }, orderBy: [{ status: "asc" }, { expiresOn: { sort: "asc", nulls: "first" } }], include: { asset: { select: { name: true } }, renewals: { where: { status: { in: ["UPCOMING", "INVOICED", "PAID"] } }, select: { id: true, status: true, dueOn: true } } } }),
    db.careAgreement.findMany({ where: { clientId }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    db.project.findMany({ where: { clientId }, select: { id: true, name: true }, orderBy: { createdAt: "desc" } }),
  ]);
  return { assets, services, agreementIds: agreements.map((a) => a.id), projects };
}

export async function getAsset(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const a = await db.digitalAsset.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true } }, project: { select: { id: true, name: true } },
      services: { orderBy: { expiresOn: { sort: "asc", nulls: "first" } } },
      checks: { orderBy: { checkedAt: "desc" }, take: 30 },
      activities: { orderBy: [{ performedOn: "desc" }, { createdAt: "desc" }], take: 30 },
      coverage: { include: { agreement: { select: { id: true, reference: true, title: true } } } },
    },
  });
  if (!a) throw notFound("Asset");
  return a;
}

export async function getService(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const s = await db.careService.findUnique({ where: { id }, include: { client: { select: { id: true, companyName: true } }, asset: { select: { id: true, name: true } }, renewals: { orderBy: { dueOn: "desc" }, include: { invoice: { select: { id: true, number: true, status: true } } } } } });
  if (!s) throw notFound("Service");
  return s;
}
