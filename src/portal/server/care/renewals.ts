import "server-only";
import { issueEmailLink } from "../links/issue";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { formatMoney, parseMoney } from "../money";
import { optionalText, parse } from "../validation";
import { assertAdmin, type Actor } from "../auth/policy";
import { notifyAdmins } from "../notify";
import { queueEmail } from "../email/send";
import { getBusinessProfile, taxReady } from "../settings/service";
import { limit } from "../rate-limit";
import { careSettings, checkVersion, daysUntil, DAY, fmtDate, lockRow, refuseSecrets, today, ymd } from "./common";
import { prepareNextTerm } from "./amc";
import { fillTemplate, renewalCategoryLabel, serviceKindLabel, templateForCategory, whatsappLink, whatsappNumber, type TemplateKey } from "./types";

const OPEN = ["UPCOMING", "INVOICED", "PAID"] as const;

/* ─── Invoices for renewals ───────────────────────────────────────────────── */

/**
 * One draft invoice for several renewals of one client (and/or a first AMC year). Each charge is its own
 * line; the AMC fee never silently includes domain or hosting costs. A renewal already on a live invoice is
 * refused, so nothing is billed twice.
 */
export async function prepareRenewalInvoice(actor: Actor | null, clientId: string, sel: { renewalIds: string[]; termIds?: string[] }) {
  assertAdmin(actor);
  const renewalIds = [...new Set(sel.renewalIds)].slice(0, 20);
  const termIds = [...new Set(sel.termIds ?? [])].slice(0, 5);
  if (!renewalIds.length && !termIds.length) throw new AppError("INVALID", "Choose at least one renewal to invoice.");
  return db.$transaction(async (tx) => {
    type Line = { name: string; description: string; unitMinor: bigint; termId?: string; renewalId?: string; due: Date };
    const out: Line[] = [];
    const sorted = [...renewalIds].sort();
    for (const id of sorted) {
      await lockRow(tx, "renewals", id);
      const r = await tx.renewal.findUnique({ where: { id }, include: { service: true, invoice: { select: { status: true, number: true } }, agreement: { select: { id: true, reference: true, title: true, status: true } } } });
      if (!r || r.clientId !== clientId) throw notFound("Renewal");
      if (!OPEN.includes(r.status as (typeof OPEN)[number]) || r.status === "PAID") throw new AppError("CONFLICT", "One of these renewals is already paid or closed.");
      if (r.invoiceId && r.invoice && r.invoice.status !== "CANCELLED") throw new AppError("CONFLICT", `A renewal is already on invoice ${r.invoice.number ?? "(draft)"}. Use that invoice, or cancel it first.`);
      if (r.service) {
        if (r.responsibility === "CLIENT") throw new AppError("CONFLICT", `${r.service.name} is renewed by the client directly, so Works Beyond does not invoice it. Change the responsibility first if that changed.`);
        if (!r.amountMinor) throw new AppError("INVALID", `Enter the actual renewal amount for ${r.service.name} first.`);
        out.push({ name: `${serviceKindLabel[r.service.kind] ?? "Service"} renewal: ${r.service.name}`.slice(0, 200), description: `${r.service.provider ? `${r.service.provider}, ` : ""}renews on ${fmtDate(r.dueOn)}${r.service.termMonths ? ` for ${r.service.termMonths} months` : ""}. Third party charge, passed on at cost unless agreed otherwise.`, unitMinor: r.amountMinor, renewalId: r.id, due: r.dueOn });
      } else if (r.agreement) {
        if (r.agreement.status !== "OPEN") throw new AppError("CONFLICT", "This AMC is not open.");
        const termId = await prepareNextTerm(tx, r.agreement.id);
        if (!termId) throw new AppError("CONFLICT", "There is no next AMC year to invoice.");
        termIds.push(termId);
        out.push({ name: "", description: "", unitMinor: 0n, renewalId: r.id, due: r.dueOn });
      }
    }
    for (const termId of [...new Set(termIds)]) {
      await lockRow(tx, "care_terms", termId);
      const t = await tx.careTerm.findUnique({ where: { id: termId }, include: { termVersion: true, invoice: { select: { status: true, number: true } }, agreement: { select: { clientId: true, reference: true, title: true, status: true } } } });
      if (!t || t.agreement.clientId !== clientId) throw notFound("AMC year");
      if (t.status !== "PENDING") throw new AppError("CONFLICT", "This AMC year is already confirmed or closed.");
      if (t.invoiceId && t.invoice && t.invoice.status !== "CANCELLED") throw new AppError("CONFLICT", `This AMC year is already on invoice ${t.invoice.number ?? "(draft)"}.`);
      const fee = t.termVersion.feeMinor - t.termVersion.discountMinor;
      const placeholder = out.find((l) => !l.name && !l.termId);
      const line: Line = { name: `Annual Maintenance Contract (${t.agreement.reference})`, description: `${t.termVersion.planName}, ${fmtDate(t.startsOn)} to ${fmtDate(new Date(t.endsOn.getTime() - DAY))}. Includes ${t.termVersion.allowance} complimentary minor updates.${t.termVersion.discountMinor > 0n ? ` Fee ${formatMoney(t.termVersion.feeMinor)} less approved discount ${formatMoney(t.termVersion.discountMinor)}.` : ""} Domain, hosting and other third party fees are not included.`, unitMinor: fee, termId, renewalId: placeholder?.renewalId, due: t.startsOn };
      if (placeholder) Object.assign(placeholder, line); else out.push(line);
    }
    const lines = out.filter((l) => l.name);
    if (lines.some((l) => l.unitMinor <= 0n)) throw new AppError("INVALID", "A charge is zero. Free renewals need no invoice.");

    const profile = await getBusinessProfile();
    const client = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { state: true, allowManualPayment: true, allowRazorpay: true, companyName: true } });
    const ready = taxReady(profile);
    const same = !!client.state && !!profile.state && client.state.trim().toLowerCase() === profile.state.trim().toLowerCase();
    const taxMode = !ready ? "NONE" : same ? "GST_INTRA" : "GST_INTER";
    const t0 = today();
    const earliest = lines.reduce((m, l) => (l.due < m ? l.due : m), lines[0]!.due);
    const byTerms = new Date(t0.getTime() + profile.invoiceDueDays * DAY);
    const dueDate = earliest > t0 && earliest < byTerms ? earliest : byTerms;
    const inv = await tx.invoice.create({
      data: {
        kind: "RENEWAL", clientId, title: (lines.length === 1 ? lines[0]!.name : `Renewals for ${client.companyName}`).slice(0, 200), taxMode, taxRateBps: taxMode === "NONE" ? 0 : profile.defaultTaxRateBps!, dueDate, paymentTerms: profile.defaultPaymentTerms,
        allowManual: client.allowManualPayment, allowRazorpay: client.allowRazorpay, createdById: actor.userId,
        items: { create: lines.map((l, i) => ({ name: l.name, description: l.description, quantityMilli: 1000, unitMinor: l.unitMinor, discountBps: 0, sortOrder: i })) },
      },
      select: { id: true },
    });
    for (const l of out) {
      if (l.renewalId) await tx.renewal.update({ where: { id: l.renewalId }, data: { invoiceId: inv.id, status: "INVOICED", ...(l.termId ? { amountMinor: l.unitMinor } : {}), version: { increment: 1 } } });
      if (l.termId) await tx.careTerm.update({ where: { id: l.termId }, data: { invoiceId: inv.id } });
    }
    await audit(actor, { action: "care.renewal_invoiced", entityType: "Invoice", entityId: inv.id, clientId, details: { renewals: out.flatMap((l) => (l.renewalId ? [l.renewalId] : [])), terms: lines.flatMap((l) => (l.termId ? [l.termId] : [])), lines: lines.length } }, tx);
    return { invoiceId: inv.id };
  });
}

