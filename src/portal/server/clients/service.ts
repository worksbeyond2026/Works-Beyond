import "server-only";
import { ensureForms } from "../onboarding/service";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { env } from "../env";
import { audit } from "../audit";
import { nextNumber, formatRef } from "../numbering";
import { queueEmail } from "../email/send";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import {
  addContactSchema, companyKey, createClientSchema, listClientsSchema, statusTransitions, updateClientSchema,
  type ClientStatusValue,
} from "./schema";

const INVITE_DAYS = 7;
const PAGE_SIZE = 20;

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const fmtDate = (d: Date) => new Intl.DateTimeFormat("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "long" }).format(d);

function invalid(err: z.ZodError): AppError {
  const fields: Record<string, string> = {};
  for (const i of err.issues) {
    const k = i.path.join(".");
    if (!fields[k]) fields[k] = i.message;
  }
  return new AppError("INVALID", "Please check the highlighted fields.", fields);
}

function parse<S extends z.ZodType>(schema: S, input: unknown): z.output<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw invalid(r.error);
  return r.data;
}

/* ─── Invitations ──────────────────────────────────────────────────────────── */

/** Creates a fresh single-use invitation (revoking earlier ones) and queues the email. */
async function issueInvitation(tx: Tx, actor: Actor, contactId: string) {
  const contact = await tx.clientContact.findUniqueOrThrow({
    where: { id: contactId },
    select: { id: true, name: true, email: true, status: true, client: { select: { id: true, companyName: true, reference: true } } },
  });
  if (contact.status === "DISABLED") throw new AppError("CONFLICT", "This contact's access is turned off. Turn it on before sending an invitation.");
  if (contact.status === "ACTIVE") throw new AppError("CONFLICT", "This contact has already activated the portal.");

  await tx.clientInvitation.updateMany({ where: { contactId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
  const inv = await tx.clientInvitation.create({
    data: { contactId, tokenHash: sha256(token), expiresAt, createdById: actor.userId },
    select: { id: true },
  });
  await queueEmail(tx, {
    template: "client.invitation",
    to: contact.email,
    clientId: contact.client.id,
    dedupeKey: `invitation:${inv.id}`,
    data: { name: contact.name, companyName: contact.client.companyName, reference: contact.client.reference, url: `${env.PORTAL_URL}/invite/${token}`, expiresOn: fmtDate(expiresAt) },
  });
  await audit(actor, { action: "client.invitation.sent", entityType: "ClientContact", entityId: contactId, clientId: contact.client.id }, tx);
}

/** Creates the contact and its (inactive) sign-in user. Fails cleanly if the email is already used. */
async function createContact(tx: Tx, clientId: string, c: { contactName: string; contactEmail: string; contactPhone?: string; designation?: string; contactWhatsapp?: string }, isPrimary: boolean) {
  const [userTaken, contactTaken] = await Promise.all([
    tx.user.findUnique({ where: { email: c.contactEmail }, select: { id: true } }),
    tx.clientContact.findUnique({ where: { emailKey: c.contactEmail }, select: { id: true } }),
  ]);
  if (userTaken || contactTaken) {
    throw new AppError("CONFLICT", "This email already has a portal account.", { contactEmail: "This email already has a portal account. Use a different email." });
  }
  const user = await tx.user.create({
    data: { name: c.contactName, email: c.contactEmail, role: "CLIENT", status: "INVITED", emailVerified: false },
    select: { id: true },
  });
  return tx.clientContact.create({
    data: { clientId, userId: user.id, name: c.contactName, email: c.contactEmail, emailKey: c.contactEmail, phone: c.contactPhone, whatsapp: c.contactWhatsapp ?? null, designation: c.designation, isPrimary },
    select: { id: true },
  });
}

/* ─── Admin: clients ───────────────────────────────────────────────────────── */

export type DuplicateWarning = { id: string; reference: string; companyName: string };

export async function createClient(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const input = parse(createClientSchema, raw);
  const key = companyKey(input.companyName);

  // Hard duplicates: same email or GSTIN. Soft duplicate: a company with the same normalized name.
  const [byEmail, byGstin, similar] = await Promise.all([
    db.client.findUnique({ where: { emailKey: input.contactEmail }, select: { reference: true } }),
    input.gstin ? db.client.findUnique({ where: { gstin: input.gstin }, select: { reference: true } }) : null,
    key ? db.client.findMany({ where: { companyKey: key }, select: { id: true, reference: true, companyName: true }, take: 3 }) : [],
  ]);
  if (byEmail) throw new AppError("CONFLICT", `A client with this email already exists (${byEmail.reference}).`, { contactEmail: `Already registered as ${byEmail.reference}.` });
  if (byGstin) throw new AppError("CONFLICT", `A client with this GSTIN already exists (${byGstin.reference}).`, { gstin: `Already registered as ${byGstin.reference}.` });
  if (similar.length && !input.confirmSimilar) {
    return { ok: false as const, similar: similar satisfies DuplicateWarning[] };
  }

  try {
    const client = await db.$transaction(async (tx) => {
      const n = await nextNumber(tx, "client");
      const c = await tx.client.create({
        data: {
          reference: formatRef("WB-C", n),
          companyName: input.companyName,
          companyKey: key,
          industry: input.industry,
          businessType: input.businessType,
          description: input.description,
          whatsapp: input.whatsapp ?? input.contactWhatsapp,
          relationshipSince: input.relationshipSince,
          website: input.website,
          email: input.contactEmail,
          emailKey: input.contactEmail,
          phone: input.phone ?? input.contactPhone,
          altPhone: input.altPhone,
          addressLine1: input.addressLine1,
          addressLine2: input.addressLine2,
          city: input.city,
          state: input.state,
          postalCode: input.postalCode,
          country: input.country,
          gstin: input.gstin,
          registrationNumber: input.registrationNumber,
          source: input.source,
          preferredChannel: input.preferredChannel,
          servicesRequested: input.servicesRequested,
          internalNotes: input.internalNotes,
          createdById: actor.userId,
        },
        select: { id: true, reference: true },
      });
      const contact = await createContact(tx, c.id, input, true);
      await ensureForms(tx, c.id, input.servicesRequested);
      await audit(actor, { action: "client.created", entityType: "Client", entityId: c.id, clientId: c.id, details: { reference: c.reference } }, tx);
      if (input.sendInvitation) await issueInvitation(tx, actor, contact.id);
      return c;
    });
    return { ok: true as const, client };
  } catch (err) {
    // A concurrent request registered the same email or GSTIN between our check and the insert.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      throw new AppError("CONFLICT", "This client was just registered by another request. Refresh and check the client list.");
    }
    throw err;
  }
}

export async function listClients(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { q, status, page } = parse(listClientsSchema, raw);
  const where: Prisma.ClientWhereInput = {
    ...(status ? { status } : { status: { not: "ARCHIVED" } }),
    ...(q
      ? {
          OR: [
            { companyName: { contains: q, mode: "insensitive" } },
            { reference: { contains: q, mode: "insensitive" } },
            { emailKey: { contains: q.toLowerCase() } },
            { contacts: { some: { name: { contains: q, mode: "insensitive" } } } },
          ],
        }
      : {}),
  };
  const [total, rows] = await Promise.all([
    db.client.count({ where }),
    db.client.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      select: {
        id: true, reference: true, companyName: true, industry: true, status: true, createdAt: true,
        contacts: { where: { isPrimary: true }, select: { name: true, email: true, status: true }, take: 1 },
      },
    }),
  ]);
  return { rows, total, page, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)) };
}

