import "server-only";
import type { Tx } from "./db";
import { env } from "./env";
import { queueEmail } from "./email/send";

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

/** Active portal contacts of a client, or the company email when nobody uses the portal yet. */
export async function clientRecipients(tx: Tx, clientId: string) {
  const contacts = await tx.clientContact.findMany({ where: { clientId, status: "ACTIVE", userId: { not: null } }, select: { id: true, name: true, email: true, userId: true } });
  if (contacts.length) return contacts;
  const c = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { companyName: true, email: true } });
  return [{ id: `client:${clientId}`, name: c.companyName, email: c.email, userId: null as string | null }];
}

export async function notifyClient(tx: Tx, clientId: string, n: { kind: string; title: string; body?: string | null; href: string; key: string; email?: { subject: string; heading: string; intro: string; rows?: Rows; quote?: string | null; cta: string } }) {
  for (const c of await clientRecipients(tx, clientId)) {
    if (c.userId) await tx.notification.upsert({ where: { dedupeKey: `${n.key}:${c.userId}` }, create: { userId: c.userId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 300) ?? null, href: n.href, dedupeKey: `${n.key}:${c.userId}` }, update: {} });
    if (n.email) await queueEmail(tx, { template: "portal.notice", to: c.email, clientId, dedupeKey: `mail:${n.key}:${c.id}`, data: { ...n.email, name: c.name, url: `${env.PORTAL_URL}${n.href}` } });
  }
}
