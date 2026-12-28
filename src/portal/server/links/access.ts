import "server-only";
import type { ClientLinkPurpose } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { AppError, notFound } from "../errors";
import type { ClientActor } from "../auth/policy";
import { completeLink, openLink, targetBelongsToClient } from "./service";

/**
 * What a client link may do. A link stands in for a signed in contact, but only for its one record:
 * every page view and every action resolves the link again from the token, checks it still works, that
 * its record is still this client's, and acts as the link's contact. Ids from the browser are never used
 * to choose the record.
 */

export type LinkContext = Awaited<ReturnType<typeof openLink>> & { actor: ClientActor | null };

/** The contact a link was sent to, as the person acting. Null when the link went to nobody in particular. */
async function actorFor(link: { clientId: string; contactId: string | null }): Promise<ClientActor | null> {
  if (!link.contactId) return null;
  const c = await db.clientContact.findFirst({ where: { id: link.contactId, clientId: link.clientId }, select: { id: true, userId: true, name: true, email: true, status: true } });
  if (!c || c.status === "DISABLED") return null;
  return { role: "CLIENT", userId: c.userId, name: c.name, email: c.email, clientId: link.clientId, contactId: c.id };
}

/** For a link page: the link in any state (the page explains expired and cancelled links). Counts the open. */
export async function viewLink(token: string) {
  const link = await openLink(token);
  if (link.state !== "open" && link.state !== "done") return { ...link, actor: null, belongs: false };
  const belongs = await targetBelongsToClient(link.purpose, link.targetId, link.clientId);
  return { ...link, actor: belongs ? await actorFor(link) : null, belongs };
}

/**
 * For an action: the link must still work, be for this kind of record, and have a contact who is not
 * turned off. Throws not found otherwise, with no hint about why.
 */
export async function actLink(token: string, purpose: ClientLinkPurpose | ClientLinkPurpose[]) {
  const link = await openLink(token, { count: false });
  const allowed = Array.isArray(purpose) ? purpose : [purpose];
  if (!allowed.includes(link.purpose)) throw notFound("Link");
  if (link.state === "expired") throw new AppError("CONFLICT", "This link has expired. Ask us and we will send you a new one.");
  if (link.state === "cancelled") throw new AppError("CONFLICT", "This link was replaced or cancelled. Ask us for a new one.");
  if (link.state === "done") throw new AppError("CONFLICT", "This step is already complete. Thank you.");
  if (!(await targetBelongsToClient(link.purpose, link.targetId, link.clientId))) throw notFound("Link");
  const actor = await actorFor(link);
  if (!actor) throw new AppError("CONFLICT", "This link is not addressed to a person who can respond. Ask us for a new one.");
  return { link, actor };
}

/** Marks the link used once its step is finished, so it shows as done and cannot repeat the step. */
export const finishLink = (linkId: string) => completeLink(linkId);

/**
 * The files a link may open: only those that belong to its one record. Document PDFs are included
 * by the file behind each document version.
 */
export async function linkFileIds(link: { purpose: ClientLinkPurpose; targetId: string; clientId: string }): Promise<Set<string>> {
  const ids = new Set<string>();
  const add = (v: string | null | undefined) => { if (v) ids.add(v); };
  const docFiles = async (documentId: string | null | undefined) => {
    if (!documentId) return;
    for (const v of await db.documentVersion.findMany({ where: { documentId, document: { clientId: link.clientId } }, select: { fileId: true } })) add(v.fileId);
  };
  switch (link.purpose) {
    case "FILE": add(link.targetId); break;
    case "OFFER": {
      const o = await db.offer.findFirst({ where: { id: link.targetId, clientId: link.clientId }, select: { sentVersion: true, versions: { select: { version: true, documentVersion: { select: { fileId: true } } } } } });
      add(o?.versions.find((v) => v.version === o.sentVersion)?.documentVersion?.fileId);
      break;
    }
    case "SIGNATURE": {
      const r = await db.signatureRequest.findFirst({ where: { id: link.targetId, clientId: link.clientId }, select: { signedFileId: true, documentVersion: { select: { fileId: true } } } });
      add(r?.documentVersion.fileId); add(r?.signedFileId);
      break;
    }
    case "INVOICE": {
      const inv = await db.invoice.findFirst({ where: { id: link.targetId, clientId: link.clientId }, select: { documentId: true, payments: { select: { receipt: { select: { documentId: true } } } }, creditNotes: { select: { documentId: true } } } });
      if (!inv) break;
      await docFiles(inv.documentId);
      for (const p of inv.payments) await docFiles(p.receipt?.documentId);
      for (const n of inv.creditNotes) await docFiles(n.documentId);
      break;
    }
    case "DELIVERABLE": {
      const files = await db.deliverableFile.findMany({ where: { version: { deliverableId: link.targetId, status: { not: "DRAFT" }, deliverable: { clientId: link.clientId } } }, select: { fileId: true } });
      for (const f of files) add(f.fileId);
      break;
    }
    case "CHANGE": {
      const c = await db.changeRequest.findFirst({ where: { id: link.targetId, clientId: link.clientId }, select: { documentId: true } });
      await docFiles(c?.documentId);
      break;
    }
    case "ONBOARDING": {
      const files = await db.onboardingFile.findMany({ where: { formId: link.targetId, form: { clientId: link.clientId } }, select: { fileId: true } });
      for (const f of files) add(f.fileId);
      break;
    }
    case "AMC": {
      const a = await db.careAgreement.findFirst({ where: { id: link.targetId, clientId: link.clientId }, select: { documentId: true } });
      await docFiles(a?.documentId);
      break;
    }
  }
  return ids;
}
