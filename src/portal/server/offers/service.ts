import "server-only";
import { careOnOfferAnswered } from "../care/hooks";
import { createHash } from "node:crypto";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { company } from "../company";
import { nextNumber, formatRef } from "../numbering";
import { queueEmail } from "../email/send";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { optionalText, parse } from "../validation";
import { formatMoney, parseMoney } from "../money";
import { getBusinessProfile, taxReady } from "../settings/service";
import { appendSystemDocumentVersion } from "../documents/service";
import { parsePercent, parseQuantity, priceOffer, PricingError, type Priced } from "./pricing";
import { offerMarkup } from "./render";
import { offerKindLabel, proposalSections, type Sections, type Snapshot } from "./types";

const MAX_ITEMS = 60;

/** Today's date in India as yyyy-mm-dd, and as the UTC midnight Date that @db.Date columns use. */
export function todayIST() {
  const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  return { ymd, date: new Date(`${ymd}T00:00:00Z`) };
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * 86_400_000);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** Stable JSON (sorted keys) so the same content always hashes the same. */
function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v as object).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;
  return JSON.stringify(v);
}
export const snapshotHash = (s: Snapshot) => createHash("sha256").update(canonical(s)).digest("hex");

/* ─── Draft input ─────────────────────────────────────────────────────────── */

const billing = z.enum(["ONE_TIME", "MONTHLY", "HOURLY"]);
const itemSchema = z.object({
  name: z.string().trim().max(200),
  description: z.string().trim().max(1000).optional(),
  quantity: z.string().trim().max(12).optional(),
  unit: z.string().trim().max(20).optional(),
  discount: z.string().trim().max(8).optional(),
  billingType: billing.default("ONE_TIME"),
  optional: z.boolean().default(false),
  serviceId: z.string().max(40).optional(),
  packageId: z.string().max(40).optional(),
});

const draftSchema = z.object({
  title: z.string().trim().min(2, "Enter a title.").max(200),
  projectId: z.string().max(40).optional().transform((v) => v || undefined),
  validUntil: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a date."),
  discount: z.string().trim().max(20).optional(),
  taxMode: z.enum(["NONE", "GST_INTRA", "GST_INTER"]).default("NONE"),
  taxRate: z.string().trim().max(6).optional(),
  schedule: z.string().max(2000).optional(),
  terms: optionalText(12000),
  paymentTerms: optionalText(6000),
  internalNotes: optionalText(6000),
  sections: z.record(z.string(), z.string().max(12000)).default({}),
  items: z.array(itemSchema).max(MAX_ITEMS, `At most ${MAX_ITEMS} lines.`).default([]),
  version: z.coerce.number().int().min(1),
});

type Draft = {
  title: string; projectId?: string; validUntil: Date; discountMinor: bigint; taxMode: "NONE" | "GST_INTRA" | "GST_INTER"; taxRateBps: number;
  schedule: { label: string; percentBps: number }[]; terms?: string; paymentTerms?: string; internalNotes?: string; sections: Sections;
  items: { name: string; description: string | null; quantityMilli: number; unitMinor: bigint; discountBps: number; billingType: "ONE_TIME" | "MONTHLY" | "HOURLY"; optional: boolean; serviceId: string | null; packageId: string | null }[];
  version: number;
};

/** Turns the submitted form into exact values; every error names its field. */
function readDraft(raw: unknown): Draft {
  const v = parse(draftSchema, raw);
  const fields: Record<string, string> = {};
  const validUntil = new Date(`${v.validUntil}T00:00:00Z`);
  if (Number.isNaN(validUntil.getTime())) fields.validUntil = "Choose a valid date.";
  let discountMinor = 0n;
  try { discountMinor = parseMoney(v.discount) ?? 0n; } catch (e) { fields.discount = (e as Error).message; }
  const taxRateBps = v.taxMode === "NONE" ? 0 : (parsePercent(v.taxRate ?? "", 50) ?? -1);
  if (taxRateBps < 0 || (v.taxMode !== "NONE" && taxRateBps === 0)) fields.taxRate = "Enter the GST rate, like 18.";
  const schedule: Draft["schedule"] = [];
  for (const [i, line] of (v.schedule ?? "").split(/\r?\n/).map((l) => l.trim()).filter(Boolean).entries()) {
    const m = line.match(/^(.+?)\s*\|\s*(\d{1,3}(?:\.\d{1,2})?)\s*%?$/);
    const bps = m ? parsePercent(m[2]!) : null;
    if (!m || bps === null || bps === 0) { fields.schedule = `Line ${i + 1}: write it as "Advance | 50".`; break; }
    schedule.push({ label: m[1]!.slice(0, 120), percentBps: bps });
  }
  const items: Draft["items"] = [];
  v.items.forEach((it, i) => {
    const blank = !it.name && !it.unit && !it.description;
    if (blank) return;
    const n = i + 1;
    if (!it.name) { fields[`items.${i}.name`] = `Line ${n} needs a name.`; return; }
    const quantityMilli = parseQuantity(it.quantity || "1");
    if (quantityMilli === null) { fields[`items.${i}.quantity`] = `Line ${n}: enter a quantity like 1 or 1.5.`; return; }
    let unitMinor: bigint | null = null;
    try { unitMinor = parseMoney(it.unit); } catch (e) { fields[`items.${i}.unit`] = `Line ${n}: ${(e as Error).message}`; return; }
    if (unitMinor === null) { fields[`items.${i}.unit`] = `Line ${n} needs a price.`; return; }
    const discountBps = parsePercent(it.discount ?? "");
    if (discountBps === null) { fields[`items.${i}.discount`] = `Line ${n}: enter a discount like 10.`; return; }
    items.push({ name: it.name, description: it.description || null, quantityMilli, unitMinor, discountBps, billingType: it.billingType, optional: it.optional, serviceId: it.serviceId || null, packageId: it.packageId || null });
  });
  const sections: Sections = {};
  for (const [k] of proposalSections) { const t = v.sections[k]?.trim(); if (t) sections[k] = t; }
  if (Object.keys(fields).length) throw new AppError("INVALID", Object.values(fields)[0]!, fields);
  return { title: v.title, projectId: v.projectId, validUntil, discountMinor, taxMode: v.taxMode, taxRateBps: Math.max(0, taxRateBps), schedule, terms: v.terms, paymentTerms: v.paymentTerms, internalNotes: v.internalNotes, sections, items, version: v.version };
}

