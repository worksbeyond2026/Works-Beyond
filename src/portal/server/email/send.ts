import "server-only";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { deliver, type OutgoingMail } from "./transport";
import { isTemplate, renderTemplate, type TemplateName, type TemplateData } from "./templates";
import { PermanentJobError } from "../jobs/errors";
import { enqueueJob } from "../jobs/queue";
import { readFile } from "../storage";

/**
 * Sends immediately, without storing the content. Used only for one-time codes and reset links,
 * which must never be written to the database or logs.
 */
export async function sendDirect(mail: OutgoingMail) {
  await deliver(mail);
}

/**
 * Queues a templated email durably. Call with the business transaction so the email is sent
 * if and only if the change commits. `dedupeKey` makes repeated calls send once.
 */
export async function queueEmail<T extends TemplateName>(
  tx: Tx,
  input: { template: T; to: string; data: TemplateData<T>; clientId?: string | null; dedupeKey?: string; attach?: Attach[] },
) {
  const { subject } = renderTemplate(input.template, input.data);
  if (input.dedupeKey) {
    const existing = await tx.emailMessage.findUnique({ where: { dedupeKey: input.dedupeKey }, select: { id: true } });
    if (existing) return existing.id;
  }
  const msg = await tx.emailMessage.create({
    data: {
      template: input.template,
      toEmail: input.to,
      subject,
      payload: (input.attach?.length ? { ...input.data, [ATTACH]: input.attach } : input.data) as unknown as Prisma.InputJsonValue,
      clientId: input.clientId ?? null,
      dedupeKey: input.dedupeKey,
    },
    select: { id: true },
  });
  await enqueueJob(tx, { type: "email.send", payload: { emailId: msg.id }, dedupeKey: `email.send:${msg.id}` });
  return msg.id;
}

/** A stored file sent with an email. Read when the email goes out, and checked against its fingerprint. */
type Attach = { fileId: string; name: string };
const ATTACH = "$attach";
async function attachmentsOf(payload: unknown) {
  const list = payload && typeof payload === "object" ? (payload as Record<string, unknown>)[ATTACH] : undefined;
  if (!Array.isArray(list) || !list.length) return undefined;
  const out = [];
  for (const a of list as Attach[]) {
    const f = await readFile(a.fileId);
    if (!f) throw new Error(`attachment ${a.fileId} is missing`); // retried; never sent without the promised file
    out.push({ name: a.name, content: f.bytes, contentType: f.contentType });
  }
  return out;
}

/** Job handler: sends one queued email. Idempotent: an email already sent is not sent again. */
export async function processQueuedEmail(emailId: string) {
  // Claim it: only a QUEUED or FAILED message moves to SENDING, so two workers cannot both send it.
  const claimed = await db.emailMessage.updateMany({
    where: { id: emailId, status: { in: ["QUEUED", "FAILED"] } },
    data: { status: "SENDING", attempts: { increment: 1 } },
  });
  if (claimed.count === 0) return; // already sent or being sent
  const msg = await db.emailMessage.findUniqueOrThrow({ where: { id: emailId } });
  if (!isTemplate(msg.template)) {
    // A message queued for a feature that was removed: record it and stop, retrying cannot help.
    await db.emailMessage.update({ where: { id: emailId }, data: { status: "FAILED", lastError: `template ${msg.template} no longer exists` } });
    throw new PermanentJobError(`unknown email template ${msg.template}`);
  }
  try {
    const { subject, html, text, calendar } = renderTemplate(msg.template as TemplateName, msg.payload as never);
    const r = await deliver({ to: msg.toEmail, subject, html, text, calendar, attachments: await attachmentsOf(msg.payload) });
    // SENT means the provider accepted it. DELIVERED / BOUNCED come later from provider webhooks.
    // A client link is a key: once it has gone out, keep no working copy of it in the outbox.
    const scrubbed = scrubLinks(msg.payload);
    const scrub = scrubbed.changed ? { payload: scrubbed.value as never } : {};
    await db.emailMessage.update({ where: { id: emailId }, data: { status: "SENT", sentAt: new Date(), providerMessageId: r.providerMessageId, lastError: null, ...scrub } });
  } catch (err) {
    await db.emailMessage.update({ where: { id: emailId }, data: { status: "FAILED", lastError: err instanceof Error ? err.message.slice(0, 300) : "unknown" } });
    throw err; // let the job retry with backoff
  }
}

/** Any secure client link (/l/<token>) anywhere in a payload, replaced once the email has gone out. */
const LINK_IN_TEXT = /https?:\/\/[^\s"'<>]*\/l\/[A-Za-z0-9_-]{20,}/g;
export function scrubLinks(value: unknown): { value: unknown; changed: boolean } {
  let changed = false;
  const walk = (v: unknown): unknown => {
    if (typeof v === "string") {
      const out = v.replace(LINK_IN_TEXT, () => { changed = true; return "(link removed after sending)"; });
      return out;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  const out = walk(value);
  return { value: out, changed };
}