/** Sets the actual amount of a renewal not yet invoiced (for example the registrar's price this year). */
export async function setRenewalAmount(actor: Actor | null, id: string, raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ amount: z.string().trim().min(1, "Enter the amount.").max(20), note: optionalText(300), version: z.coerce.number().int().optional() }), raw);
  let m: bigint | null; try { m = parseMoney(v.amount); } catch { m = null; }
  if (m === null || m < 0n) throw new AppError("INVALID", "Enter an amount like 950.", { amount: "Like 950" });
  await db.$transaction(async (tx) => {
    await lockRow(tx, "renewals", id);
    const r = await tx.renewal.findUniqueOrThrow({ where: { id } });
    checkVersion(r.version, v.version);
    if (r.status !== "UPCOMING") throw new AppError("CONFLICT", "The amount is fixed once the renewal is invoiced.");
    if (r.category === "AMC") throw new AppError("CONFLICT", "The AMC amount comes from its agreement. Offer new terms to change it.");
    await tx.renewal.update({ where: { id }, data: { amountMinor: m, note: v.note ?? r.note, version: { increment: 1 } } });
    await audit(actor, { action: "care.renewal_amount", entityType: "Renewal", entityId: id, clientId: r.clientId, details: { amountMinor: m.toString() } }, tx);
  });
}

