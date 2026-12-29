import "server-only";
import { z } from "zod";
import type { Prisma } from "@/portal/generated/prisma/client";
import { db, type Tx } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { parse } from "../validation";
import { assertAdmin, type Actor, type ClientActor } from "../auth/policy";
import { notifyAdmins, notifyClient } from "../notify";
import { deleteObject, r2Target } from "../storage/r2";
import { enqueueJob } from "../jobs/queue";
import { CHANNEL_CHOICE, FORMS, formFor, formTitle, type FormDef, type ProfileField } from "./forms";

/**
 * Onboarding: one requirement form per requested service plus "general". The client fills them in the
 * portal (saving as they go), sends each in, and the owner reviews or asks for more. Answers are checked
 * against the question set: unknown keys are dropped, choices must be real options, lengths are capped.
 */

export type Answers = Record<string, string | string[]>;

/** Creates any missing forms. Never removes one: answers are business records. */
export async function ensureForms(tx: Tx, clientId: string, services: string[]) {
  const wanted = ["general", ...services].filter((s, i, a) => a.indexOf(s) === i && formFor(s));
  await tx.onboardingForm.createMany({ data: wanted.map((service) => ({ clientId, service, formVersion: formFor(service)!.version })), skipDuplicates: true });
  // A new form means onboarding is not complete any more.
  const open = await tx.onboardingForm.count({ where: { clientId, status: "PENDING" } });
  if (open) await tx.client.updateMany({ where: { id: clientId, onboardingCompletedAt: { not: null } }, data: { onboardingCompletedAt: null } });
}

// Passwords and keys do not belong in a form; the client is pointed to a safer way.
const SECRET = /(pass(word|wd)?|pwd|otp|pin|api[ _-]?key|secret)\s*[:=]\s*\S+/i;

function readAnswers(def: FormDef, raw: Record<string, unknown>, submit: boolean) {
  const out: Answers = {};
  const fields: Record<string, string> = {};
  for (const q of def.questions) {
    if (q.type === "files") continue;
    const v = raw[q.key];
    if (q.type === "multi") {
      const list = (Array.isArray(v) ? v : typeof v === "string" && v ? [v] : []).filter((x): x is string => typeof x === "string");
      const ok = list.filter((x) => q.options?.includes(x));
      if (ok.length !== list.length) fields[q.key] = "Choose from the options shown.";
      if (ok.length) out[q.key] = [...new Set(ok)];
    } else {
      const text = typeof v === "string" ? v.trim() : "";
      if (!text) continue;
      if (text.length > (q.max ?? (q.type === "textarea" ? 3000 : 300))) fields[q.key] = "That is too long.";
      else if (q.type === "select" && !q.options?.includes(text)) fields[q.key] = "Choose one of the options.";
      else if (q.type === "url" && !/^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(text)) fields[q.key] = "Enter a full link starting with https://";
      else if (q.type === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(text)) fields[q.key] = "Choose a date.";
      else if (q.format === "phone" && !/^\+?[\d\s()-]{7,20}$/.test(text)) fields[q.key] = "Enter a phone number, for example +91 98765 43210.";
      else if (q.format === "postal" && !/^[A-Za-z0-9 -]{4,10}$/.test(text)) fields[q.key] = "Enter a valid PIN code.";
      else if (q.format === "gstin" && !/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(text.toUpperCase())) fields[q.key] = "A GSTIN has 15 characters, for example 36ABCDE1234F1Z5.";
      else if (SECRET.test(text)) fields[q.key] = "Please remove passwords or keys. Invite hello@worksbeyond.com to the service instead.";
      else out[q.key] = q.format === "gstin" ? text.toUpperCase() : text;
    }
  }
  if (submit) for (const q of def.questions) if (q.required && q.type !== "files" && !out[q.key] && !fields[q.key]) fields[q.key] = "Please answer this one.";
  if (Object.keys(fields).length) throw new AppError("INVALID", submit ? "A few answers need attention before you send this in." : "A few answers need attention.", fields);
  return out;
}

async function lockForm(tx: Tx, id: string, clientId?: string) {
  const rows = clientId
    ? await tx.$queryRaw<{ id: string }[]>`SELECT id FROM onboarding_forms WHERE id = ${id} AND client_id = ${clientId} FOR UPDATE`
    : await tx.$queryRaw<{ id: string }[]>`SELECT id FROM onboarding_forms WHERE id = ${id} FOR UPDATE`;
  if (!rows[0]) throw notFound("Onboarding form");
  return tx.onboardingForm.findUniqueOrThrow({ where: { id }, include: { client: { select: { companyName: true } }, files: { select: { id: true } } } });
}