function price(d: { items: Draft["items"]; discountMinor: bigint; taxMode: Draft["taxMode"]; taxRateBps: number; schedule: Draft["schedule"] }): Priced {
  try {
    return priceOffer({ lines: d.items, discountMinor: d.discountMinor, taxMode: d.taxMode, taxRateBps: d.taxRateBps, schedule: d.schedule });
  } catch (e) {
    if (e instanceof PricingError) throw new AppError("INVALID", e.message, e.field ? { [e.field]: e.message } : undefined);
    throw e;
  }
}

const OPEN = ["SENT", "VIEWED"] as const;
const EDITABLE = ["DRAFT", "SENT", "VIEWED", "REJECTED", "EXPIRED"];

async function lockOffer(tx: Tx, id: string) {
  const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM offers WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Offer");
  return tx.offer.findUniqueOrThrow({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } }, client: { select: { companyName: true, reference: true, gstin: true, state: true, status: true, contacts: { where: { isPrimary: true }, take: 1, select: { name: true } } } }, project: { select: { name: true, reference: true } } } });
}

/* ─── Admin: create, edit, duplicate ──────────────────────────────────────── */

const createSchema = z.object({
  kind: z.enum(["PROPOSAL", "QUOTATION"]),
  clientId: z.string().min(1, "Choose a client.").max(40),
  projectId: z.string().max(40).optional().transform((v) => v || undefined),
  title: optionalText(200),
  templateId: z.string().max(40).optional().transform((v) => v || undefined),
});

export async function createOffer(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(createSchema, raw);
  const profile = await getBusinessProfile();
  return db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: input.clientId }, select: { status: true, companyName: true, state: true } });
    if (!client) throw new AppError("INVALID", "Choose a client.", { clientId: "Choose a client." });
    if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    if (input.projectId && !(await tx.project.findFirst({ where: { id: input.projectId, clientId: input.clientId }, select: { id: true } }))) {
      throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });
    }
    const tpl = input.templateId ? await tx.offerTemplate.findUnique({ where: { id: input.templateId } }) : null;
    if (input.templateId && (!tpl || tpl.kind !== input.kind)) throw new AppError("INVALID", "Choose a template of the same kind.", { templateId: "Choose a template of the same kind." });
    const ready = taxReady(profile);
    const sameState = !!client.state && !!profile.state && client.state.trim().toLowerCase() === profile.state.trim().toLowerCase();
    const prefix = input.kind === "PROPOSAL" ? "WB-PR" : "WB-Q";
    const reference = formatRef(prefix, await nextNumber(tx, input.kind === "PROPOSAL" ? "proposal" : "quotation"));
    const tplItems = (tpl?.items ?? []) as { name: string; description?: string | null; quantityMilli?: number; unitMinor?: string; discountBps?: number; billingType?: "ONE_TIME" | "MONTHLY" | "HOURLY"; optional?: boolean; serviceId?: string | null }[];
    const o = await tx.offer.create({
      data: {
        reference, kind: input.kind, clientId: input.clientId, projectId: input.projectId,
        title: input.title ?? `${offerKindLabel[input.kind]} for ${client.companyName}`,
        sections: (tpl?.sections ?? {}) as Prisma.InputJsonValue,
        validUntil: addDays(todayIST().date, profile.offerValidityDays),
        taxMode: ready ? (sameState ? "GST_INTRA" : "GST_INTER") : "NONE",
        taxRateBps: ready ? profile.defaultTaxRateBps! : 0,
        paymentSchedule: (tpl?.paymentSchedule ?? []) as Prisma.InputJsonValue,
        terms: tpl?.terms ?? profile.defaultTerms, paymentTerms: tpl?.paymentTerms ?? profile.defaultPaymentTerms,
        createdById: actor.userId,
        items: { create: tplItems.slice(0, MAX_ITEMS).map((it, i) => ({ name: it.name, description: it.description ?? null, quantityMilli: it.quantityMilli ?? 1000, unitMinor: BigInt(it.unitMinor ?? "0"), discountBps: it.discountBps ?? 0, billingType: it.billingType ?? "ONE_TIME", optional: it.optional ?? false, serviceId: it.serviceId ?? null, sortOrder: i })) },
      },
      select: { id: true, reference: true },
    });
    await audit(actor, { action: "offer.created", entityType: "Offer", entityId: o.id, clientId: input.clientId, details: { reference, kind: input.kind, template: tpl?.name ?? null } }, tx);
    return o;
  });
}

