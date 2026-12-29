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
import { formFor } from "../onboarding/forms";

/**
 * Client links replace client accounts. A link opens one record of one client; the token is 32 random
 * bytes and only its SHA-256 is stored. Every use re-checks the link and that the record still belongs
 * to that client, so a link can never reach anything else.
 */

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const DAY = 86_400_000;

/** What each kind of link is for, in the words the client sees. `available` grows as each step moves to links. */
export const PURPOSES: Record<ClientLinkPurpose, { label: string; heading: string; intro: string; cta: string; days: number; available: boolean }> = {
  FILE: { label: "File", heading: "A file from Works Beyond", intro: "We have shared a file with you. Open the link to view or download it.", cta: "Open the file", days: 3, available: true },
  ONBOARDING: { label: "Onboarding form", heading: "A few details to get started", intro: "Please fill in the onboarding form so we can begin your project.", cta: "Fill in the form", days: 3, available: true },
  OFFER: { label: "Quotation", heading: "Your quotation from Works Beyond", intro: "Your quotation is ready. Open the link to read it and accept it.", cta: "View the quotation", days: 3, available: true },
  SIGNATURE: { label: "Agreement to sign", heading: "Your agreement is ready to sign", intro: "Please read the agreement and sign it online.", cta: "Read and sign", days: 3, available: true },
  INVOICE: { label: "Invoice", heading: "Your invoice from Works Beyond", intro: "Your invoice is ready. Open the link to view it and pay.", cta: "View and pay", days: 3, available: true },
  DELIVERABLE: { label: "Work to approve", heading: "Your work is ready to review", intro: "Please review the work and approve it, or tell us what to change.", cta: "Review the work", days: 3, available: true },
  CHANGE: { label: "Change to approve", heading: "A change needs your approval", intro: "Please review the proposed change to your project.", cta: "Review the change", days: 3, available: true },
  AMC: { label: "Maintenance plan", heading: "Your website maintenance plan", intro: "Your website maintenance plan is ready. Please review the terms and accept them.", cta: "Review the plan", days: 3, available: true },
};

const createInput = z.object({
  clientId: z.string().min(1).max(40),
  purpose: z.enum(["FILE", "ONBOARDING", "OFFER", "SIGNATURE", "INVOICE", "DELIVERABLE", "CHANGE", "AMC"]),
  targetId: z.string().min(1).max(40),
  contactId: z.string().max(40).optional().transform((v) => v || undefined),
  days: z.coerce.number().int().min(1).max(30).optional(),
  email: z.boolean().default(false),
});

/** The record a link points at must belong to the link's client. Checked when the link is made and on every use. */
export async function targetBelongsToClient(purpose: ClientLinkPurpose, targetId: string, clientId: string): Promise<boolean> {
  const where = { id: targetId, clientId };
  switch (purpose) {
    case "FILE": return fileBelongsToClient(targetId, clientId);
    case "OFFER": return !!(await db.offer.findFirst({ where: { ...where, sentVersion: { not: null } }, select: { id: true } }));
    case "SIGNATURE": return !!(await db.signatureRequest.findFirst({ where, select: { id: true } }));
    case "INVOICE": return !!(await db.invoice.findFirst({ where: { ...where, status: { not: "DRAFT" } }, select: { id: true } }));
    case "DELIVERABLE": return !!(await db.deliverable.findFirst({ where, select: { id: true } }));
    case "CHANGE": return !!(await db.changeRequest.findFirst({ where: { ...where, status: { not: "DRAFT" } }, select: { id: true } }));
    case "ONBOARDING": return !!(await db.onboardingForm.findFirst({ where, select: { id: true } }));
    case "AMC": return !!(await db.careAgreement.findFirst({ where: { ...where, status: { not: "DRAFT" } }, select: { id: true } }));
  }
}

