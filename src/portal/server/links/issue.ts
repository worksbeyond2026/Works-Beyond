import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { ClientLinkPurpose } from "@/portal/generated/prisma/client";
import type { Tx } from "../db";
import { env } from "../env";

/**
 * How long each kind of link works, in days, unless the owner picks another lifetime when sending it.
 * Short on purpose: a link in a chat or inbox should not stay usable for weeks. A link also closes for good
 * once its step is done (form sent in, signed, accepted, paid). Reminders send a fresh link.
 */
export const LINK_DAYS: Record<ClientLinkPurpose, number> = { FILE: 3, ONBOARDING: 3, OFFER: 3, SIGNATURE: 3, INVOICE: 3, DELIVERABLE: 3, CHANGE: 3, AMC: 3 };

export const linkHash = (s: string) => createHash("sha256").update(s).digest("hex");

/**
 * A link for an automatic email, written in the caller's transaction so it exists only if the change
 * it is about is saved. One per email and person; it never cancels a link the owner sent by hand.
 * The URL goes into the email only; the outbox drops it once the email is sent.
 */
export async function issueEmailLink(tx: Tx, l: { clientId: string; contactId: string; purpose: ClientLinkPurpose; targetId: string; days?: number }) {
  const token = randomBytes(32).toString("base64url");
  await tx.clientLink.create({
    data: { clientId: l.clientId, contactId: l.contactId, purpose: l.purpose, targetId: l.targetId, tokenHash: linkHash(token), expiresAt: new Date(Date.now() + (l.days ?? LINK_DAYS[l.purpose]) * 86_400_000), createdById: null, emailedAt: new Date() },
    select: { id: true },
  });
  return `${env.PORTAL_URL}/l/${token}`;
}