export async function saveOfferDraft(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const d = readDraft(raw);
  const profile = await getBusinessProfile();
  if (d.taxMode !== "NONE" && !taxReady(profile)) throw new AppError("INVALID", "Record your GST registration in Settings before adding GST.", { taxMode: "Add your GSTIN and rate in Settings first." });
  price(d); // validates totals, discount and schedule
  await db.$transaction(async (tx) => {
    const o = await lockOffer(tx, id);
    if (o.version !== d.version) throw new AppError("CONFLICT", "Someone else changed this. Reload and try again.");
    if (!EDITABLE.includes(o.status)) throw new AppError("CONFLICT", o.status === "ACCEPTED" ? "This offer is accepted and cannot change. Duplicate it to propose changes." : "This offer is closed.");
    if (d.projectId && !(await tx.project.findFirst({ where: { id: d.projectId, clientId: o.clientId }, select: { id: true } }))) throw new AppError("INVALID", "That project belongs to another client.", { projectId: "Choose one of this client's projects." });
    const serviceIds = [...new Set(d.items.map((i) => i.serviceId).filter(Boolean))] as string[];
    if (serviceIds.length && (await tx.service.count({ where: { id: { in: serviceIds } } })) !== serviceIds.length) throw new AppError("INVALID", "A line refers to an unknown service.");
    await tx.offerItem.deleteMany({ where: { offerId: id } });
    if (d.items.length) await tx.offerItem.createMany({ data: d.items.map((it, i) => ({ ...it, offerId: id, sortOrder: i })) });
    await tx.offer.update({
      where: { id },
      data: {
        title: d.title, projectId: d.projectId ?? null, validUntil: d.validUntil, discountMinor: d.discountMinor, taxMode: d.taxMode, taxRateBps: d.taxRateBps,
        paymentSchedule: d.schedule as Prisma.InputJsonValue, terms: d.terms ?? null, paymentTerms: d.paymentTerms ?? null, internalNotes: d.internalNotes ?? null,
        sections: (o.kind === "PROPOSAL" ? d.sections : {}) as Prisma.InputJsonValue, draftChanged: true, version: { increment: 1 },
      },
    });
    await audit(actor, { action: "offer.draft.saved", entityType: "Offer", entityId: id, clientId: o.clientId, details: { items: d.items.length, discountMinor: d.discountMinor.toString() } }, tx);
  });
}

function draftOf(o: Awaited<ReturnType<typeof lockOffer>>) {
  return {
    items: o.items.map((i) => ({ name: i.name, description: i.description, quantityMilli: i.quantityMilli, unitMinor: i.unitMinor, discountBps: i.discountBps, billingType: i.billingType, optional: i.optional, serviceId: i.serviceId, packageId: i.packageId })),
    discountMinor: o.discountMinor, taxMode: o.taxMode, taxRateBps: o.taxRateBps, schedule: (o.paymentSchedule ?? []) as Draft["schedule"],
  };
}

function buildSnapshot(o: Awaited<ReturnType<typeof lockOffer>>, version: number, p: Priced, profile: Awaited<ReturnType<typeof getBusinessProfile>>): Snapshot {
  const t = (g: Priced["oneTime"]) => ({ subtotalMinor: String(g.subtotalMinor), discountMinor: String(g.discountMinor), taxableMinor: String(g.taxableMinor), tax: g.tax.map((x) => ({ label: x.label, rateBps: x.rateBps, amountMinor: String(x.amountMinor) })), taxMinor: String(g.taxMinor), totalMinor: String(g.totalMinor) });
  return {
    kind: o.kind, reference: o.reference, version, title: o.title, issuedOn: todayIST().ymd, validUntil: ymd(o.validUntil),
    client: { companyName: o.client.companyName, reference: o.client.reference, contactName: o.client.contacts[0]?.name ?? null, gstin: o.client.gstin, state: o.client.state },
    project: o.project ? { name: o.project.name, reference: o.project.reference } : null,
    company: { name: company.name, legalName: profile.legalName, gstin: o.taxMode !== "NONE" ? profile.gstin : null, state: profile.state, email: company.email, phone: company.phone, website: company.website },
    sections: (o.kind === "PROPOSAL" ? o.sections : {}) as Sections,
    currency: o.currency,
    lines: p.lines.map((l, i) => ({ name: l.name, description: l.description ?? null, serviceId: o.items[i]?.serviceId ?? null, quantityMilli: l.quantityMilli, unitMinor: String(l.unitMinor), discountBps: l.discountBps, billingType: l.billingType, optional: l.optional, amountMinor: String(l.amountMinor), discountMinor: String(l.discountMinor), totalMinor: String(l.totalMinor) })),
    oneTime: t(p.oneTime), monthly: t(p.monthly), hourlyLines: p.hourlyLines, optionalMinor: String(p.optionalMinor),
    taxMode: o.taxMode, taxRateBps: o.taxRateBps,
    schedule: p.schedule.map((x) => ({ label: x.label, percentBps: x.percentBps, amountMinor: String(x.amountMinor) })),
    terms: o.terms, paymentTerms: o.paymentTerms,
  };
}