/** The owner closes a renewal that will not happen, or records that a service lapsed. Never "renewed". */
export async function closeRenewal(actor: Actor | null, id: string, op: "cancel" | "lapse", raw: unknown) {
  assertAdmin(actor);
  const v = parse(z.object({ reason: z.string().trim().min(5, "Say why, for the record.").max(300) }), raw);
  await db.$transaction(async (tx) => {
    await lockRow(tx, "renewals", id);
    const r = await tx.renewal.findUniqueOrThrow({ where: { id }, include: { invoice: { select: { status: true } } } });
    if (!OPEN.includes(r.status as (typeof OPEN)[number])) throw new AppError("CONFLICT", "This renewal is already closed.");
    if (r.invoice && ["ISSUED", "PARTIALLY_PAID", "PAID"].includes(r.invoice.status)) throw new AppError("CONFLICT", "This renewal's invoice is issued or paid. Cancel, credit or refund it first.");
    await tx.renewal.update({ where: { id }, data: { status: op === "cancel" ? "CANCELLED" : "LAPSED", note: v.reason, version: { increment: 1 } } });
    if (op === "lapse" && r.serviceId) await tx.careService.update({ where: { id: r.serviceId }, data: { status: "EXPIRED", version: { increment: 1 } } });
    await tx.notification.updateMany({ where: { href: `/admin/renewals/${id}`, resolvedAt: null }, data: { resolvedAt: new Date() } });
    await audit(actor, { action: op === "cancel" ? "care.renewal_cancelled" : "care.renewal_lapsed", entityType: "Renewal", entityId: id, clientId: r.clientId, details: { reason: v.reason } }, tx);
  });
}

/* ─── Reminder engine ────────────────────────────────────────────────────── */

/** Brings AMC renewals forward: a year about to end gets its next pending year, ready to invoice. */
async function prepareAmcRenewals(window: number) {
  const soon = new Date(today().getTime() + window * DAY);
  const due = await db.renewal.findMany({ where: { category: "AMC", status: "UPCOMING", dueOn: { lte: soon } }, select: { id: true, agreementId: true } });
  for (const r of due) await db.$transaction(async (tx) => { if (r.agreementId) await prepareNextTerm(tx, r.agreementId); });
}

/**
 * Daily: for every open renewal, records each reminder day it has reached (one row per renewal and day,
 * so retries and refreshes never alert twice) and alerts once for the latest. Overdue renewals alert once.
 */
