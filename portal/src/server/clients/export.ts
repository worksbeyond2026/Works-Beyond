import "server-only";
import { db } from "../db";
import { audit } from "../audit";
import { notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";

/**
 * Everything the portal holds about one client, as JSON, for the owner to answer a data request or
 * keep an offline copy. File contents are listed (name, size, hash), not embedded. Audited.
 */
export async function exportClient(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const client = await db.client.findUnique({ where: { id: clientId } });
  if (!client) throw notFound("Client");
  const where = { clientId };
  const [contacts, projects, meetings, documents, offers, invoices, payments, deliverables, changes, support, retainers, onboarding, files] = await Promise.all([
    db.clientContact.findMany({ where, select: { name: true, email: true, phone: true, designation: true, isPrimary: true, status: true, createdAt: true, activatedAt: true } }),
    db.project.findMany({ where, include: { milestones: true, updates: { where: { visibility: "CLIENT" } }, feedback: true } }),
    db.meeting.findMany({ where, select: { reference: true, title: true, type: true, startsAt: true, endsAt: true, status: true, mode: true, notes: true } }),
    db.document.findMany({ where, select: { id: true, type: true, title: true, status: true, createdAt: true, versions: { select: { version: true, pdfStatus: true, createdAt: true, file: { select: { sha256: true } } } } } }),
    db.offer.findMany({ where, select: { reference: true, kind: true, title: true, status: true, validUntil: true, createdAt: true } }),
    db.invoice.findMany({ where, include: { items: true } }),
    db.payment.findMany({ where, include: { receipt: { select: { number: true, amountMinor: true, createdAt: true } } } }),
    db.deliverable.findMany({ where, select: { reference: true, title: true, status: true, versions: { select: { version: true, status: true, contentHash: true, decidedAt: true, decidedByName: true, decisionNote: true } } } }),
    db.changeRequest.findMany({ where, select: { reference: true, title: true, status: true, createdAt: true } }),
    db.supportRequest.findMany({ where, select: { reference: true, subject: true, category: true, status: true, createdAt: true, messages: { select: { authorName: true, body: true, createdAt: true } } } }),
    db.retainer.findMany({ where, select: { reference: true, title: true, status: true, startDate: true } }),
    db.onboardingForm.findMany({ where, select: { service: true, status: true, answers: true, submittedAt: true, submittedByName: true } }),
    db.storedFile.findMany({ where: { clientId }, select: { filename: true, contentType: true, sizeBytes: true, sha256: true, createdAt: true } }),
  ]);
  await audit(actor, { action: "client.exported", entityType: "Client", entityId: clientId, clientId });
  const { internalNotes: _internal, ...profile } = client;
  void _internal;
  const data = { exportedAt: new Date().toISOString(), client: profile, contacts, projects: projects.map(({ internalNotes: _n, ...p }) => (void _n, p)), meetings: meetings, documents, offers, invoices: invoices.map(({ internalNotes: _n, ...i }) => (void _n, i)), payments, deliverables, changeRequests: changes, support, retainers, onboarding, files };
  return { reference: client.reference, json: JSON.stringify(data, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2) };
}
