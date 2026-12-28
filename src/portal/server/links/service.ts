import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import type { ClientLinkPurpose } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { parse } from "../validation";
import { queueEmail } from "../email/send";
import { fileBelongsToClient, fileSummary } from "../files/service";

/**
 * Client links replace client accounts. A link opens one record of one client; the token is 32 random
 * bytes and only its SHA-256 is stored. Every use re-checks the link and that the record still belongs
 * to that client, so a link can never reach anything else.
 */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const DAY = 86_400_000;

/** What each kind of link is for, in the words the client sees. `available` grows as each step moves to links. */
export const PURPOSES: Record<ClientLinkPurpose, { label: string; heading: string; intro: string; cta: string; days: number; available: boolean }> = {
  FILE: { label: "File", heading: "A file from Works Beyond", intro: "We have shared a file with you. Open the link to view or download it.", cta: "Open the file", days: 30, available: true },
  ONBOARDING: { label: "Onboarding form", heading: "A few details to get started", intro: "Please fill in the onboarding form so we can begin your project.", cta: "Fill in the form", days: 30, available: false },
  OFFER: { label: "Quotation", heading: "Your quotation from Works Beyond", intro: "Your quotation is ready. Open the link to read it and accept it.", cta: "View the quotation", days: 30, available: false },
  SIGNATURE: { label: "Agreement to sign", heading: "Your agreement is ready to sign", intro: "Please read the agreement and sign it online.", cta: "Read and sign", days: 30, available: false },
  INVOICE: { label: "Invoice", heading: "Your invoice from Works Beyond", intro: "Your invoice is ready. Open the link to view it and pay.", cta: "View and pay", days: 60, available: false },
  DELIVERABLE: { label: "Work to approve", heading: "Your work is ready to review", intro: "Please review the work and approve it, or tell us what to change.", cta: "Review the work", days: 30, available: false },
  CHANGE: { label: "Change to approve", heading: "A change needs your approval", intro: "Please review the proposed change to your project.", cta: "Review the change", days: 30, available: false },
};

const createInput = z.object({
  clientId: z.string().min(1).max(40),
  purpose: z.enum(["FILE", "ONBOARDING", "OFFER", "SIGNATURE", "INVOICE", "DELIVERABLE", "CHANGE"]),
  targetId: z.string().min(1).max(40),
  contactId: z.string().max(40).optional().transform((v) => v || undefined),
  days: z.coerce.number().int().min(1).max(90).optional(),
  email: z.boolean().default(false),
});

/** The record a link points at must belong to the link's client. */
async function targetBelongsToClient(purpose: ClientLinkPurpose, targetId: string, clientId: string) {
  switch (purpose) {
    case "FILE": return fileBelongsToClient(targetId, clientId);
    default: return false;
  }
}

/** Digits only, with India's country code when a 10 digit mobile number is given. Null when it is not a phone number. */
export function whatsappNumber(raw: string | null | undefined) {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** The WhatsApp message for a link. Plain text: WhatsApp shows it as typed. */
export function whatsappText(p: ClientLinkPurpose, name: string, url: string) {
  const i = PURPOSES[p];
  return `Hello ${name.trim().split(/\s+/)[0] || name}, ${i.intro}\n\n${url}\n\nThis link is only for you. Works Beyond`;
}

/** Creates a link, cancelling any earlier open link for the same record and person. The URL is returned once and never stored. */
export async function createLink(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(createInput, raw);
  const info = PURPOSES[v.purpose];
  if (!info.available) throw new AppError("INVALID", "This kind of link is not available yet.");
  const client = await db.client.findUnique({ where: { id: v.clientId }, select: { id: true, companyName: true, archivedAt: true } });
  if (!client) throw notFound("Client");
  if (client.archivedAt) throw new AppError("CONFLICT", "This client is archived. Restore the client before sending links.");
  if (!(await targetBelongsToClient(v.purpose, v.targetId, client.id))) throw new AppError("INVALID", `That ${info.label.toLowerCase()} is not this client's.`);
  const contact = v.contactId
    ? await db.clientContact.findFirst({ where: { id: v.contactId, clientId: client.id }, select: { id: true, name: true, email: true, phone: true, whatsapp: true, status: true } })
    : null;
  if (v.contactId && !contact) throw new AppError("INVALID", "Choose one of this client's contacts.", { contactId: "Not this client's contact." });
  if (contact?.status === "DISABLED") throw new AppError("CONFLICT", "This contact is turned off. Choose another contact.");
  if (v.email && !contact) throw new AppError("INVALID", "Choose a contact to email the link to.", { contactId: "Required to send an email." });

  const token = randomBytes(32).toString("base64url");
  const url = `${env.PORTAL_URL}/l/${token}`;
  const expiresAt = new Date(Date.now() + (v.days ?? info.days) * DAY);

  const link = await db.$transaction(async (tx) => {
    await tx.clientLink.updateMany({
      where: { clientId: client.id, purpose: v.purpose, targetId: v.targetId, contactId: contact?.id ?? null, revokedAt: null, completedAt: null },
      data: { revokedAt: new Date() },
    });
    const created = await tx.clientLink.create({
      data: { clientId: client.id, contactId: contact?.id ?? null, purpose: v.purpose, targetId: v.targetId, tokenHash: sha256(token), expiresAt, createdById: actor.userId, emailedAt: v.email ? new Date() : null },
      select: { id: true, expiresAt: true },
    });
    if (v.email && contact) {
      await queueEmail(tx, {
        template: "client.link", to: contact.email, clientId: client.id, dedupeKey: `client-link:${created.id}`,
        data: { name: contact.name, companyName: client.companyName, heading: info.heading, intro: info.intro, cta: info.cta, url, expiresOn: fmtDate(expiresAt) },
      });
    }
    await audit(actor, { action: "client.link.created", entityType: "ClientLink", entityId: created.id, clientId: client.id, details: { purpose: v.purpose, targetId: v.targetId, emailed: v.email } }, tx);
    return created;
  });

  const phone = whatsappNumber(contact?.whatsapp ?? contact?.phone);
  return {
    id: link.id, url, expiresOn: fmtDate(link.expiresAt), emailed: v.email,
    whatsappUrl: phone && contact ? `https://wa.me/${phone}?text=${encodeURIComponent(whatsappText(v.purpose, contact.name, url))}` : null,
  };
}

export type LinkState = "open" | "done" | "expired" | "cancelled";

/**
 * Resolves a token from a link page or download. Unknown tokens throw not found (no hint whether a link existed).
 * Counts the open only for links that still work or are done.
 */
export async function openLink(token: string, opts: { count?: boolean } = {}) {
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) throw notFound("Link");
  const link = await db.clientLink.findUnique({
    where: { tokenHash: sha256(token) },
    select: { id: true, clientId: true, contactId: true, purpose: true, targetId: true, expiresAt: true, revokedAt: true, completedAt: true, client: { select: { companyName: true, archivedAt: true } }, contact: { select: { name: true } } },
  });
  if (!link) throw notFound("Link");
  const state: LinkState = link.revokedAt || link.client.archivedAt ? "cancelled" : link.completedAt ? "done" : link.expiresAt.getTime() <= Date.now() ? "expired" : "open";
  if (opts.count !== false && (state === "open" || state === "done")) {
    const now = new Date();
    await db.clientLink.update({ where: { id: link.id }, data: { openCount: { increment: 1 }, lastOpenedAt: now } });
    await db.clientLink.updateMany({ where: { id: link.id, firstOpenedAt: null }, data: { firstOpenedAt: now } });
  }
  return { ...link, state };
}