export async function evaluateRenewals() {
  const s = await careSettings();
  const t = today();
  const window = Math.max(...s.reminderOffsets, ...s.clientReminderOffsets, 0);
  await prepareAmcRenewals(window);
  const open = await db.renewal.findMany({
    where: { status: { in: [...OPEN] }, dueOn: { lte: new Date(t.getTime() + window * DAY) } },
    include: { client: { select: { companyName: true } }, service: { select: { name: true, kind: true } }, agreement: { select: { reference: true, title: true } } },
    take: 500,
  });
  let alerts = 0, emails = 0;
  for (const r of open) {
    const days = daysUntil(r.dueOn, t);
    const reached = days < 0 ? [-1] : s.reminderOffsets.filter((o) => days <= o);
    const what = r.service?.name ?? r.agreement?.title ?? "Renewal";
    await db.$transaction(async (tx) => {
      const have = new Set((await tx.renewalReminder.findMany({ where: { renewalId: r.id, audience: "admin" }, select: { offsetDays: true } })).map((x) => x.offsetDays));
      const fresh = reached.filter((o) => !have.has(o));
      if (!fresh.length) return;
      await tx.renewalReminder.createMany({ data: fresh.map((o) => ({ renewalId: r.id, audience: "admin", offsetDays: o })), skipDuplicates: true });
      const o = Math.min(...fresh);
      const when = days < 0 ? `overdue since ${fmtDate(r.dueOn)}` : days === 0 ? "today" : `in ${days} day${days === 1 ? "" : "s"}, on ${fmtDate(r.dueOn)}`;
      const next = r.status === "PAID" ? "Paid: renew it with the provider and confirm the new expiry date." : r.responsibility === "CLIENT" ? "The client renews this directly: remind them." : r.status === "INVOICED" ? "Invoiced: follow up the payment." : "Prepare the invoice or remind the client.";
      await notifyAdmins(tx, {
        kind: "care.renewal", title: `${renewalCategoryLabel[r.category]} ${days < 0 ? "overdue" : "due"}: ${what}`, body: `${r.client.companyName} · ${when}`, href: `/admin/renewals/${r.id}`, key: `renewal:${r.id}:${o}`, clientId: r.clientId,
        email: { subject: `${renewalCategoryLabel[r.category]} ${days < 0 ? "overdue" : `due ${when}`}: ${r.client.companyName}`, heading: days < 0 ? "A renewal is overdue" : "A renewal is coming up", intro: `${what} for ${r.client.companyName} renews ${when}. ${next}`, rows: [["Client", r.client.companyName], ["Renewal", renewalCategoryLabel[r.category]!], ["Date", fmtDate(r.dueOn)], ...(r.amountMinor ? [["Amount", formatMoney(r.amountMinor, r.currency)!] as [string, string]] : [])] },
      });
      await tx.renewal.update({ where: { id: r.id }, data: { lastRemindedAt: new Date() } });
      alerts++;
    });
    // Automatic client emails only when the owner turned them on, only for renewals Works Beyond handles.
    if (days >= 0 && s.clientReminderOffsets.length && r.responsibility === "WORKS_BEYOND" && r.status !== "PAID") {
      const crossed = s.clientReminderOffsets.filter((o) => days <= o);
      if (!crossed.length) continue;
      const o = Math.min(...crossed);
      const sent = await db.$transaction(async (tx) => {
        const made = await tx.renewalReminder.createMany({ data: crossed.map((x) => ({ renewalId: r.id, audience: "client", offsetDays: x })), skipDuplicates: true });
        if (!made.count) return false;
        const draft = await composeMessage(tx, { renewalId: r.id });
        for (const c of draft.recipients.filter((x) => x.email).slice(0, 3)) {
          await sendCareEmailTx(tx, null, { clientId: r.clientId, purpose: `renewal.auto.${o}`, renewalId: r.id, to: c.email!, name: c.name, subject: draft.subject, body: draft.body, automatic: true, dedupe: `care.auto:${r.id}:${o}:${c.key}`, cta: draft.cta, link: draft.link, contactId: c.contactId });
        }
        return true;
      });
      if (sent) emails++;
    }
  }
  return { alerts, emails };
}

/* ─── Messages: email and WhatsApp ───────────────────────────────────────── */

type Recipient = { key: string; contactId: string | null; name: string; email: string | null; whatsapp: string | null; preferred: boolean };

/** Where a secure link goes in a care message. Replaced per person when the message is sent; removed when there is no link. */
export const LINK_PLACEHOLDER = "[secure link]";
const withLink = (text: string, url: string | null) => (url ? text.split(LINK_PLACEHOLDER).join(url) : text.split(LINK_PLACEHOLDER).join("").replace(/[ \t]*:[ \t]*$/gm, ".").replace(/\.\.$/gm, "."));

async function recipientsOf(tx: Tx | typeof db, clientId: string): Promise<{ list: Recipient[]; preferredChannel: string; companyName: string }> {
  const c = await tx.client.findUniqueOrThrow({ where: { id: clientId }, select: { companyName: true, email: true, phone: true, whatsapp: true, country: true, preferredChannel: true, contacts: { where: { status: { not: "DISABLED" } }, select: { id: true, name: true, email: true, phone: true, whatsapp: true, isPrimary: true }, orderBy: { isPrimary: "desc" } } } });
  const list: Recipient[] = c.contacts.map((x) => ({ key: x.id, contactId: x.id, name: x.name, email: x.email, whatsapp: whatsappNumber(x.whatsapp ?? x.phone, c.country), preferred: x.isPrimary }));
  list.push({ key: "company", contactId: null, name: c.companyName, email: c.email, whatsapp: whatsappNumber(c.whatsapp ?? c.phone, c.country), preferred: !list.length });
  return { list, preferredChannel: c.preferredChannel, companyName: c.companyName };
}