export async function getClientForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const client = await db.client.findUnique({
    where: { id },
    include: {
      contacts: {
        orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }],
        include: { invitations: { orderBy: { createdAt: "desc" }, take: 1, select: { createdAt: true, expiresAt: true, acceptedAt: true, revokedAt: true } } },
      },
    },
  });
  if (!client) throw notFound("Client");
  const [timeline, emails, projects] = await Promise.all([
    db.auditLog.findMany({ where: { clientId: id }, orderBy: { at: "desc" }, take: 30, select: { id: true, at: true, action: true, actorRole: true } }),
    db.emailMessage.findMany({ where: { clientId: id }, orderBy: { createdAt: "desc" }, take: 10, select: { id: true, template: true, subject: true, status: true, createdAt: true, toEmail: true } }),
    db.project.findMany({ where: { clientId: id }, orderBy: { updatedAt: "desc" }, select: { id: true, reference: true, name: true, status: true, milestones: { select: { status: true } } } }),
  ]);
  return { client, timeline, emails, projects };
}

export async function updateClient(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(updateClientSchema, raw);
  const { version, ...data } = input;
  if (data.gstin) {
    const other = await db.client.findFirst({ where: { gstin: data.gstin, id: { not: id } }, select: { reference: true } });
    if (other) throw new AppError("CONFLICT", "Another client already uses this GSTIN.", { gstin: `Already used by ${other.reference}.` });
  }
  await db.$transaction(async (tx) => {
    // Optimistic concurrency: the update only applies to the version the admin was editing.
    const r = await tx.client.updateMany({
      where: { id, version },
      data: { ...data, companyKey: companyKey(data.companyName), version: { increment: 1 } },
    });
    if (r.count === 0) {
      const exists = await tx.client.findUnique({ where: { id }, select: { id: true } });
      if (!exists) throw notFound("Client");
      throw new AppError("STALE", "This client was changed somewhere else since you opened it. Reload to see the latest details.");
    }
    if (data.servicesRequested) await ensureForms(tx, id, data.servicesRequested);
    await audit(actor, { action: "client.updated", entityType: "Client", entityId: id, clientId: id }, tx);
  });
}

