import "server-only";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { assertAdmin, type Actor } from "../auth/policy";
import { workbook, type Sheet } from "../xlsx";
import { DAY, daysUntil, today } from "./common";
import { allowanceOf, amcStatus } from "./amc";
import { activityCategoryLabel, activityStatusLabel, amcStatusLabel, assetKindLabel, autoRenewLabel, classLabel, healthLabel, priorityLabel, renewalCategoryLabel, renewalStatusLabel, requestStatusLabel, responsibilityLabel, serviceKindLabel, serviceStatusLabel } from "./types";

/**
 * Excel workbooks for the owner: every client, a filtered set, or one client in full. Admin only and
 * audited. Never included: passwords, codes, tokens, keys, signature images, internal notes, file bytes.
 * Every sheet carries the client reference so rows can be matched across sheets.
 */

const invoiceDisplay = (status: string, due: Date) => {
  if (status === "ISSUED" || status === "PARTIALLY_PAID") return due < today() ? "Overdue" : status === "ISSUED" ? "Unpaid" : "Partially paid";
  return status.charAt(0) + status.slice(1).toLowerCase().replace(/_/g, " ");
};

export const CLIENT_FILTERS = [["all", "All clients"], ["active", "Active clients"], ["inactive", "Archived or inactive"], ["amc", "With an active AMC"], ["noamc", "Without an active AMC"], ["renewals", "With renewals in the next 30 days"], ["overdue", "With overdue payments"]] as const;
const filterSchema = z.object({
  filter: z.enum(["all", "active", "inactive", "amc", "noamc", "renewals", "overdue", "selected"]).catch("all"),
  ids: z.array(z.string().max(40)).max(500).default([]),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
});

async function clientIds(raw: unknown) {
  const f = filterSchema.parse(raw ?? {});
  const t = today();
  const and: Prisma.ClientWhereInput[] = [];
  if (f.from) and.push({ createdAt: { gte: new Date(`${f.from}T00:00:00+05:30`) } });
  if (f.to) and.push({ createdAt: { lt: new Date(new Date(`${f.to}T00:00:00+05:30`).getTime() + DAY) } });
  const activeAmc: Prisma.ClientWhereInput = { careAgreements: { some: { status: "OPEN", terms: { some: { status: "ACTIVE", startsOn: { lte: t }, endsOn: { gt: t } } } } } };
  if (f.filter === "active") and.push({ status: "ACTIVE", archivedAt: null });
  if (f.filter === "inactive") and.push({ OR: [{ status: { in: ["INACTIVE", "ARCHIVED"] } }, { archivedAt: { not: null } }] });
  if (f.filter === "amc") and.push(activeAmc);
  if (f.filter === "noamc") and.push({ NOT: activeAmc });
  if (f.filter === "renewals") and.push({ renewals: { some: { status: { in: ["UPCOMING", "INVOICED", "PAID"] }, dueOn: { lte: new Date(t.getTime() + 30 * DAY) } } } });
  if (f.filter === "overdue") and.push({ invoices: { some: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, dueDate: { lt: t } } } });
  if (f.filter === "selected") { if (!f.ids.length) throw new AppError("INVALID", "Tick the clients to export."); and.push({ id: { in: f.ids } }); }
  const rows = await db.client.findMany({ where: { AND: and }, select: { id: true }, orderBy: { reference: "asc" }, take: 5000 });
  return { ids: rows.map((r) => r.id), filter: f };
}