/** Builds the message for a renewal, an invoice or a request from the owner's templates. Nothing is sent. */
export async function composeMessage(tx: Tx | typeof db, target: { renewalId?: string; invoiceId?: string; requestId?: string; clientId?: string; template?: TemplateKey }) {
  const s = await careSettings(tx);
  let clientId = target.clientId ?? "";
  let key: TemplateKey = target.template ?? "software";
  // {portal_link} is a placeholder: the secure link is made for the one person a message goes to, when it goes.
  const vars: Record<string, string> = { portal_link: "" };
  let cta = "Message us on WhatsApp";
  let link: { purpose: "INVOICE"; targetId: string } | null = null;
  if (target.renewalId) {
    const r = await tx.renewal.findUniqueOrThrow({ where: { id: target.renewalId }, include: { service: { include: { asset: { select: { url: true } } } }, agreement: { include: { terms: { where: { status: "PENDING" }, include: { termVersion: true }, take: 1 } } }, invoice: { select: { id: true, status: true, dueDate: true, totalMinor: true } } } });
    clientId = r.clientId;
    key = target.template ?? templateForCategory(r.category);
    const pending = r.agreement?.terms[0];
    const amount = r.invoice && r.invoice.status !== "CANCELLED" && r.invoice.status !== "DRAFT" ? r.invoice.totalMinor : pending ? pending.termVersion.feeMinor - pending.termVersion.discountMinor : r.amountMinor;
    Object.assign(vars, { asset: r.service?.name ?? r.agreement?.title ?? "", renewal_date: fmtDate(r.dueOn), due_date: fmtDate(r.invoice && r.invoice.status !== "DRAFT" ? r.invoice.dueDate : new Date(r.dueOn.getTime() - 7 * DAY < today().getTime() ? r.dueOn.getTime() : r.dueOn.getTime() - 7 * DAY)), amount: amount ? formatMoney(amount, r.currency)! : "to be confirmed" });
    if (r.invoice && ["ISSUED", "PARTIALLY_PAID"].includes(r.invoice.status)) { link = { purpose: "INVOICE", targetId: r.invoice.id }; cta = "View and pay the invoice"; vars.portal_link = LINK_PLACEHOLDER; }
  } else if (target.invoiceId) {
    const i = await tx.invoice.findUniqueOrThrow({ where: { id: target.invoiceId }, select: { id: true, clientId: true, number: true, title: true, totalMinor: true, paidMinor: true, creditedMinor: true, dueDate: true, currency: true, status: true } });
    if (!["ISSUED", "PARTIALLY_PAID"].includes(i.status)) throw new AppError("CONFLICT", "Only an issued, unpaid invoice can be followed up.");
    clientId = i.clientId; key = "invoice";
    link = { purpose: "INVOICE", targetId: i.id }; cta = "View and pay the invoice";
    Object.assign(vars, { asset: i.number ?? i.title, amount: formatMoney(i.totalMinor - i.paidMinor - i.creditedMinor, i.currency)!, due_date: fmtDate(i.dueDate), renewal_date: fmtDate(i.dueDate), portal_link: LINK_PLACEHOLDER });
  } else if (target.requestId) {
    const q = await tx.updateRequest.findUniqueOrThrow({ where: { id: target.requestId }, select: { id: true, clientId: true, reference: true, title: true } });
    clientId = q.clientId; key = "request";
    Object.assign(vars, { asset: `${q.reference}, ${q.title}` });
  }
  if (!clientId) throw new AppError("INVALID", "Choose what the message is about.");
  const { list, preferredChannel, companyName } = await recipientsOf(tx, clientId);
  const lead = list[0]!;
  Object.assign(vars, { client_name: lead.name.split(/\s+/)[0] ?? lead.name, company_name: companyName });
  const tpl = s.templates[key];
  return { clientId, template: key, subject: fillTemplate(tpl.subject, vars).slice(0, 200), body: fillTemplate(tpl.body, vars), whatsapp: fillTemplate(tpl.whatsapp, vars), recipients: list, preferredChannel, cta, link };
}