export async function setClientStatus(actor: Actor | null, id: string, next: ClientStatusValue) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const c = await tx.client.findUnique({ where: { id }, select: { status: true } });
    if (!c) throw notFound("Client");
    if (c.status === next) return;
    if (!statusTransitions[c.status].includes(next)) {
      throw new AppError("INVALID", `A client cannot move from ${c.status.toLowerCase()} to ${next.toLowerCase()}.`);
    }
    await tx.client.update({
      where: { id },
      data: { status: next, archivedAt: next === "ARCHIVED" ? new Date() : null, version: { increment: 1 } },
    });
    if (next === "ARCHIVED") {
      // Archived clients keep every record, but nobody from the client can sign in.
      const users = await tx.clientContact.findMany({ where: { clientId: id, userId: { not: null } }, select: { userId: true } });
      await tx.session.deleteMany({ where: { userId: { in: users.map((u) => u.userId!) } } });
    }
    await audit(actor, { action: "client.status.changed", entityType: "Client", entityId: id, clientId: id, details: { from: c.status, to: next } }, tx);
  });
}

/* ─── Admin: contacts ──────────────────────────────────────────────────────── */

export async function addContact(actor: Actor | null, clientId: string, raw: unknown) {
  assertAdmin(actor);
  const input = parse(addContactSchema, raw);
  await db.$transaction(async (tx) => {
    const client = await tx.client.findUnique({ where: { id: clientId }, select: { status: true } });
    if (!client) throw notFound("Client");
    if (client.status === "ARCHIVED") throw new AppError("CONFLICT", "Restore this client before adding contacts.");
    const contact = await createContact(tx, clientId, input, false);
    await audit(actor, { action: "client.contact.added", entityType: "ClientContact", entityId: contact.id, clientId }, tx);
    if (input.sendInvitation) await issueInvitation(tx, actor, contact.id);
  });
}

export async function resendInvitation(actor: Actor | null, contactId: string) {
  assertAdmin(actor);
  await db.$transaction((tx) => issueInvitation(tx, actor, contactId));
}