/** Server preview of the current draft, with server computed totals. */
export async function previewDraft(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const profile = await getBusinessProfile();
  return db.$transaction(async (tx) => {
    const o = await lockOffer(tx, id);
    try {
      const p = priceOffer({ lines: draftOf(o).items, discountMinor: o.discountMinor, taxMode: o.taxMode, taxRateBps: o.taxRateBps, schedule: draftOf(o).schedule });
      return { ok: true as const, markup: offerMarkup(buildSnapshot(o, (o.sentVersion ?? 0) + 1, p, profile)), priced: p };
    } catch (e) {
      return { ok: false as const, error: e instanceof Error ? e.message : "Cannot price this draft." };
    }
  });
}

/* ─── Admin: send, withdraw ───────────────────────────────────────────────── */

export async function sendOffer(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const profile = await getBusinessProfile();
  return db.$transaction(async (tx) => {
    const o = await lockOffer(tx, id);
    if (!EDITABLE.includes(o.status)) throw new AppError("CONFLICT", "This offer cannot be sent.");
    if (o.client.status === "ARCHIVED") throw new AppError("CONFLICT", "This client is archived.");
    if (!o.draftChanged) throw new AppError("CONFLICT", "Nothing changed since the last version was sent.");
    if (o.taxMode !== "NONE" && !taxReady(profile)) throw new AppError("CONFLICT", "GST is selected but your GST registration is not recorded in Settings.");
    if (o.validUntil.getTime() < todayIST().date.getTime()) throw new AppError("INVALID", "The validity date has passed. Choose a later date.", { validUntil: "Choose today or later." });
    if (o.kind === "QUOTATION" && !o.items.some((i) => !i.optional)) throw new AppError("INVALID", "Add at least one priced line before sending.");
    if (o.kind === "PROPOSAL" && !Object.values((o.sections ?? {}) as Sections).some((t) => t?.trim())) throw new AppError("INVALID", "Write at least one section before sending.");
    if (o.items.some((i) => i.unitMinor === 0n && !i.optional)) throw new AppError("INVALID", "A line has no price. Enter a price or remove it.");
    // Someone must be able to answer it: any contact who is not turned off can, by a link.
    if (!(await tx.clientContact.count({ where: { clientId: o.clientId, status: { not: "DISABLED" } } }))) throw new AppError("CONFLICT", "This client has no contacts yet, so no one could accept it. Add a contact first.");
    const contacts = await tx.clientContact.findMany({ where: { clientId: o.clientId, status: "ACTIVE", userId: { not: null } }, select: { id: true, name: true, email: true, userId: true } });

    const p = price(draftOf(o));
    const version = (o.sentVersion ?? 0) + 1;
    const snapshot = buildSnapshot(o, version, p, profile);
    const hash = snapshotHash(snapshot);
    const doc = await appendSystemDocumentVersion(tx, {
      documentId: o.documentId, type: o.kind === "PROPOSAL" ? "SERVICE_PROPOSAL" : "QUOTATION", title: o.title, clientId: o.clientId, projectId: o.projectId,
      body: offerMarkup(snapshot), data: { offer: o.reference, version, contentHash: hash, issuedOn: `${snapshot.issuedOn}T00:00:00Z`, validUntil: `${snapshot.validUntil}T00:00:00Z`, total: formatMoney(p.oneTime.totalMinor, o.currency)! + (p.monthly.totalMinor > 0n ? ` + ${formatMoney(p.monthly.totalMinor, o.currency)} a month` : "") } as Prisma.InputJsonValue, actorId: actor.userId,
    });
    await tx.offerVersion.updateMany({ where: { offerId: id, status: { in: [...OPEN] } }, data: { status: "SUPERSEDED" } });
    await tx.offerVersion.create({
      data: { offerId: id, version, snapshot: snapshot as unknown as Prisma.InputJsonValue, contentHash: hash, oneTimeTotalMinor: p.oneTime.totalMinor, monthlyTotalMinor: p.monthly.totalMinor, validUntil: o.validUntil, documentVersionId: doc.documentVersionId, sentById: actor.userId },
    });
    await tx.offer.update({ where: { id }, data: { status: "SENT", sentVersion: version, draftChanged: false, documentId: doc.documentId, version: { increment: 1 } } });
    const kind = offerKindLabel[o.kind];
    for (const c of contacts) {
      const key = `offer-sent:${id}:${version}:${c.id}`;
      await tx.notification.create({ data: { userId: c.userId!, kind: "offer.sent", title: `${kind}: ${o.title}`, body: `${o.reference} is ready for your review`, href: `/portal/offers/${id}`, dedupeKey: key } });
      await queueEmail(tx, { template: "offer.sent", to: c.email, clientId: o.clientId, dedupeKey: key, data: { name: c.name, kind, title: o.title, reference: o.reference, revised: version > 1, validUntil: new Intl.DateTimeFormat("en-IN", { timeZone: "UTC", dateStyle: "long" }).format(o.validUntil), url: `${env.PORTAL_URL}/portal/offers/${id}` } });
    }
    await audit(actor, { action: "offer.sent", entityType: "Offer", entityId: id, clientId: o.clientId, details: { version, contentHash: hash, totalMinor: p.oneTime.totalMinor.toString() } }, tx);
    return { version, emailed: contacts.length };
  });
}