async function sendCareEmailTx(tx: Tx, actorId: string | null, m: { clientId: string; purpose: string; renewalId?: string; invoiceId?: string; requestId?: string; to: string; name: string; subject: string; body: string; automatic?: boolean; dedupe: string; cta?: string; link?: { purpose: "INVOICE"; targetId: string } | null; contactId?: string | null; url?: string }) {
  // The link is made for this one person; the stored message keeps the placeholder, never the link.
  const url = m.link && m.contactId ? await issueEmailLink(tx, { clientId: m.clientId, contactId: m.contactId, purpose: m.link.purpose, targetId: m.link.targetId }) : null;
  const sentBody = withLink(m.body, url);
  const emailId = await queueEmail(tx, { template: "care.message", to: m.to, clientId: m.clientId, dedupeKey: m.dedupe, data: { name: m.name, subject: m.subject, body: sentBody, cta: url ? m.cta ?? "Open it" : "Message us on WhatsApp", url } });
  const exists = await tx.communication.findUnique({ where: { emailId }, select: { id: true } });
  if (exists) return exists.id;
  return (await tx.communication.create({ data: { clientId: m.clientId, channel: "EMAIL", purpose: m.purpose, renewalId: m.renewalId ?? null, invoiceId: m.invoiceId ?? null, requestId: m.requestId ?? null, toAddress: m.to, subject: m.subject, body: m.body, status: "QUEUED", emailId, automatic: !!m.automatic, createdById: actorId }, select: { id: true } })).id;
}

const sendSchema = z.object({
  renewalId: optionalText(40), invoiceId: optionalText(40), requestId: optionalText(40),
  recipient: z.string().trim().min(1, "Choose who to send it to.").max(40),
  subject: z.string().trim().min(3, "Write a subject.").max(200),
  body: z.string().trim().min(10, "Write the message.").max(4000),
  nonce: z.string().trim().min(8).max(64),
});
/** Sends the owner's (possibly edited) message by email and records it with its delivery status. */
export async function sendCareEmail(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(sendSchema, raw);
  refuseSecrets({ body: v.body, subject: v.subject });
  if (!(await limit(`care-email:${actor.userId}`, 40, 3600))) throw new AppError("RATE_LIMITED", "That is a lot of emails in an hour. Wait a little and try again.");
  return db.$transaction(async (tx) => {
    const draft = await composeMessage(tx, { renewalId: v.renewalId, invoiceId: v.invoiceId, requestId: v.requestId });
    const to = draft.recipients.find((r) => r.key === v.recipient);
    if (!to?.email) throw new AppError("INVALID", "Choose one of the client's contacts with an email address.", { recipient: "Choose a contact." });
    const id = await sendCareEmailTx(tx, actor.userId, { clientId: draft.clientId, purpose: v.renewalId ? "renewal" : v.invoiceId ? "invoice" : "request", renewalId: v.renewalId, invoiceId: v.invoiceId, requestId: v.requestId, to: to.email, name: to.name, subject: v.subject, body: v.body, dedupe: `care.email:${v.nonce}`, cta: draft.cta, link: draft.link, contactId: to.contactId });
    if (v.renewalId) await tx.renewal.update({ where: { id: v.renewalId }, data: { lastRemindedAt: new Date() } });
    await audit(actor, { action: "care.email_sent", entityType: "Communication", entityId: id, clientId: draft.clientId, details: { renewalId: v.renewalId ?? null, invoiceId: v.invoiceId ?? null, requestId: v.requestId ?? null } }, tx);
    return { id };
  });
}

const waSchema = z.object({
  renewalId: optionalText(40), invoiceId: optionalText(40), requestId: optionalText(40), clientId: optionalText(40),
  recipient: z.string().trim().min(1).max(40),
  text: z.string().trim().min(5, "Write the message.").max(1500),
});
/**
 * Records that the owner opened a WhatsApp chat with this text and returns the chat link. Status is
 * "opened": whether it was sent is only known when the owner confirms it.
 */
