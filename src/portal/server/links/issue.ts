import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { ClientLinkPurpose } from "@/portal/generated/prisma/client";
import type { Tx } from "../db";
import { env } from "../env";

/** How long each kind of link works, in days, unless the owner picks another lifetime. */
export const LINK_DAYS: Record<ClientLinkPurpose, number> = { FILE: 30, ONBOARDING: 30, OFFER: 30, SIGNATURE: 30, INVOICE: 60, DELIVERABLE: 30, CHANGE: 30, AMC: 30 };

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