export async function withdrawOffer(actor: Actor | null, id: string) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const o = await lockOffer(tx, id);
    if (o.status === "ACCEPTED") throw new AppError("CONFLICT", "An accepted offer cannot be withdrawn.");
    if (o.status === "WITHDRAWN") return;
    await tx.offerVersion.updateMany({ where: { offerId: id, status: { in: [...OPEN] } }, data: { status: "WITHDRAWN" } });
    await tx.offer.update({ where: { id }, data: { status: "WITHDRAWN", version: { increment: 1 } } });
    if (o.documentId) await tx.document.update({ where: { id: o.documentId }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    await audit(actor, { action: "offer.withdrawn", entityType: "Offer", entityId: id, clientId: o.clientId }, tx);
  });
}

export async function duplicateOffer(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { clientId, kind } = parse(z.object({ clientId: z.string().max(40).optional().transform((v) => v || undefined), kind: z.enum(["PROPOSAL", "QUOTATION"]).optional() }), raw);
  const src = await db.offer.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
  if (!src) throw notFound("Offer");
  const target = clientId ?? src.clientId;
  const created = await createOffer(actor, { kind: kind ?? src.kind, clientId: target, projectId: target === src.clientId ? (src.projectId ?? undefined) : undefined, title: src.status === "ACCEPTED" ? `Change to ${src.reference}: ${src.title}`.slice(0, 200) : `${src.title} (copy)`.slice(0, 200) });
  await db.$transaction(async (tx) => {
    await tx.offer.update({
      where: { id: created.id },
      data: { sections: src.sections as Prisma.InputJsonValue, discountMinor: src.discountMinor, paymentSchedule: src.paymentSchedule as Prisma.InputJsonValue, terms: src.terms, paymentTerms: src.paymentTerms, parentOfferId: src.id },
    });
    if (src.items.length) await tx.offerItem.createMany({ data: src.items.map(({ id: _id, offerId: _o, ...it }) => ({ ...it, offerId: created.id })) });
    await audit(actor, { action: "offer.duplicated", entityType: "Offer", entityId: created.id, clientId: target, details: { from: src.reference } }, tx);
  });
  return created;
}

export async function saveAsTemplate(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { name } = parse(z.object({ name: z.string().trim().min(2, "Name the template.").max(120) }), raw);
  const o = await db.offer.findUnique({ where: { id }, include: { items: { orderBy: { sortOrder: "asc" } } } });
  if (!o) throw notFound("Offer");
  const t = await db.offerTemplate.create({
    data: {
      kind: o.kind, name, sections: o.sections as Prisma.InputJsonValue, terms: o.terms, paymentTerms: o.paymentTerms, paymentSchedule: o.paymentSchedule as Prisma.InputJsonValue,
      items: o.items.map((i) => ({ name: i.name, description: i.description, quantityMilli: i.quantityMilli, unitMinor: String(i.unitMinor), discountBps: i.discountBps, billingType: i.billingType, optional: i.optional, serviceId: i.serviceId })) as Prisma.InputJsonValue,
    },
    select: { id: true },
  });
  await audit(actor, { action: "offer.template.saved", entityType: "OfferTemplate", entityId: t.id, details: { name, from: o.reference } });
}

export async function addAdminNote(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const { body } = parse(z.object({ body: z.string().trim().min(1, "Write a reply.").max(4000) }), raw);
  await db.$transaction(async (tx) => {
    const o = await tx.offer.findUnique({ where: { id }, select: { clientId: true, title: true, reference: true } });
    if (!o) throw notFound("Offer");
    const user = await tx.user.findUniqueOrThrow({ where: { id: actor.userId }, select: { name: true } });
    await tx.offerFeedback.create({ data: { offerId: id, authorId: actor.userId, authorName: user.name ?? "Works Beyond", fromClient: false, body } });
    const contacts = await tx.clientContact.findMany({ where: { clientId: o.clientId, status: "ACTIVE", userId: { not: null } }, select: { userId: true } });
    for (const c of contacts) await tx.notification.create({ data: { userId: c.userId!, kind: "offer.reply", title: `Reply on ${o.reference}`, body: body.slice(0, 140), href: `/portal/offers/${id}` } });
    await audit(actor, { action: "offer.reply", entityType: "Offer", entityId: id, clientId: o.clientId }, tx);
  });
}

/* ─── Conversion into project scope ───────────────────────────────────────── */

/**
 * Turns an accepted offer into project scope exactly once: links or creates the project, adds the
 * services from the accepted lines and sets the agreed budget. Invoices (Phase 6) read the accepted
 * version directly, so nothing is copied twice.
 */
