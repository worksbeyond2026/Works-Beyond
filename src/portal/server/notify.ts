import "server-only";
import type { Tx } from "./db";
import { env } from "./env";
import { queueEmail } from "./email/send";
import { issueEmailLink } from "./links/issue";
import type { ClientLinkPurpose } from "@/portal/generated/prisma/client";

/**
 * In app notifications plus a queued email, written in the caller's transaction so they appear only
 * if the change they describe is saved. Dedupe keys make retries harmless.
 */
type Rows = [string, string][];

export async function notifyAdmins(tx: Tx, n: { kind: string; title: string; body?: string | null; href: string; key: string; clientId?: string | null; email?: { subject: string; heading: string; intro: string; rows?: Rows; quote?: string | null } }) {
  const admins = await tx.user.findMany({ where: { role: "ADMIN", status: "ACTIVE" }, select: { id: true } });
  for (const a of admins) {
    await tx.notification.upsert({ where: { dedupeKey: `${n.key}:${a.id}` }, create: { userId: a.id, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 300) ?? null, href: n.href, dedupeKey: `${n.key}:${a.id}` }, update: {} });
  }
  if (n.email && env.ADMIN_NOTIFICATION_EMAIL) {
    await queueEmail(tx, { template: "admin.notice", to: env.ADMIN_NOTIFICATION_EMAIL, clientId: n.clientId ?? null, dedupeKey: `mail:${n.key}`, data: { ...n.email, url: `${env.PORTAL_URL}${n.href}` } });
  }
}

/** The client's contacts (everyone not turned off), or the company email when there is no contact. */
export async function clientRecipients(tx: Tx, clientId: string) {
  const contacts = await tx.clientContact.findMany({ where: { clientId, status: { not: "DISABLED" } }, orderBy: [{ isPrimary: "desc" }, { createdAt: "asc" }], select: { id: true, name: true, email: true } });
  if (contacts.length) return contacts.map((c) => ({ ...c, contactId: c.id as string | null }));
  const c = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { companyName: true, email: true } });
  return [{ id: `client:${clientId}`, name: c.companyName, email: c.email, contactId: null as string | null }];
}

/**
 * An email to the client. There is no client portal: when the email is about something the client acts
 * on, each contact gets their own secure link to that one record; otherwise the button opens WhatsApp.
 */
export async function notifyClient(tx: Tx, clientId: string, n: { key: string; link?: { purpose: ClientLinkPurpose; targetId: string }; email?: { subject: string; heading: string; intro: string; rows?: Rows; quote?: string | null; cta?: string } }) {
  if (!n.email) return;
  for (const c of await clientRecipients(tx, clientId)) {
    const url = n.link && c.contactId ? await issueEmailLink(tx, { clientId, contactId: c.contactId, purpose: n.link.purpose, targetId: n.link.targetId }) : null;
    await queueEmail(tx, { template: "portal.notice", to: c.email, clientId, dedupeKey: `mail:${n.key}:${c.id}`, data: { ...n.email, cta: n.email.cta ?? "Open it", name: c.name, url } });
  }
}