export async function openWhatsapp(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const v = parse(waSchema, raw);
  refuseSecrets({ text: v.text });
  return db.$transaction(async (tx) => {
    const draft = await composeMessage(tx, { renewalId: v.renewalId, invoiceId: v.invoiceId, requestId: v.requestId, clientId: v.clientId, template: !v.renewalId && !v.invoiceId && !v.requestId ? "software" : undefined });
    const to = draft.recipients.find((r) => r.key === v.recipient);
    if (!to?.whatsapp) throw new AppError("INVALID", "That contact has no valid WhatsApp number. Add one with the country code, like +91 90000 00000.");
    const c = await tx.communication.create({ data: { clientId: draft.clientId, channel: "WHATSAPP", purpose: v.renewalId ? "renewal" : v.invoiceId ? "invoice" : v.requestId ? "request" : "general", renewalId: v.renewalId ?? null, invoiceId: v.invoiceId ?? null, requestId: v.requestId ?? null, toAddress: `+${to.whatsapp}`, body: v.text, status: "OPENED", createdById: actor.userId }, select: { id: true } });
    // The WhatsApp text gets this person's own secure link; the record keeps the placeholder.
    const url = draft.link && to.contactId && v.text.includes(LINK_PLACEHOLDER) ? await issueEmailLink(tx, { clientId: draft.clientId, contactId: to.contactId, purpose: draft.link.purpose, targetId: draft.link.targetId }) : null;
    if (v.renewalId) await tx.renewal.update({ where: { id: v.renewalId }, data: { lastRemindedAt: new Date() } });
    await audit(actor, { action: "care.whatsapp_opened", entityType: "Communication", entityId: c.id, clientId: draft.clientId }, tx);
    return { id: c.id, href: whatsappLink(to.whatsapp, withLink(v.text, url)) };
  });
}