export async function convertToProject(actor: Actor | null, id: string) {
  assertAdmin(actor);
  return db.$transaction(async (tx) => {
    const o = await lockOffer(tx, id);
    if (o.status !== "ACCEPTED" || !o.acceptedVersionId) throw new AppError("CONFLICT", "Only an accepted offer can become project scope.");
    if (o.convertedAt) throw new AppError("CONFLICT", "This offer is already part of a project.");
    const v = await tx.offerVersion.findUniqueOrThrow({ where: { id: o.acceptedVersionId } });
    const snap = v.snapshot as unknown as Snapshot;
    const serviceIds = [...new Set(snap.lines.filter((l) => !l.optional && l.serviceId).map((l) => l.serviceId!))];
    let projectId = o.projectId;
    if (projectId) {
      const p = await tx.project.findUniqueOrThrow({ where: { id: projectId }, select: { budgetMinor: true, services: { select: { serviceId: true } } } });
      const add = serviceIds.filter((s) => !p.services.some((x) => x.serviceId === s));
      if (add.length) await tx.projectService.createMany({ data: add.map((serviceId) => ({ projectId: projectId!, serviceId })) });
      await tx.project.update({ where: { id: projectId }, data: { budgetMinor: (p.budgetMinor ?? 0n) + v.oneTimeTotalMinor, version: { increment: 1 } } });
    } else {
      const reference = formatRef("WB-P", await nextNumber(tx, "project"));
      const sections = (snap.sections ?? {}) as Sections;
      projectId = (await tx.project.create({
        data: { reference, clientId: o.clientId, name: o.title.slice(0, 160), summary: sections.overview?.slice(0, 2000) ?? null, budgetMinor: v.oneTimeTotalMinor, createdById: actor.userId, services: { create: serviceIds.map((serviceId) => ({ serviceId })) } },
        select: { id: true },
      })).id;
      await audit(actor, { action: "project.created", entityType: "Project", entityId: projectId, clientId: o.clientId, details: { reference, fromOffer: o.reference } }, tx);
    }
    await tx.offer.update({ where: { id }, data: { projectId, convertedAt: new Date(), version: { increment: 1 } } });
    await audit(actor, { action: "offer.converted", entityType: "Offer", entityId: id, clientId: o.clientId, details: { projectId, totalMinor: v.oneTimeTotalMinor.toString() } }, tx);
    return { projectId };
  });
}

/* ─── Expiry ──────────────────────────────────────────────────────────────── */

/** Marks open versions past their validity date as expired. Run by the job tick; acceptance also checks. */
export async function expireOffers() {
  const today = todayIST().date;
  return db.$transaction(async (tx) => {
    const due = await tx.offerVersion.findMany({ where: { status: { in: [...OPEN] }, validUntil: { lt: today } }, select: { id: true, offerId: true, version: true } });
    for (const v of due) {
      await tx.offerVersion.update({ where: { id: v.id }, data: { status: "EXPIRED" } });
      await tx.offer.updateMany({ where: { id: v.offerId, sentVersion: v.version, status: { in: [...OPEN] } }, data: { status: "EXPIRED" } });
    }
    return due.length;
  });
}

/* ─── Lists and details ───────────────────────────────────────────────────── */

const listSchema = z.object({
  kind: z.enum(["PROPOSAL", "QUOTATION"]).optional(),
  status: z.enum(["DRAFT", "SENT", "VIEWED", "ACCEPTED", "REJECTED", "EXPIRED", "WITHDRAWN"]).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
});

export async function listOffers(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { kind, status, q, page } = parse(listSchema, raw);
  const where: Prisma.OfferWhereInput = {
    ...(kind ? { kind } : {}),
    ...(status ? { status } : { status: { not: "WITHDRAWN" } }),
    ...(q ? { OR: [{ title: { contains: q, mode: "insensitive" } }, { reference: { contains: q, mode: "insensitive" } }, { client: { companyName: { contains: q, mode: "insensitive" } } }] } : {}),
  };
  const [total, rows] = await Promise.all([
    db.offer.count({ where }),
    db.offer.findMany({
      where, orderBy: { updatedAt: "desc" }, skip: (page - 1) * 20, take: 20,
      select: { id: true, reference: true, kind: true, title: true, status: true, validUntil: true, sentVersion: true, draftChanged: true, updatedAt: true, client: { select: { companyName: true } }, versions: { orderBy: { version: "desc" }, take: 1, select: { oneTimeTotalMinor: true, monthlyTotalMinor: true } } },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / 20)) };
}

export async function getOfferForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const o = await db.offer.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true, state: true } },
      project: { select: { id: true, name: true, reference: true } },
      items: { orderBy: { sortOrder: "asc" } },
      versions: { orderBy: { version: "desc" }, include: { documentVersion: { select: { id: true, pdfStatus: true, pageCount: true } } } },
      feedback: { orderBy: { createdAt: "asc" } },
      parent: { select: { id: true, reference: true } },
      children: { select: { id: true, reference: true, status: true } },
    },
  });
  if (!o) throw notFound("Offer");
  const timeline = await db.auditLog.findMany({ where: { entityType: "Offer", entityId: id }, orderBy: { at: "desc" }, take: 30, select: { id: true, at: true, action: true, details: true } });
  return { offer: o, timeline };
}