export async function saveForm(actor: ClientActor, id: string, raw: Record<string, unknown>, submit: boolean) {
  const version = Number(raw.version);
  return db.$transaction(async (tx) => {
    const f = await lockForm(tx, id, actor.clientId);
    const def = formFor(f.service);
    if (!def) throw notFound("Onboarding form");
    if (f.status !== "PENDING") throw new AppError("CONFLICT", "This form was already sent in. We will tell you if we need anything else.");
    if (f.version !== version) throw new AppError("STALE", "Someone on your team saved this form meanwhile. Reload to see their answers.");
    // Sending in is signed: the person types their full name and confirms the answers are correct.
    let answers: Answers = {};
    const problems: Record<string, string> = {};
    try { answers = readAnswers(def, raw, submit); } catch (e) {
      if (!(e instanceof AppError) || e.code !== "INVALID") throw e;
      Object.assign(problems, e.fields ?? {});
    }
    let signedName: string | null = null;
    if (submit) {
      const n = typeof raw.confirmName === "string" ? raw.confirmName.trim().replace(/\s+/g, " ") : "";
      if (n.length < 2) problems.confirmName = "Type your full name to sign.";
      else if (n.length > 120) problems.confirmName = "That is too long.";
      else signedName = n;
      if (raw.confirm !== "on") problems.confirm = "Please confirm that these details are correct.";
    }
    if (Object.keys(problems).length) throw new AppError("INVALID", submit ? "A few answers need attention before you send this in." : "A few answers need attention.", problems);
    const now = new Date();
    await tx.onboardingForm.update({
      where: { id },
      data: { answers: answers as Prisma.InputJsonValue, formVersion: def.version, version: { increment: 1 }, ...(submit ? { status: "SUBMITTED", submittedAt: now, submittedById: actor.userId ?? `contact:${actor.contactId}`, submittedByName: signedName, requestNote: null } : {}) },
    });
    if (!submit) return { submitted: false, complete: false, version: f.version + 1 };
    await audit(actor, { action: "onboarding.submitted", entityType: "OnboardingForm", entityId: id, clientId: f.clientId, details: { service: f.service, signedName, contactId: actor.contactId } }, tx);
    const open = await tx.onboardingForm.count({ where: { clientId: f.clientId, status: "PENDING" } });
    const complete = open === 0;
    if (complete) {
      await tx.client.update({ where: { id: f.clientId }, data: { onboardingCompletedAt: now } });
      await audit(actor, { action: "onboarding.completed", entityType: "Client", entityId: f.clientId, clientId: f.clientId }, tx);
    }
    await notifyAdmins(tx, {
      kind: complete ? "onboarding.completed" : "onboarding.submitted",
      title: complete ? `Onboarding complete: ${f.client.companyName}` : `${def.title} sent in by ${f.client.companyName}`,
      body: `${actor.name}${f.files.length ? ` · ${f.files.length} ${f.files.length === 1 ? "file" : "files"}` : ""}`,
      href: `/admin/clients/${f.clientId}/onboarding/${id}`, key: `onboarding:${id}:submitted:${f.version}`, clientId: f.clientId,
      email: { subject: complete ? `${f.client.companyName} completed onboarding` : `${f.client.companyName} sent in ${def.title.toLowerCase()}`, heading: complete ? "Onboarding complete" : "Onboarding form received", intro: complete ? `${actor.name} sent in the last onboarding form for ${f.client.companyName}. Every requirement form is now in.` : `${actor.name} sent in ${def.title.toLowerCase()} for ${f.client.companyName}.` },
    });
    return { submitted: true, complete, version: f.version + 1 };
  });
}

export async function removeOnboardingFile(actor: ClientActor, formId: string, fileId: string) {
  const key = await db.$transaction(async (tx) => {
    const f = await lockForm(tx, formId, actor.clientId);
    if (f.status !== "PENDING") throw new AppError("CONFLICT", "Files of a form that was sent in stay with it.");
    const link = await tx.onboardingFile.findFirst({ where: { formId, fileId }, select: { id: true } });
    if (!link) throw notFound("File");
    await tx.onboardingFile.delete({ where: { id: link.id } });
    const s = await tx.storedFile.delete({ where: { id: fileId }, select: { driver: true, key: true } });
    return s.driver === "r2" ? s.key : null;
  });
  const t = r2Target();
  if (key && t) await deleteObject(t, key).catch(() => {});
}

/* ─── Owner ───────────────────────────────────────────────────────────────── */

/**
 * Copies verified answers into the client profile, only where the profile has nothing yet, so the
 * owner's own entries are never overwritten. A GSTIN already used by another client is left out.
 * Returns the fields it filled.
 */
async function fillProfile(tx: Tx, clientId: string, service: string, answers: Answers) {
  const def = formFor(service);
  if (!def) return [];
  const c = await tx.client.findUniqueOrThrow({ where: { id: clientId } });
  const data: Partial<Record<ProfileField, string>> = {};
  for (const q of def.questions) {
    const v = answers[q.key];
    if (!q.profile || typeof v !== "string" || !v.trim()) continue;
    if (q.profile === "preferredChannel") {
      // The client's own choice of channel wins over the default set at registration.
      const ch = CHANNEL_CHOICE[v];
      if (ch && ch !== c.preferredChannel) data.preferredChannel = ch;
      continue;
    }
    if (c[q.profile]) continue;
    if (q.profile === "gstin" && (await tx.client.count({ where: { gstin: v, id: { not: clientId } } }))) continue;
    data[q.profile] = v.trim();
  }
  const fields = Object.keys(data);
  if (fields.length) await tx.client.update({ where: { id: clientId }, data: { ...(data as Prisma.ClientUpdateInput), version: { increment: 1 } } });
  return fields;
}