export async function confirmWhatsapp(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const c = await db.communication.findUnique({ where: { id } });
  if (!c || c.channel !== "WHATSAPP") throw notFound("Message");
  if (c.status === "CONFIRMED") return;
  await db.communication.update({ where: { id }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
  await audit(actor, { action: "care.whatsapp_confirmed", entityType: "Communication", entityId: id, clientId: c.clientId });
}

/* ─── Reads ──────────────────────────────────────────────────────────────── */

export const RENEWAL_VIEWS = [["upcoming", "Upcoming"], ["open", "All open"], ["overdue", "Overdue"], ["verify", "Needs verification"], ["completed", "Completed"], ["closed", "Lapsed or not renewing"], ["all", "All"]] as const;

const listSchema = z.object({
  view: z.enum(["upcoming", "open", "overdue", "verify", "completed", "closed", "all"]).catch("upcoming"),
  category: z.enum(["DOMAIN", "HOSTING", "SSL", "BUSINESS_EMAIL", "SOFTWARE", "OTHER", "AMC"]).optional().catch(undefined),
  clientId: z.string().max(40).optional().catch(undefined),
  within: z.coerce.number().int().min(0).max(730).optional().catch(undefined),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().catch(undefined),
  payment: z.enum(["unpaid", "invoiced", "paid"]).optional().catch(undefined),
  reminded: z.enum(["yes", "no"]).optional().catch(undefined),
  sort: z.enum(["due", "-due", "client"]).catch("due"),
  page: z.coerce.number().int().min(1).max(500).catch(1),
});
export type RenewalFilters = z.input<typeof listSchema>;

export async function listRenewals(actor: Actor | null, raw: unknown) {
  assertAdmin(actor);
  const f = listSchema.parse(raw ?? {});
  const t = today();
  const and: Prisma.RenewalWhereInput[] = [];
  if (f.view === "upcoming") and.push({ status: { in: ["UPCOMING", "INVOICED"] }, dueOn: { gte: t } });
  if (f.view === "open") and.push({ status: { in: [...OPEN] } });
  if (f.view === "overdue") and.push({ status: { in: [...OPEN] }, dueOn: { lt: t } });
  if (f.view === "verify") and.push({ status: "PAID" });
  if (f.view === "completed") and.push({ status: "COMPLETED" });
  if (f.view === "closed") and.push({ status: { in: ["LAPSED", "CANCELLED"] } });
  if (f.category) and.push({ category: f.category });
  if (f.clientId) and.push({ clientId: f.clientId });
  if (f.within !== undefined) and.push({ dueOn: { lte: new Date(t.getTime() + f.within * DAY) } });
  if (f.from) and.push({ dueOn: { gte: new Date(`${f.from}T00:00:00Z`) } });
  if (f.to) and.push({ dueOn: { lte: new Date(`${f.to}T00:00:00Z`) } });
  if (f.payment === "unpaid") and.push({ status: "UPCOMING" });
  if (f.payment === "invoiced") and.push({ status: "INVOICED" });
  if (f.payment === "paid") and.push({ status: { in: ["PAID", "COMPLETED"] } });
  if (f.reminded === "yes") and.push({ lastRemindedAt: { not: null } });
  if (f.reminded === "no") and.push({ lastRemindedAt: null });
  const where = { AND: and };
  const orderBy: Prisma.RenewalOrderByWithRelationInput[] = f.sort === "client" ? [{ client: { companyName: "asc" } }, { dueOn: "asc" }] : [{ dueOn: f.sort === "-due" ? "desc" : "asc" }];
  const [rows, total, datesNeeded] = await Promise.all([
    db.renewal.findMany({ where, orderBy, skip: (f.page - 1) * 50, take: 50, include: { client: { select: { id: true, companyName: true, reference: true } }, service: { select: { id: true, name: true, kind: true, asset: { select: { name: true } } } }, agreement: { select: { id: true, reference: true, title: true } }, invoice: { select: { id: true, number: true, status: true, dueDate: true } }, communications: { orderBy: { createdAt: "desc" }, take: 1, select: { channel: true, status: true, createdAt: true } } } }),
    db.renewal.count({ where }),
    f.view === "verify" ? db.careService.findMany({ where: { status: "ACTIVE", expiresOn: null, ...(f.clientId ? { clientId: f.clientId } : {}) }, include: { client: { select: { id: true, companyName: true } } }, take: 100 }) : Promise.resolve([]),
  ]);
  return { rows: rows.map((r) => ({ ...r, days: daysUntil(r.dueOn, t), next: nextAction(r, daysUntil(r.dueOn, t)) })), total, page: f.page, pages: Math.max(1, Math.ceil(total / 50)), filters: f, datesNeeded };
}

function nextAction(r: { status: string; responsibility: string; category: string; amountMinor: bigint | null; invoice: { status: string } | null }, days: number) {
  if (r.status === "COMPLETED") return "Done";
  if (r.status === "LAPSED" || r.status === "CANCELLED") return "Closed";
  if (r.status === "PAID") return r.category === "AMC" ? "Waiting for terms acceptance" : "Renew with the provider, then confirm the new date";
  if (r.responsibility === "CLIENT") return days < 0 ? "Check the client renewed, then confirm the date" : "Remind the client (they renew it)";
  if (r.invoice?.status === "DRAFT") return "Issue the drafted invoice";
  if (r.status === "INVOICED") return days < 0 ? "Payment overdue: follow up" : "Follow up the payment";
  if (r.category !== "AMC" && !r.amountMinor) return "Enter the renewal amount";
  return "Prepare the invoice";
}

export async function getRenewal(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const r = await db.renewal.findUnique({
    where: { id },
    include: {
      client: { select: { id: true, companyName: true, reference: true, preferredChannel: true } },
      service: { include: { asset: { select: { id: true, name: true, url: true } } } },
      agreement: { select: { id: true, reference: true, title: true, status: true } },
      invoice: { select: { id: true, number: true, status: true, dueDate: true, totalMinor: true, paidMinor: true } },
      reminders: { orderBy: { createdAt: "asc" } },
      communications: { orderBy: { createdAt: "desc" }, include: { email: { select: { status: true, sentAt: true, lastError: true } } } },
    },
  });
  if (!r) throw notFound("Renewal");
  const others = await db.renewal.findMany({ where: { clientId: r.clientId, id: { not: id }, status: { in: ["UPCOMING"] }, responsibility: "WORKS_BEYOND", invoiceId: null }, include: { service: { select: { name: true } }, agreement: { select: { title: true } } }, orderBy: { dueOn: "asc" }, take: 10 });
  const draft = await composeMessage(db, { renewalId: id });
  return { ...r, days: daysUntil(r.dueOn), next: nextAction(r, daysUntil(r.dueOn)), others, draft };
}

export async function communicationsFor(actor: Actor | null, where: { invoiceId?: string; requestId?: string; clientId?: string }) {
  assertAdmin(actor);
  return db.communication.findMany({ where, orderBy: { createdAt: "desc" }, take: 30, include: { email: { select: { status: true, sentAt: true, lastError: true } } } });
}

export { ymd };