/** Marks a one-time link as used. Atomic: true only for the first caller, so a step can never run twice. */
export async function completeLink(linkId: string, tx: { clientLink: typeof db.clientLink } = db) {
  const r = await tx.clientLink.updateMany({ where: { id: linkId, completedAt: null, revokedAt: null, expiresAt: { gt: new Date() } }, data: { completedAt: new Date() } });
  return r.count === 1;
}

export async function revokeLink(actor: Actor | null, linkId: string) {
  assertAdmin(actor);
  const link = await db.clientLink.findUnique({ where: { id: linkId }, select: { id: true, clientId: true } });
  if (!link) throw notFound("Link");
  await db.clientLink.updateMany({ where: { id: link.id, revokedAt: null }, data: { revokedAt: new Date() } });
  await audit(actor, { action: "client.link.revoked", entityType: "ClientLink", entityId: link.id, clientId: link.clientId });
}

/** The admin opened WhatsApp with the link. Recorded as just that: WhatsApp does not tell us whether it was sent. */
export async function noteWhatsappOpened(actor: Actor | null, linkId: string) {
  assertAdmin(actor);
  const r = await db.clientLink.updateMany({ where: { id: linkId, whatsappOpenedAt: null }, data: { whatsappOpenedAt: new Date() } });
  if (r.count) {
    const link = await db.clientLink.findUnique({ where: { id: linkId }, select: { clientId: true } });
    await audit(actor, { action: "client.link.whatsapp-opened", entityType: "ClientLink", entityId: linkId, clientId: link?.clientId ?? null });
  }
}

/** A client's links, newest first, with what each points at. */
export async function listLinks(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const links = await db.clientLink.findMany({
    where: { clientId }, orderBy: { createdAt: "desc" }, take: 100,
    select: { id: true, purpose: true, targetId: true, expiresAt: true, revokedAt: true, completedAt: true, firstOpenedAt: true, lastOpenedAt: true, openCount: true, emailedAt: true, whatsappOpenedAt: true, createdAt: true, contact: { select: { name: true } } },
  });
  const files = new Map((await db.storedFile.findMany({ where: { id: { in: links.filter((l) => l.purpose === "FILE").map((l) => l.targetId) } }, select: { id: true, filename: true } })).map((f) => [f.id, f.filename]));
  const now = Date.now();
  return links.map((l) => ({
    ...l,
    label: PURPOSES[l.purpose].label,
    target: l.purpose === "FILE" ? files.get(l.targetId) ?? "File removed" : l.targetId,
    state: (l.revokedAt ? "cancelled" : l.completedAt ? "done" : l.expiresAt.getTime() <= now ? "expired" : "open") as LinkState,
  }));
}

/** Files of this client that can be shared by link. */
export async function shareableFiles(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const candidates = await db.storedFile.findMany({
    where: {
      status: "READY",
      OR: [
        { clientId },
        { deliverableFile: { version: { deliverable: { clientId } } } },
        { onboardingFile: { form: { clientId } } },
        { documentVersion: { document: { clientId } } },
        { signedRequest: { clientId } },
      ],
    },
    orderBy: { createdAt: "desc" }, take: 100, select: { id: true, filename: true, sizeBytes: true, createdAt: true },
  });
  return candidates;
}

export { fileSummary };

const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(d);