export async function offerFormOptions(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const [projects, services, profile] = await Promise.all([
    db.project.findMany({ where: { clientId, status: { notIn: ["CANCELLED"] } }, orderBy: { createdAt: "desc" }, select: { id: true, name: true, reference: true } }),
    db.service.findMany({ where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, packages: { where: { active: true }, orderBy: { sortOrder: "asc" }, select: { id: true, name: true, description: true, priceMinor: true, billingType: true, inclusions: true } } } }),
    getBusinessProfile(),
  ]);
  return { projects, services, taxReady: taxReady(profile), defaultTaxRateBps: profile.defaultTaxRateBps };
}

export const listOfferTemplates = async (actor: Actor | null) => { assertAdmin(actor); return db.offerTemplate.findMany({ orderBy: [{ kind: "asc" }, { name: "asc" }], select: { id: true, kind: true, name: true } }); };

/* ─── Client portal ───────────────────────────────────────────────────────── */

const CLIENT_VISIBLE: Prisma.OfferWhereInput = { sentVersion: { not: null }, status: { not: "WITHDRAWN" } };

export async function listOwnOffers(actor: ClientActor) {
  const rows = await db.offer.findMany({
    where: { clientId: actor.clientId, ...CLIENT_VISIBLE },
    orderBy: { updatedAt: "desc" },
    select: { id: true, reference: true, kind: true, title: true, status: true, sentVersion: true, versions: { orderBy: { version: "desc" }, take: 1, select: { version: true, status: true, validUntil: true, oneTimeTotalMinor: true, monthlyTotalMinor: true, sentAt: true } } },
  });
  return rows.map(({ versions, ...o }) => ({ ...o, latest: versions[0] ?? null }));
}

/** The latest sent version for the client. Drafts, internal notes and unsent changes are never selected. Marks it viewed. */
export async function getOwnOffer(actor: ClientActor, id: string) {
  const o = await db.offer.findFirst({
    where: { id, clientId: actor.clientId, ...CLIENT_VISIBLE },
    select: { id: true, reference: true, kind: true, title: true, status: true, sentVersion: true, feedback: { orderBy: { createdAt: "asc" }, select: { id: true, authorName: true, fromClient: true, body: true, createdAt: true, version: true } } },
  });
  if (!o || !o.sentVersion) throw notFound("Offer");
  const v = await db.offerVersion.findUniqueOrThrow({ where: { offerId_version: { offerId: id, version: o.sentVersion } }, select: { id: true, version: true, status: true, snapshot: true, contentHash: true, validUntil: true, sentAt: true, viewedAt: true, respondedAt: true, response: true, documentVersion: { select: { id: true, pdfStatus: true, fileId: true } } } });
  if (v.status === "SENT") {
    await db.$transaction(async (tx) => {
      const r = await tx.offerVersion.updateMany({ where: { id: v.id, status: "SENT" }, data: { status: "VIEWED", viewedAt: new Date() } });
      if (r.count) {
        await tx.offer.updateMany({ where: { id, status: "SENT" }, data: { status: "VIEWED" } });
        await audit(actor, { action: "offer.viewed", entityType: "Offer", entityId: id, clientId: actor.clientId, details: { version: v.version } }, tx);
      }
    });
  }
  const today = todayIST().date;
  const expired = v.validUntil.getTime() < today.getTime();
  const snapshot = v.snapshot as unknown as Snapshot;
  return { ...o, current: { ...v, snapshot, markup: offerMarkup(snapshot), canRespond: (v.status === "SENT" || v.status === "VIEWED") && !expired, expired } };
}

const respondSchema = z.discriminatedUnion("decision", [
  z.object({
    decision: z.literal("accept"),
    version: z.coerce.number().int().min(1),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    fullName: z.string().trim().min(2, "Type your full name.").max(120),
    designation: optionalText(120),
    consent: z.literal("on", { message: "Confirm that you accept on behalf of your company." }),
  }),
  z.object({
    decision: z.literal("reject"),
    version: z.coerce.number().int().min(1),
    contentHash: z.string().regex(/^[0-9a-f]{64}$/),
    reason: optionalText(2000),
  }),
]);

/**
 * Client accepts or declines the exact version they saw (version number and content hash must
 * both match the current one). Locks the offer so two contacts cannot answer at once.
 */