/** Digits only, with India's country code when a 10 digit mobile number is given. Null when it is not a phone number. */
export function whatsappNumber(raw: string | null | undefined) {
  const d = (raw ?? "").replace(/\D/g, "");
  if (d.length === 10) return `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** The WhatsApp message for a link. Plain text: WhatsApp shows it as typed. */
export function whatsappText(p: ClientLinkPurpose, name: string, url: string, expiresOn?: string) {
  const i = PURPOSES[p];
  return `Hello ${name.trim().split(/\s+/)[0] || name}, ${i.intro}\n\n${url}\n\nThis link is only for you${expiresOn ? ` and works until ${expiresOn}` : ""}. Works Beyond`;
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
  // Anything the client answers (accept, sign, approve, pay) is recorded as one named person.
  if (v.purpose !== "FILE" && !contact) throw new AppError("INVALID", "Choose who the link is for. Their name is recorded with their answer.", { contactId: "Choose a contact." });
  if (v.purpose === "SIGNATURE" && contact && !(await db.signatory.findFirst({ where: { requestId: v.targetId, contactId: contact.id, kind: "CLIENT" }, select: { id: true } }))) {
    throw new AppError("INVALID", `${contact.name} is not one of the signers of this request. Choose a signer.`, { contactId: "Choose one of the signers." });
  }

  const token = randomBytes(32).toString("base64url");
  const url = `${env.PORTAL_URL}/l/${token}`;
  const expiresAt = new Date(Date.now() + (v.days ?? info.days) * DAY);

  const link = await db.$transaction(async (tx) => {
    // Only links the owner made by hand are replaced; links in automatic emails keep working.
    await tx.clientLink.updateMany({
      where: { clientId: client.id, purpose: v.purpose, targetId: v.targetId, contactId: contact?.id ?? null, revokedAt: null, completedAt: null, createdById: { not: null } },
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
    whatsappUrl: phone && contact ? `https://wa.me/${phone}?text=${encodeURIComponent(whatsappText(v.purpose, contact.name, url, fmtDate(link.expiresAt)))}` : null,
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
  const names = await targetNames(links);
  const now = Date.now();
  return links.map((l) => ({
    ...l,
    label: PURPOSES[l.purpose].label,
    target: names.get(`${l.purpose}:${l.targetId}`) ?? (l.purpose === "FILE" ? "File removed" : "Removed"),
    state: (l.revokedAt ? "cancelled" : l.completedAt ? "done" : l.expiresAt.getTime() <= now ? "expired" : "open") as LinkState,
  }));
}

/** Short names for the records links point at, for the admin list. */
async function targetNames(links: { purpose: ClientLinkPurpose; targetId: string }[]) {
  const ids = (p: ClientLinkPurpose) => links.filter((l) => l.purpose === p).map((l) => l.targetId);
  const out = new Map<string, string>();
  const put = (p: ClientLinkPurpose, rows: { id: string; name: string }[]) => { for (const r of rows) out.set(`${p}:${r.id}`, r.name); };
  const [files, offers, sigs, invoices, dels, changes, forms, amcs] = await Promise.all([
    db.storedFile.findMany({ where: { id: { in: ids("FILE") } }, select: { id: true, filename: true } }),
    db.offer.findMany({ where: { id: { in: ids("OFFER") } }, select: { id: true, reference: true, title: true } }),
    db.signatureRequest.findMany({ where: { id: { in: ids("SIGNATURE") } }, select: { id: true, reference: true, document: { select: { title: true } } } }),
    db.invoice.findMany({ where: { id: { in: ids("INVOICE") } }, select: { id: true, number: true, title: true } }),
    db.deliverable.findMany({ where: { id: { in: ids("DELIVERABLE") } }, select: { id: true, title: true } }),
    db.changeRequest.findMany({ where: { id: { in: ids("CHANGE") } }, select: { id: true, reference: true, title: true } }),
    db.onboardingForm.findMany({ where: { id: { in: ids("ONBOARDING") } }, select: { id: true, service: true } }),
    db.careAgreement.findMany({ where: { id: { in: ids("AMC") } }, select: { id: true, reference: true, title: true } }),
  ]);
  put("FILE", files.map((f) => ({ id: f.id, name: f.filename })));
  put("OFFER", offers.map((o) => ({ id: o.id, name: `${o.reference}: ${o.title}` })));
  put("SIGNATURE", sigs.map((r) => ({ id: r.id, name: `${r.reference}: ${r.document.title}` })));
  put("INVOICE", invoices.map((i) => ({ id: i.id, name: `${i.number ?? "Invoice"}: ${i.title}` })));
  put("DELIVERABLE", dels.map((d) => ({ id: d.id, name: d.title })));
  put("CHANGE", changes.map((c) => ({ id: c.id, name: `${c.reference}: ${c.title}` })));
  put("ONBOARDING", forms.map((f) => ({ id: f.id, name: formFor(f.service)?.title ?? f.service })));
  put("AMC", amcs.map((a) => ({ id: a.id, name: `${a.reference}: ${a.title}` })));
  return out;
}