async function sheetsFor(ids: string[], full: boolean): Promise<Sheet[]> {
  const where = { clientId: { in: ids } };
  const t = today();
  const [clients, assets, services, agreements, renewals, activities, requests, invoices, payments] = await Promise.all([
    db.client.findMany({ where: { id: { in: ids } }, orderBy: { reference: "asc" }, include: { contacts: { orderBy: { isPrimary: "desc" } } } }),
    db.digitalAsset.findMany({ where, orderBy: { createdAt: "asc" }, include: { project: { select: { name: true } } } }),
    db.careService.findMany({ where, orderBy: { expiresOn: { sort: "asc", nulls: "last" } }, include: { asset: { select: { name: true } } } }),
    db.careAgreement.findMany({ where, orderBy: { reference: "asc" }, include: { terms: { orderBy: { number: "asc" }, include: { termVersion: true, invoice: { select: { number: true, status: true, dueDate: true } } } }, versions: { orderBy: { number: "desc" }, take: 1 }, coverage: { include: { asset: { select: { name: true } } } } } }),
    db.renewal.findMany({ where, orderBy: { dueOn: "asc" }, include: { service: { select: { name: true } }, agreement: { select: { reference: true, title: true } }, invoice: { select: { number: true, status: true } } } }),
    db.maintenanceActivity.findMany({ where, orderBy: { performedOn: "desc" }, include: { asset: { select: { name: true } }, term: { select: { number: true, agreement: { select: { reference: true } } } } } }),
    db.updateRequest.findMany({ where, orderBy: { createdAt: "desc" }, include: { asset: { select: { name: true } }, offer: { select: { reference: true, status: true } } } }),
    db.invoice.findMany({ where: { ...where, status: { not: "DRAFT" } }, orderBy: { issueDate: "desc" } }),
    db.payment.findMany({ where, orderBy: { paidOn: "desc" }, include: { invoice: { select: { number: true } }, receipt: { select: { number: true } } } }),
  ]);
  const ref = new Map(clients.map((c) => [c.id, c.reference]));
  const name = new Map(clients.map((c) => [c.id, c.companyName]));
  const base = (clientId: string) => ({ clientRef: ref.get(clientId), company: name.get(clientId) });
  const outstanding = new Map<string, bigint>();
  for (const i of invoices) if (i.status === "ISSUED" || i.status === "PARTIALLY_PAID") outstanding.set(i.clientId, (outstanding.get(i.clientId) ?? 0n) + i.totalMinor - i.paidMinor - i.creditedMinor);
  const amc = await Promise.all(agreements.map(async (a) => {
    const cur = a.terms.find((x) => x.status === "ACTIVE" && x.startsOn <= t && x.endsOn > t) ?? null;
    return { a, cur, b: cur ? await allowanceOf(db, cur.id) : null, display: amcStatus(a, t) };
  }));
  const activeAmc = new Map<string, Date>();
  for (const { a, cur } of amc) if (cur && a.status === "OPEN") activeAmc.set(a.clientId, new Date(cur.endsOn.getTime() - DAY));
  const C = { clientRef: { header: "Client ref", key: "clientRef" }, company: { header: "Company", key: "company" } } as const;

  const sheets: Sheet[] = [
    { name: "Client Directory", columns: [C.clientRef, C.company, { header: "Status", key: "status" }, { header: "Business type", key: "businessType" }, { header: "Industry", key: "industry" }, { header: "Primary contact", key: "contact" }, { header: "Designation", key: "designation" }, { header: "Email", key: "email" }, { header: "Phone", key: "phone" }, { header: "WhatsApp", key: "whatsapp" }, { header: "Alternate phone", key: "alt" }, { header: "Address", key: "address" }, { header: "City", key: "city" }, { header: "State", key: "state" }, { header: "Country", key: "country" }, { header: "Postal code", key: "postal" }, { header: "GSTIN", key: "gstin" }, { header: "Preferred contact", key: "channel" }, { header: "Source", key: "source" }, { header: "Client since", key: "since", type: "date" }, { header: "Registered", key: "registered", type: "date" }, { header: "Services", key: "services" }, { header: "Active AMC", key: "amc" }, { header: "AMC until", key: "amcUntil", type: "date" }, { header: "Outstanding", key: "outstanding", type: "money" }],
      rows: clients.map((c) => { const p = c.contacts.find((x) => x.isPrimary) ?? c.contacts[0]; return { ...base(c.id), status: c.archivedAt ? "Archived" : c.status, businessType: c.businessType, industry: c.industry, contact: p?.name, designation: p?.designation, email: c.email, phone: c.phone, whatsapp: c.whatsapp, alt: c.altPhone, address: [c.addressLine1, c.addressLine2].filter(Boolean).join(", "), city: c.city, state: c.state, country: c.country, postal: c.postalCode, gstin: c.gstin, channel: c.preferredChannel, source: c.source, since: c.relationshipSince, registered: c.createdAt, services: c.servicesRequested, amc: activeAmc.has(c.id), amcUntil: activeAmc.get(c.id) ?? null, outstanding: outstanding.get(c.id) ?? 0n }; }) },
    { name: "Websites", columns: [C.clientRef, C.company, { header: "Name", key: "name" }, { header: "Type", key: "kind" }, { header: "Address", key: "url" }, { header: "Project", key: "project" }, { header: "Launched", key: "launched", type: "date" }, { header: "Technology", key: "tech" }, { header: "Platform", key: "platform" }, { header: "Deployment", key: "deploy" }, { header: "Monitored", key: "monitor" }, { header: "Health", key: "health" }, { header: "Last check", key: "checked", type: "datetime" }, { header: "Last maintenance", key: "maint", type: "date" }, { header: "Last backup", key: "backup", type: "date" }, { header: "Last update", key: "update", type: "date" }, { header: "Support", key: "support" }, { header: "Archived", key: "archived" }],
      rows: assets.map((a) => ({ ...base(a.clientId), name: a.name, kind: assetKindLabel[a.kind], url: a.url, project: a.project?.name, launched: a.launchedOn, tech: a.techStack, platform: a.deploymentPlatform, deploy: a.deploymentStatus, monitor: a.monitor, health: a.monitor ? healthLabel[a.health] : "Not monitored", checked: a.lastCheckedAt, maint: a.lastMaintenanceOn, backup: a.lastBackupOn, update: a.lastUpdateOn, support: a.supportStatus, archived: !!a.archivedAt })) },
    { name: "Domains", columns: [C.clientRef, C.company, { header: "Domain", key: "name" }, { header: "Website", key: "asset" }, { header: "Registrar", key: "provider" }, { header: "Registered owner", key: "owner" }, { header: "Registered", key: "started", type: "date" }, { header: "Expires", key: "expires", type: "date" }, { header: "Days left", key: "days", type: "integer" }, { header: "Term (months)", key: "term", type: "integer" }, { header: "Estimated renewal", key: "cost", type: "money" }, { header: "Renewed by", key: "resp" }, { header: "Works Beyond may renew", key: "may" }, { header: "Auto renew", key: "auto" }, { header: "Nameservers", key: "ns" }, { header: "DNS provider", key: "dns" }, { header: "Status", key: "status" }, { header: "Last verified", key: "verified", type: "date" }, { header: "Verified from", key: "source" }],
      rows: services.filter((s) => s.kind === "DOMAIN").map((s) => ({ ...base(s.clientId), name: s.name, asset: s.asset?.name, provider: s.provider, owner: s.registeredOwner, started: s.startedOn, expires: s.expiresOn, days: s.expiresOn ? daysUntil(s.expiresOn, t) : null, term: s.termMonths, cost: s.estimatedMinor, resp: responsibilityLabel[s.responsibility], may: s.wbMayRenew, auto: autoRenewLabel[s.autoRenew], ns: s.nameservers, dns: s.dnsProvider, status: serviceStatusLabel[s.status], verified: s.lastVerifiedOn, source: s.verificationSource })) },
    { name: "Hosting and Services", columns: [C.clientRef, C.company, { header: "Type", key: "kind" }, { header: "Name", key: "name" }, { header: "Provider", key: "provider" }, { header: "Plan", key: "plan" }, { header: "Account reference", key: "account" }, { header: "Website", key: "asset" }, { header: "Started", key: "started", type: "date" }, { header: "Renews or expires", key: "expires", type: "date" }, { header: "Days left", key: "days", type: "integer" }, { header: "Estimated renewal", key: "cost", type: "money" }, { header: "Renewed by", key: "resp" }, { header: "Auto renew", key: "auto" }, { header: "Status", key: "status" }, { header: "Last verified", key: "verified", type: "date" }],
      rows: services.filter((s) => s.kind !== "DOMAIN").map((s) => ({ ...base(s.clientId), kind: serviceKindLabel[s.kind], name: s.name, provider: s.provider, plan: s.plan, account: s.accountRef, asset: s.asset?.name, started: s.startedOn, expires: s.expiresOn, days: s.expiresOn ? daysUntil(s.expiresOn, t) : null, cost: s.estimatedMinor, resp: responsibilityLabel[s.responsibility], auto: autoRenewLabel[s.autoRenew], status: serviceStatusLabel[s.status], verified: s.lastVerifiedOn })) },
    { name: "AMC Agreements", columns: [C.clientRef, C.company, { header: "AMC ref", key: "ref" }, { header: "Title", key: "title" }, { header: "Plan", key: "plan" }, { header: "Status", key: "status" }, { header: "Covers", key: "covers" }, { header: "Yearly fee", key: "fee", type: "money" }, { header: "Discount", key: "discount", type: "money" }, { header: "Net fee", key: "net", type: "money" }, { header: "Updates per year", key: "allowance", type: "integer" }, { header: "Current year from", key: "from", type: "date" }, { header: "Current year until", key: "until", type: "date" }, { header: "Updates used", key: "used", type: "integer" }, { header: "In progress", key: "reserved", type: "integer" }, { header: "Remaining", key: "remaining", type: "integer" }, { header: "Created", key: "created", type: "date" }, { header: "Cancelled", key: "cancelled", type: "date" }],
      rows: amc.map(({ a, cur, b, display }) => { const v = cur?.termVersion ?? a.versions[0]!; return { ...base(a.clientId), ref: a.reference, title: a.title, plan: v.planName, status: amcStatusLabel[display], covers: a.coverage.map((c) => c.asset.name), fee: v.feeMinor, discount: v.discountMinor, net: v.feeMinor - v.discountMinor, allowance: v.allowance, from: cur?.startsOn ?? null, until: cur ? new Date(cur.endsOn.getTime() - DAY) : null, used: b?.used ?? null, reserved: b?.reserved ?? null, remaining: b?.remaining ?? null, created: a.createdAt, cancelled: a.cancelledAt }; }) },
    { name: "AMC Years", columns: [C.clientRef, { header: "AMC ref", key: "ref" }, { header: "Year", key: "n", type: "integer" }, { header: "From", key: "from", type: "date" }, { header: "Until", key: "until", type: "date" }, { header: "Status", key: "status" }, { header: "Fee", key: "fee", type: "money" }, { header: "Discount", key: "discount", type: "money" }, { header: "Updates", key: "allowance", type: "integer" }, { header: "Invoice", key: "invoice" }, { header: "Invoice status", key: "invStatus" }, { header: "Activated", key: "activated", type: "datetime" }],
      rows: agreements.flatMap((a) => a.terms.map((x) => ({ clientRef: ref.get(a.clientId), ref: a.reference, n: x.number, from: x.startsOn, until: new Date(x.endsOn.getTime() - DAY), status: x.status, fee: x.termVersion.feeMinor, discount: x.termVersion.discountMinor, allowance: x.termVersion.allowance, invoice: x.invoice?.number, invStatus: x.invoice ? invoiceDisplay(x.invoice.status, x.invoice.dueDate) : null, activated: x.activatedAt }))) },
    { name: "Upcoming Renewals", columns: [C.clientRef, C.company, { header: "Category", key: "cat" }, { header: "What", key: "what" }, { header: "Due", key: "due", type: "date" }, { header: "Days left", key: "days", type: "integer" }, { header: "Amount", key: "amount", type: "money" }, { header: "Renewed by", key: "resp" }, { header: "Status", key: "status" }, { header: "Invoice", key: "invoice" }, { header: "Last reminder", key: "reminded", type: "datetime" }],
      rows: renewals.filter((r) => ["UPCOMING", "INVOICED", "PAID"].includes(r.status)).map((r) => ({ ...base(r.clientId), cat: renewalCategoryLabel[r.category], what: r.service?.name ?? r.agreement?.title, due: r.dueOn, days: daysUntil(r.dueOn, t), amount: r.amountMinor, resp: responsibilityLabel[r.responsibility], status: renewalStatusLabel[r.status], invoice: r.invoice?.number, reminded: r.lastRemindedAt })) },
    { name: "Renewal History", columns: [C.clientRef, C.company, { header: "Category", key: "cat" }, { header: "What", key: "what" }, { header: "Was due", key: "due", type: "date" }, { header: "Outcome", key: "status" }, { header: "Confirmed", key: "done", type: "datetime" }, { header: "New expiry", key: "newExp", type: "date" }, { header: "Evidence", key: "evidence" }, { header: "Amount", key: "amount", type: "money" }, { header: "Invoice", key: "invoice" }, { header: "Note", key: "note" }],
      rows: renewals.filter((r) => !["UPCOMING", "INVOICED", "PAID"].includes(r.status)).map((r) => ({ ...base(r.clientId), cat: renewalCategoryLabel[r.category], what: r.service?.name ?? r.agreement?.title, due: r.dueOn, status: renewalStatusLabel[r.status], done: r.completedAt, newExp: r.newExpiresOn, evidence: r.evidence, amount: r.amountMinor, invoice: r.invoice?.number, note: r.note })) },
    { name: "Maintenance Activities", columns: [C.clientRef, C.company, { header: "Date", key: "date", type: "date" }, { header: "Website", key: "asset" }, { header: "AMC", key: "amc" }, { header: "Area", key: "cat" }, { header: "Work", key: "title" }, { header: "Found", key: "found" }, { header: "Action", key: "action" }, { header: "Outcome", key: "outcome" }, { header: "Status", key: "status" }, { header: "Next step", key: "next" }, { header: "Shown to client", key: "visible" }, { header: "Withdrawn", key: "withdrawn" }, { header: "Recorded by", key: "by" }],
      rows: activities.map((a) => ({ ...base(a.clientId), date: a.performedOn, asset: a.asset?.name, amc: a.term ? `${a.term.agreement.reference} year ${a.term.number}` : null, cat: activityCategoryLabel[a.category] ?? a.category, title: a.title, found: a.found, action: a.action, outcome: a.outcome, status: activityStatusLabel[a.status], next: a.nextAction, visible: a.clientVisible, withdrawn: a.withdrawnAt ? `Yes: ${a.withdrawReason}` : "No", by: a.createdByName })) },
    { name: "Update Requests", columns: [C.clientRef, C.company, { header: "Ref", key: "ref" }, { header: "Title", key: "title" }, { header: "Website", key: "asset" }, { header: "Priority", key: "priority" }, { header: "Status", key: "status" }, { header: "Type", key: "cls" }, { header: "Complimentary", key: "free" }, { header: "Quotation", key: "quote" }, { header: "Submitted", key: "created", type: "datetime" }, { header: "Submitted by", key: "by" }, { header: "Completed", key: "done", type: "datetime" }],
      rows: requests.map((q) => ({ ...base(q.clientId), ref: q.reference, title: q.title, asset: q.asset?.name, priority: priorityLabel[q.priority], status: requestStatusLabel[q.status], cls: q.classification ? classLabel[q.classification] : null, free: q.complimentary, quote: q.offer ? `${q.offer.reference} (${q.offer.status.toLowerCase()})` : null, created: q.createdAt, by: q.submittedByName, done: q.completedAt })) },
    { name: "Invoices", columns: [C.clientRef, C.company, { header: "Number", key: "number" }, { header: "Kind", key: "kind" }, { header: "Title", key: "title" }, { header: "Status", key: "status" }, { header: "Issued", key: "issued", type: "date" }, { header: "Due", key: "due", type: "date" }, { header: "Subtotal", key: "sub", type: "money" }, { header: "Tax", key: "tax", type: "money" }, { header: "Total", key: "total", type: "money" }, { header: "Paid", key: "paid", type: "money" }, { header: "Credited", key: "credited", type: "money" }, { header: "Balance", key: "balance", type: "money" }],
      rows: invoices.map((i) => ({ ...base(i.clientId), number: i.number, kind: i.kind, title: i.title, status: invoiceDisplay(i.status, i.dueDate), issued: i.issueDate, due: i.dueDate, sub: i.subtotalMinor, tax: i.taxMinor, total: i.totalMinor, paid: i.paidMinor, credited: i.creditedMinor, balance: ["ISSUED", "PARTIALLY_PAID"].includes(i.status) ? i.totalMinor - i.paidMinor - i.creditedMinor : 0n })) },
    { name: "Payments", columns: [C.clientRef, C.company, { header: "Invoice", key: "invoice" }, { header: "Paid on", key: "paidOn", type: "date" }, { header: "Amount", key: "amount", type: "money" }, { header: "Refunded", key: "refunded", type: "money" }, { header: "Method", key: "method" }, { header: "Source", key: "source" }, { header: "Status", key: "status" }, { header: "Reference", key: "reference" }, { header: "Receipt", key: "receipt" }],
      rows: payments.map((p) => ({ ...base(p.clientId), invoice: p.invoice.number, paidOn: p.paidOn, amount: p.amountMinor, refunded: p.refundedMinor, method: p.method, source: p.source, status: p.status, reference: p.reference ?? p.providerPaymentId, receipt: p.receipt?.number })) },
  ];
  if (!full) return sheets;

  // One client in full also lists contacts, projects and the other records the portal holds.
  const [projects, documents, offers, support, meetings, onboarding] = await Promise.all([
    db.project.findMany({ where, orderBy: { createdAt: "asc" } }),
    db.document.findMany({ where, orderBy: { createdAt: "asc" }, select: { clientId: true, reference: true, type: true, title: true, status: true, sharedAt: true, createdAt: true } }),
    db.offer.findMany({ where, orderBy: { createdAt: "asc" }, select: { clientId: true, reference: true, kind: true, title: true, status: true, validUntil: true, createdAt: true } }),
    db.supportRequest.findMany({ where, orderBy: { createdAt: "asc" }, select: { clientId: true, reference: true, subject: true, category: true, status: true, createdAt: true, resolvedAt: true } }),
    db.meeting.findMany({ where, orderBy: { startsAt: "asc" }, select: { clientId: true, reference: true, title: true, type: true, startsAt: true, status: true } }),
    db.onboardingForm.findMany({ where, select: { clientId: true, service: true, status: true, answers: true, submittedAt: true, submittedByName: true } }),
  ]);
  const c = clients[0];
  return [
    ...(c ? [{ name: "Profile", columns: [{ header: "Field", key: "k" }, { header: "Value", key: "v" }], rows: [["Client ref", c.reference], ["Company", c.companyName], ["Business type", c.businessType], ["Industry", c.industry], ["Description", c.description], ["Website", c.website], ["Email", c.email], ["Phone", c.phone], ["WhatsApp", c.whatsapp], ["Address", [c.addressLine1, c.addressLine2, c.city, c.state, c.postalCode, c.country].filter(Boolean).join(", ")], ["GSTIN", c.gstin], ["Registration number", c.registrationNumber], ["Preferred contact", c.preferredChannel], ["Source", c.source], ["Status", c.status], ["Client since", c.relationshipSince?.toISOString().slice(0, 10)], ["Registered", c.createdAt.toISOString().slice(0, 10)], ["Onboarding completed", c.onboardingCompletedAt?.toISOString().slice(0, 10)]].map(([k, v]) => ({ k, v })) } as Sheet] : []),
    { name: "Contacts", columns: [C.clientRef, { header: "Name", key: "name" }, { header: "Designation", key: "designation" }, { header: "Email", key: "email" }, { header: "Phone", key: "phone" }, { header: "WhatsApp", key: "whatsapp" }, { header: "Primary", key: "primary" }, { header: "Portal access", key: "status" }, { header: "Activated", key: "activated", type: "date" }], rows: clients.flatMap((cl) => cl.contacts.map((x) => ({ clientRef: cl.reference, name: x.name, designation: x.designation, email: x.email, phone: x.phone, whatsapp: x.whatsapp, primary: x.isPrimary, status: x.status, activated: x.activatedAt }))) },
    { name: "Projects", columns: [C.clientRef, { header: "Ref", key: "ref" }, { header: "Name", key: "name" }, { header: "Status", key: "status" }, { header: "Start", key: "start", type: "date" }, { header: "Due", key: "due", type: "date" }, { header: "Budget", key: "budget", type: "money" }, { header: "Completed", key: "done", type: "date" }], rows: projects.map((p) => ({ clientRef: ref.get(p.clientId), ref: p.reference, name: p.name, status: p.status, start: p.startDate, due: p.dueDate, budget: p.budgetMinor, done: p.completedAt })) },
    ...sheets.slice(1),
    { name: "Outstanding", columns: [C.clientRef, { header: "Invoice", key: "number" }, { header: "Title", key: "title" }, { header: "Due", key: "due", type: "date" }, { header: "Days overdue", key: "late", type: "integer" }, { header: "Balance", key: "balance", type: "money" }], rows: invoices.filter((i) => ["ISSUED", "PARTIALLY_PAID"].includes(i.status)).map((i) => ({ clientRef: ref.get(i.clientId), number: i.number, title: i.title, due: i.dueDate, late: Math.max(0, -daysUntil(i.dueDate, t)), balance: i.totalMinor - i.paidMinor - i.creditedMinor })) },
    { name: "Documents", columns: [C.clientRef, { header: "Ref", key: "ref" }, { header: "Type", key: "type" }, { header: "Title", key: "title" }, { header: "Status", key: "status" }, { header: "Shared", key: "shared", type: "date" }], rows: documents.map((d) => ({ clientRef: ref.get(d.clientId), ref: d.reference, type: d.type, title: d.title, status: d.status, shared: d.sharedAt })) },
    { name: "Proposals and Quotes", columns: [C.clientRef, { header: "Ref", key: "ref" }, { header: "Kind", key: "kind" }, { header: "Title", key: "title" }, { header: "Status", key: "status" }, { header: "Valid until", key: "valid", type: "date" }], rows: offers.map((o) => ({ clientRef: ref.get(o.clientId), ref: o.reference, kind: o.kind, title: o.title, status: o.status, valid: o.validUntil })) },
    { name: "Meetings", columns: [C.clientRef, { header: "Ref", key: "ref" }, { header: "Title", key: "title" }, { header: "Type", key: "type" }, { header: "When", key: "at", type: "datetime" }, { header: "Status", key: "status" }], rows: meetings.map((m) => ({ clientRef: ref.get(m.clientId), ref: m.reference, title: m.title, type: m.type, at: m.startsAt, status: m.status })) },
    { name: "Support", columns: [C.clientRef, { header: "Ref", key: "ref" }, { header: "Subject", key: "subject" }, { header: "Category", key: "cat" }, { header: "Status", key: "status" }, { header: "Opened", key: "opened", type: "datetime" }, { header: "Resolved", key: "resolved", type: "datetime" }], rows: support.map((s) => ({ clientRef: ref.get(s.clientId), ref: s.reference, subject: s.subject, cat: s.category, status: s.status, opened: s.createdAt, resolved: s.resolvedAt })) },
    { name: "Onboarding Answers", columns: [C.clientRef, { header: "Form", key: "form" }, { header: "Status", key: "status" }, { header: "Question", key: "q" }, { header: "Answer", key: "a" }, { header: "Sent in", key: "at", type: "datetime" }, { header: "By", key: "by" }], rows: onboarding.flatMap((f) => Object.entries((f.answers ?? {}) as Record<string, unknown>).map(([q, a]) => ({ clientRef: ref.get(f.clientId), form: f.service, status: f.status, q, a: Array.isArray(a) ? a.join(", ") : String(a ?? ""), at: f.submittedAt, by: f.submittedByName }))) },
  ];
}

export async function exportClients(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const { ids, filter } = await clientIds(raw);
  const sheets = await sheetsFor(ids, false);
  const buf = workbook(sheets, { title: "Works Beyond clients" });
  await audit(actor, { action: "care.clients_exported", entityType: "Client", details: { filter: filter.filter, clients: ids.length, from: filter.from ?? null, to: filter.to ?? null } });
  return { buf, count: ids.length, filter: filter.filter };
}

export async function exportOneClient(actor: Actor | null, clientId: string) {
  assertAdmin(actor);
  const c = await db.client.findUnique({ where: { id: clientId }, select: { reference: true } });
  if (!c) throw notFound("Client");
  const buf = workbook(await sheetsFor([clientId], true), { title: `Works Beyond client ${c.reference}` });
  await audit(actor, { action: "client.exported", entityType: "Client", entityId: clientId, clientId, details: { format: "xlsx" } });
  return { buf, reference: c.reference };
}