export async function respondToOffer(actor: ClientActor, id: string, raw: unknown, meta: { ip: string | null; userAgent: string | null }) {
  const input = parse(respondSchema, raw);
  return db.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM offers WHERE id = ${id} AND client_id = ${actor.clientId} FOR UPDATE`;
    if (!rows[0]) throw notFound("Offer");
    const o = await tx.offer.findUniqueOrThrow({ where: { id }, select: { status: true, sentVersion: true, reference: true, title: true, kind: true, clientId: true, client: { select: { companyName: true } } } });
    if (o.status === "WITHDRAWN" || !o.sentVersion) throw notFound("Offer");
    if (o.sentVersion !== input.version) throw new AppError("CONFLICT", "A newer version has been sent. Please review it first.");
    const v = await tx.offerVersion.findUniqueOrThrow({ where: { offerId_version: { offerId: id, version: input.version } } });
    if (v.contentHash !== input.contentHash) throw new AppError("CONFLICT", "This version changed. Reload and review it again.");
    if (v.status !== "SENT" && v.status !== "VIEWED") throw new AppError("CONFLICT", v.status === "ACCEPTED" ? "This has already been accepted." : v.status === "REJECTED" ? "This has already been declined." : "This version can no longer be answered.");
    if (v.validUntil.getTime() < todayIST().date.getTime()) throw new AppError("CONFLICT", "This offer has expired. Ask us for an updated one.");
    const contact = await tx.clientContact.findFirst({ where: { id: actor.contactId, clientId: actor.clientId, status: { not: "DISABLED" } }, select: { name: true, email: true, designation: true } });
    if (!contact) throw new AppError("FORBIDDEN", "Your access to this company is not active.");
    const now = new Date();
    const accepted = input.decision === "accept";
    const response = accepted
      ? { decision: "accepted", fullName: input.fullName, designation: input.designation ?? null, contactName: contact.name, contactEmail: contact.email, consent: "I accept this on behalf of my company.", ip: meta.ip, userAgent: meta.userAgent?.slice(0, 300) ?? null, contentHash: v.contentHash, at: now.toISOString() }
      : { decision: "declined", reason: input.reason ?? null, contactName: contact.name, contactEmail: contact.email, ip: meta.ip, at: now.toISOString() };
    await tx.offerVersion.update({ where: { id: v.id }, data: { status: accepted ? "ACCEPTED" : "REJECTED", respondedAt: now, respondedById: actor.userId, response: response as Prisma.InputJsonValue } });
    await tx.offer.update({ where: { id }, data: { status: accepted ? "ACCEPTED" : "REJECTED", ...(accepted ? { acceptedVersionId: v.id } : {}), version: { increment: 1 } } });
    await careOnOfferAnswered(tx, id, accepted);
    if (!accepted && input.reason) await tx.offerFeedback.create({ data: { offerId: id, version: v.version, authorId: actor.userId, authorName: contact.name, fromClient: true, body: input.reason } });
    await audit(actor, { action: accepted ? "offer.accepted" : "offer.rejected", entityType: "Offer", entityId: id, clientId: actor.clientId, details: { version: v.version, contentHash: v.contentHash, name: accepted ? input.fullName : contact.name } }, tx);
    await notifyAdmins(tx, { offerId: id, reference: o.reference, title: o.title, companyName: o.client.companyName, clientId: o.clientId, kind: offerKindLabel[o.kind], what: accepted ? "accepted" : "declined", by: accepted ? input.fullName : contact.name, note: accepted ? null : (input.reason ?? null), key: `${v.id}:${accepted ? "accepted" : "declined"}` });
    return { accepted };
  });
}

export async function clientFeedback(actor: ClientActor, id: string, raw: unknown) {
  const { body } = parse(z.object({ body: z.string().trim().min(3, "Write your question or the change you need.").max(4000) }), raw);
  await db.$transaction(async (tx) => {
    const o = await tx.offer.findFirst({ where: { id, clientId: actor.clientId, ...CLIENT_VISIBLE }, select: { reference: true, title: true, kind: true, sentVersion: true, clientId: true, client: { select: { companyName: true } } } });
    if (!o) throw notFound("Offer");
    const contact = await tx.clientContact.findFirst({ where: { id: actor.contactId, clientId: actor.clientId, status: { not: "DISABLED" } }, select: { name: true } });
    if (!contact) throw new AppError("FORBIDDEN", "Your access to this company is not active.");
    const f = await tx.offerFeedback.create({ data: { offerId: id, version: o.sentVersion, authorId: actor.userId, authorName: contact.name, fromClient: true, body }, select: { id: true } });
    await audit(actor, { action: "offer.feedback", entityType: "Offer", entityId: id, clientId: actor.clientId }, tx);
    await notifyAdmins(tx, { offerId: id, reference: o.reference, title: o.title, companyName: o.client.companyName, clientId: o.clientId, kind: offerKindLabel[o.kind], what: "commented on", by: contact.name, note: body, key: `feedback:${f.id}` });
  });
}

async function notifyAdmins(tx: Tx, n: { offerId: string; reference: string; title: string; companyName: string; clientId: string; kind: string; what: string; by: string; note: string | null; key: string }) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  for (const a of admins) {
    await tx.notification.create({ data: { userId: a.id, kind: "offer.response", title: `${n.companyName} ${n.what} ${n.reference}`, body: n.note?.slice(0, 140) ?? n.title, href: `/admin/offers/${n.offerId}`, dedupeKey: `offer-admin:${n.key}:${a.id}` } });
  }
  if (env.ADMIN_NOTIFICATION_EMAIL) {
    await queueEmail(tx, { template: "admin.offer-response", to: env.ADMIN_NOTIFICATION_EMAIL, clientId: n.clientId, dedupeKey: `offer-admin-mail:${n.key}`, data: { kind: n.kind, reference: n.reference, title: n.title, companyName: n.companyName, what: n.what, by: n.by, note: n.note, url: `${env.PORTAL_URL}/admin/offers/${n.offerId}` } });
  }
}