/**
 * What can be sent to this client by link right now, by kind: open quotations, signatures waiting,
 * unpaid invoices, work in review, changes to approve, onboarding forms not sent in, AMC terms to accept.
 * Signature options carry the signers, since only a signer may get that link.
 */
export async function linkTargets(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const where = { clientId };
  const [files, offers, sigs, invoices, dels, changes, forms, amcs] = await Promise.all([
    shareableFiles(actor, clientId),
    db.offer.findMany({ where: { ...where, status: { in: ["SENT", "VIEWED"] } }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, title: true } }),
    db.signatureRequest.findMany({ where: { ...where, status: "PENDING" }, orderBy: { createdAt: "desc" }, select: { id: true, reference: true, document: { select: { title: true } }, signatories: { where: { kind: "CLIENT", status: "PENDING" }, select: { contactId: true } } } }),
    db.invoice.findMany({ where: { ...where, status: { in: ["ISSUED", "PARTIALLY_PAID"] } }, orderBy: { dueDate: "asc" }, select: { id: true, number: true, title: true } }),
    db.deliverable.findMany({ where: { ...where, status: { in: ["IN_REVIEW", "DELIVERED", "CHANGES_REQUESTED", "APPROVED"] } }, orderBy: { updatedAt: "desc" }, select: { id: true, title: true, status: true } }),
    db.changeRequest.findMany({ where: { ...where, status: "SENT" }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, title: true } }),
    db.onboardingForm.findMany({ where: { ...where, status: "PENDING" }, select: { id: true, service: true } }),
    db.careAgreement.findMany({ where: { ...where, status: "OPEN" }, select: { id: true, reference: true, title: true, versions: { orderBy: { number: "desc" }, take: 1, select: { needsAcceptance: true, acceptedAt: true } } } }),
  ]);
  type Option = { id: string; name: string; contactIds?: string[] };
  const groups: { purpose: ClientLinkPurpose; label: string; options: Option[] }[] = [
    { purpose: "OFFER", label: "Quotations and proposals", options: offers.map((o) => ({ id: o.id, name: `${o.reference}: ${o.title}` })) },
    { purpose: "SIGNATURE", label: "Agreements to sign", options: sigs.filter((r) => r.signatories.length).map((r) => ({ id: r.id, name: `${r.reference}: ${r.document.title}`, contactIds: r.signatories.map((s) => s.contactId!).filter(Boolean) })) },
    { purpose: "AMC", label: "Maintenance plans to accept", options: amcs.filter((a) => a.versions[0]?.needsAcceptance && !a.versions[0].acceptedAt).map((a) => ({ id: a.id, name: `${a.reference}: ${a.title}` })) },
    { purpose: "INVOICE", label: "Invoices to pay", options: invoices.map((i) => ({ id: i.id, name: `${i.number ?? "Invoice"}: ${i.title}` })) },
    { purpose: "DELIVERABLE", label: "Work to review", options: dels.map((d) => ({ id: d.id, name: d.title })) },
    { purpose: "CHANGE", label: "Changes to approve", options: changes.map((c) => ({ id: c.id, name: `${c.reference}: ${c.title}` })) },
    { purpose: "ONBOARDING", label: "Onboarding forms", options: forms.map((f) => ({ id: f.id, name: formFor(f.service)?.title ?? f.service })) },
    { purpose: "FILE", label: "Files", options: files.map((f) => ({ id: f.id, name: f.filename })) },
  ];
  return groups.filter((g) => g.options.length);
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