export async function reviewForm(actor: Actor | null, id: string, raw: unknown, op: "reviewed" | "more") {
  assertAdmin(actor);
  const { note } = parse(z.object({ note: z.string().trim().max(2000).optional() }), raw);
  await db.$transaction(async (tx) => {
    const f = await lockForm(tx, id);
    if (f.status !== "SUBMITTED" && !(op === "more" && f.status === "REVIEWED")) throw new AppError("CONFLICT", "Only a form that was sent in can be reviewed.");
    if (op === "reviewed") {
      await tx.onboardingForm.update({ where: { id }, data: { status: "REVIEWED", reviewedAt: new Date(), summaryFileId: null, version: { increment: 1 } } });
      const filled = await fillProfile(tx, f.clientId, f.service, (f.answers ?? {}) as Answers);
      if (filled.length) await audit(actor, { action: "client.profile_filled", entityType: "Client", entityId: f.clientId, clientId: f.clientId, details: { fields: filled, formId: id } }, tx);
      // The client gets a PDF copy of what they sent in, now that it is verified.
      await enqueueJob(tx, { type: "onboarding.summary", payload: { formId: id, version: f.version + 1 }, dedupeKey: `onboarding.summary:${id}:${f.version + 1}` });
    } else {
      if (!note) throw new AppError("INVALID", "Tell the client what you need.", { note: "What is missing?" });
      await tx.onboardingForm.update({ where: { id }, data: { status: "PENDING", requestNote: note, version: { increment: 1 } } });
      await tx.client.update({ where: { id: f.clientId }, data: { onboardingCompletedAt: null } });
      await notifyClient(tx, f.clientId, { link: { purpose: "ONBOARDING", targetId: id }, key: `onboarding:${id}:more:${f.version}`,
        email: { subject: `A little more detail please: ${formTitle(f.service)}`, heading: "We need a little more detail", intro: `thank you for your answers. Before we start, we need a little more detail in ${formTitle(f.service).toLowerCase()}.`, quote: note, cta: "Update the form" } });
    }
    await audit(actor, { action: op === "reviewed" ? "onboarding.reviewed" : "onboarding.reopened", entityType: "OnboardingForm", entityId: id, clientId: f.clientId, details: { service: f.service } }, tx);
  });
}

export async function addForms(actor: Actor | null, clientId: string, services: string[]) {
  assertAdmin(actor);
  const valid = services.filter((s) => formFor(s) && s !== "general");
  if (!valid.length) throw new AppError("INVALID", "Choose a service.", { service: "Choose a service." });
  await db.$transaction(async (tx) => {
    const c = await tx.client.findUnique({ where: { id: clientId }, select: { id: true } });
    if (!c) throw notFound("Client");
    const before = await tx.onboardingForm.count({ where: { clientId } });
    await ensureForms(tx, clientId, valid);
    if ((await tx.onboardingForm.count({ where: { clientId } })) > before) {
      await notifyClient(tx, clientId, { key: `onboarding:${clientId}:add:${valid.join(",")}:${before}`, email: { subject: `Please tell us about your ${formTitle(valid[0]!).toLowerCase().replace(" requirements", "")} needs`, heading: "A short form for your project", intro: `to plan your work properly we have added ${formTitle(valid[0]!).toLowerCase()} to your onboarding. It takes a few minutes and you can save as you go.`, cta: "Open the form" } });
    }
    await audit(actor, { action: "onboarding.requested", entityType: "Client", entityId: clientId, clientId, details: { services: valid } }, tx);
  });
}

/* ─── Reads ───────────────────────────────────────────────────────────────── */

const order = (s: string) => (s === "general" ? -1 : FORMS.findIndex((f) => f.service === s));
const sorted = <T extends { service: string }>(rows: T[]) => rows.sort((a, b) => order(a.service) - order(b.service));

export async function onboardingProgress(clientId: string) {
  const rows = sorted(await db.onboardingForm.findMany({ where: { clientId }, select: { id: true, service: true, status: true, submittedAt: true, submittedByName: true, requestNote: true, updatedAt: true, answers: true } }));
  const done = rows.filter((r) => r.status !== "PENDING").length;
  return { rows, done, total: rows.length };
}

const fileSelect = { include: { file: { select: { id: true, filename: true, sizeBytes: true, contentType: true } } }, orderBy: { createdAt: "asc" as const } };

export async function getOwnForm(actor: ClientActor, service: string) {
  const f = await db.onboardingForm.findUnique({ where: { clientId_service: { clientId: actor.clientId, service } }, include: { files: fileSelect } });
  if (!f || !formFor(service)) throw notFound("Onboarding form");
  return f;
}

export async function getFormForAdmin(actor: Actor | null, id: string) {
  assertAdmin(actor);
  const f = await db.onboardingForm.findUnique({ where: { id }, include: { client: { select: { id: true, companyName: true, reference: true } }, files: fileSelect } });
  if (!f) throw notFound("Onboarding form");
  return f;
}