/** Turns a contact's portal access off (signing them out everywhere) or back on. */
export async function setContactAccess(actor: Actor | null, contactId: string, enabled: boolean) {
  assertAdmin(actor);
  await db.$transaction(async (tx) => {
    const c = await tx.clientContact.findUnique({ where: { id: contactId }, select: { clientId: true, userId: true, status: true, activatedAt: true } });
    if (!c) throw notFound("Contact");
    const status = enabled ? (c.activatedAt ? "ACTIVE" : "INVITED") : "DISABLED";
    await tx.clientContact.update({ where: { id: contactId }, data: { status } });
    if (c.userId) {
      await tx.user.update({ where: { id: c.userId }, data: { status: enabled ? (c.activatedAt ? "ACTIVE" : "INVITED") : "DISABLED" } });
      if (!enabled) await tx.session.deleteMany({ where: { userId: c.userId } });
    }
    if (!enabled) await tx.clientInvitation.updateMany({ where: { contactId, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    await audit(actor, { action: enabled ? "client.contact.enabled" : "client.contact.disabled", entityType: "ClientContact", entityId: contactId, clientId: c.clientId }, tx);
  });
}

/* ─── Public: accept an invitation ─────────────────────────────────────────── */

export type InvitationCheck =
  | { state: "valid"; email: string; name: string; companyName: string }
  | { state: "used" | "expired" | "invalid" };

export async function checkInvitation(token: string): Promise<InvitationCheck> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return { state: "invalid" };
  const inv = await db.clientInvitation.findUnique({
    where: { tokenHash: sha256(token) },
    select: { acceptedAt: true, revokedAt: true, expiresAt: true, contact: { select: { email: true, name: true, status: true, client: { select: { companyName: true, status: true } } } } },
  });
  if (!inv || inv.revokedAt || inv.contact.status === "DISABLED" || inv.contact.client.status === "ARCHIVED") return { state: "invalid" };
  if (inv.acceptedAt) return { state: "used" };
  if (inv.expiresAt < new Date()) return { state: "expired" };
  return { state: "valid", email: inv.contact.email, name: inv.contact.name, companyName: inv.contact.client.companyName };
}

/**
 * Activates the contact. Opening the emailed link proves control of the address, so the email
 * is marked verified. Single use: the conditional update means a replayed token does nothing.
 */
export async function acceptInvitation(token: string): Promise<{ email: string } | null> {
  if (!/^[A-Za-z0-9_-]{40,60}$/.test(token)) return null;
  return db.$transaction(async (tx) => {
    const inv = await tx.clientInvitation.findUnique({
      where: { tokenHash: sha256(token) },
      select: { id: true, expiresAt: true, contact: { select: { id: true, name: true, email: true, userId: true, status: true, client: { select: { id: true, companyName: true, reference: true, status: true } } } } },
    });
    if (!inv || inv.contact.status === "DISABLED" || inv.contact.client.status === "ARCHIVED") return null;
    const used = await tx.clientInvitation.updateMany({
      where: { id: inv.id, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      data: { acceptedAt: new Date() },
    });
    if (used.count === 0) return null;

    const { contact } = inv;
    await tx.clientContact.update({ where: { id: contact.id }, data: { status: "ACTIVE", activatedAt: new Date() } });
    if (contact.userId) await tx.user.update({ where: { id: contact.userId }, data: { status: "ACTIVE", emailVerified: true } });
    if (contact.client.status === "NEW") await tx.client.update({ where: { id: contact.client.id }, data: { status: "ONBOARDING", version: { increment: 1 } } });

    const clientActor: ClientActor = { role: "CLIENT", userId: contact.userId ?? "", name: contact.name, email: contact.email, clientId: contact.client.id, contactId: contact.id };
    await audit(clientActor, { action: "client.invitation.accepted", entityType: "ClientContact", entityId: contact.id, clientId: contact.client.id }, tx);

    // Tell the admins: in-app notification and an email.
    const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
    const url = `${env.PORTAL_URL}/admin/clients/${contact.client.id}`;
    for (const a of admins) {
      await tx.notification.upsert({
        where: { dedupeKey: `contact-activated:${contact.id}:${a.id}` },
        create: { userId: a.id, kind: "client.activated", title: `${contact.name} activated the portal`, body: contact.client.companyName, href: `/admin/clients/${contact.client.id}`, dedupeKey: `contact-activated:${contact.id}:${a.id}` },
        update: {},
      });
    }
    if (env.ADMIN_NOTIFICATION_EMAIL) {
      await queueEmail(tx, {
        template: "admin.contact-activated",
        to: env.ADMIN_NOTIFICATION_EMAIL,
        clientId: contact.client.id,
        dedupeKey: `admin.contact-activated:${contact.id}`,
        data: { contactName: contact.name, companyName: contact.client.companyName, reference: contact.client.reference, url },
      });
    }
    return { email: contact.email };
  });
}

/* ─── Client portal: own company only ──────────────────────────────────────── */

/** The client's own company. Internal notes and admin-only fields are never selected. */
export async function getOwnClient(actor: ClientActor) {
  const client = await db.client.findUnique({
    where: { id: actor.clientId },
    select: {
      reference: true, companyName: true, industry: true, website: true, email: true, phone: true,
      addressLine1: true, addressLine2: true, city: true, state: true, postalCode: true, country: true, gstin: true,
      status: true, servicesRequested: true, createdAt: true,
      contacts: { where: { status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, name: true, email: true, designation: true, isPrimary: true, status: true } },
    },
  });
  if (!client) throw notFound("Client");
  return client;
}

/* ─── Admin dashboard ─────────────────────────────────────────────────────── */

export async function adminOverview(actor: Actor | null) {
  assertAdmin(actor);
  const since = new Date(Date.now() - 30 * 86_400_000);
  const [byStatus, newClients, pendingInvites, activeContacts, deadJobs, failedEmails, recent, openProjects, dueSoon] = await Promise.all([
    db.client.groupBy({ by: ["status"], _count: { _all: true } }),
    db.client.count({ where: { createdAt: { gte: since } } }),
    db.clientContact.count({ where: { status: "INVITED" } }),
    db.clientContact.count({ where: { status: "ACTIVE" } }),
    db.job.count({ where: { status: "DEAD", dismissedAt: null } }),
    db.emailMessage.count({ where: { status: { in: ["FAILED", "BOUNCED"] } } }),
    db.auditLog.findMany({ where: { clientId: { not: null } }, orderBy: { at: "desc" }, take: 8, select: { id: true, at: true, action: true, clientId: true } }),
    db.project.count({ where: { status: { in: ["PLANNING", "IN_PROGRESS", "IN_REVIEW"] } } }),
    db.project.findMany({
      where: { status: { in: ["PLANNING", "IN_PROGRESS", "IN_REVIEW"] }, dueDate: { not: null, lte: new Date(Date.now() + 14 * 86_400_000) } },
      orderBy: { dueDate: "asc" }, take: 5, select: { id: true, name: true, reference: true, dueDate: true, client: { select: { companyName: true } } },
    }),
  ]);
  const counts = Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])) as Partial<Record<ClientStatusValue, number>>;
  const ids = [...new Set(recent.map((r) => r.clientId!))];
  const names = new Map((await db.client.findMany({ where: { id: { in: ids } }, select: { id: true, companyName: true } })).map((c) => [c.id, c.companyName]));
  return {
    counts,
    total: Object.entries(counts).filter(([s]) => s !== "ARCHIVED").reduce((a, [, n]) => a + (n ?? 0), 0),
    newClients, pendingInvites, activeContacts, deadJobs, failedEmails, openProjects, dueSoon,
    recent: recent.map((r) => ({ ...r, companyName: names.get(r.clientId!) ?? "Client" })),
  };
}