/** The welcome on WhatsApp. Plain text, from the business: what to expect, and the onboarding link when there is a form to fill in. */
export function welcomeText(name: string, companyName: string, url: string | null, expiresOn?: string | null) {
  const hello = name.trim().split(/\s+/)[0] || name;
  return `Hello ${hello}, welcome to Works Beyond. Thank you for choosing us for ${companyName}.\n\nWe will keep you updated here on WhatsApp, and send you a secure link whenever something needs your review, approval, signature or payment.`
    + (url ? `\n\nTo get started, please fill in this short form about your business, and sign it at the end:\n${url}\n\nThis link is only for you${expiresOn ? ` and works until ${expiresOn}` : ""}.` : "")
    + "\n\nWorks Beyond";
}

const welcomeInput = z.object({ clientId: z.string().min(1).max(40), contactId: z.string().min(1, "Choose who to welcome.").max(40), email: z.boolean().default(false) });

/**
 * Prepares the welcome for a client's contact: a link to the first onboarding form still to fill in
 * (general first), the WhatsApp message, and the email when asked. Nothing is marked as sent on WhatsApp:
 * the owner sends it from WhatsApp.
 */
export async function sendWelcome(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(welcomeInput, raw);
  const contact = await db.clientContact.findFirst({ where: { id: v.contactId, clientId: v.clientId }, select: { id: true, name: true, email: true, phone: true, whatsapp: true, status: true, client: { select: { companyName: true, archivedAt: true } } } });
  if (!contact) throw new AppError("INVALID", "Choose one of this client's contacts.", { contactId: "Not this client's contact." });
  if (contact.client.archivedAt) throw new AppError("CONFLICT", "This client is archived. Restore the client first.");
  if (contact.status === "DISABLED") throw new AppError("CONFLICT", "This contact is turned off. Choose another contact.");
  const forms = await db.onboardingForm.findMany({ where: { clientId: v.clientId, status: "PENDING" }, select: { id: true, service: true } });
  const form = forms.find((f) => f.service === "general") ?? forms[0];
  const link = form ? await createLink(actor, { clientId: v.clientId, purpose: "ONBOARDING", targetId: form.id, contactId: contact.id, email: false }) : null;
  await db.$transaction(async (tx) => {
    await tx.client.update({ where: { id: v.clientId }, data: { welcomedAt: new Date() } });
    if (v.email) {
      await queueEmail(tx, {
        template: "client.welcome", to: contact.email, clientId: v.clientId, dedupeKey: link ? `client-welcome:${link.id}` : `client-welcome:${v.clientId}:${Date.now()}`,
        data: { name: contact.name, companyName: contact.client.companyName, url: link?.url ?? null, expiresOn: link?.expiresOn ?? null },
      });
      if (link) await tx.clientLink.update({ where: { id: link.id }, data: { emailedAt: new Date() } });
    }
    await audit(actor, { action: "client.welcomed", entityType: "Client", entityId: v.clientId, clientId: v.clientId, details: { contactId: contact.id, emailed: v.email, onboardingLink: !!link } }, tx);
  });
  const phone = whatsappNumber(contact.whatsapp ?? contact.phone);
  const url = link?.url ?? null;
  return {
    id: link?.id ?? null, url, expiresOn: link?.expiresOn ?? null, emailed: v.email,
    whatsappUrl: phone ? `https://wa.me/${phone}?text=${encodeURIComponent(welcomeText(contact.name, contact.client.companyName, url, link?.expiresOn))}` : null,
  };
}
