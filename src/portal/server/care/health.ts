import "server-only";
import { BlockList, isIP } from "node:net";
import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import type { TLSSocket } from "node:tls";
import { db } from "../db";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { monitorAllowHosts } from "../env";
import { assertAdmin, type Actor } from "../auth/policy";
import { notifyAdmins } from "../notify";
import { log } from "../log";
import { careSettings, fmtDate, ymd } from "./common";

/**
 * Periodic availability and certificate checks of clients' own websites. Hardened against SSRF:
 * only http(s) on ports 80 and 443; every address the name resolves to must be public; the request
 * connects to the exact address that was checked (no DNS rebinding); each redirect is checked again;
 * small timeouts and body limits. Results are what really happened, including "check failed".
 */

const blocked = new BlockList();
for (const [net, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4]] as const) blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [["::", 128], ["::1", 128], ["64:ff9b::", 96], ["100::", 64], ["2001::", 23], ["2001:db8::", 32], ["fc00::", 7], ["fe80::", 10], ["fec0::", 10], ["ff00::", 8]] as const) blocked.addSubnet(net, bits, "ipv6");

export function isPublicAddress(addr: string) {
  const mapped = addr.toLowerCase().match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return !blocked.check(mapped[1]!, "ipv4");
  const fam = isIP(addr);
  if (fam === 4) return !blocked.check(addr, "ipv4");
  if (fam === 6) return !blocked.check(addr, "ipv6");
  return false;
}

type Target = { url: URL; address: string; family: number };

/** Resolves and vets a URL. Throws an AppError the owner can read when it may not be checked. */
async function vet(raw: string): Promise<Target> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new AppError("INVALID", "That is not a web address.", { url: "Like https://example.com" }); }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new AppError("INVALID", "Only http and https addresses can be checked.", { url: "Use https://" });
  if (url.username || url.password) throw new AppError("INVALID", "Addresses with login details cannot be checked.", { url: "Remove the login details." });
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const allowed = monitorAllowHosts().includes(`${host}:${url.port || (url.protocol === "https:" ? "443" : "80")}`);
  if (!allowed && url.port && url.port !== "80" && url.port !== "443") throw new AppError("INVALID", "Only the standard web ports can be checked.", { url: "Remove the port number." });
  if (!allowed && (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || !host.includes("."))) throw new AppError("INVALID", "Only public website addresses can be checked.", { url: "A public website address." });
  let addrs: { address: string; family: number }[];
  if (isIP(host)) addrs = [{ address: host, family: isIP(host) }];
  else {
    try { addrs = await lookup(host, { all: true, verbatim: true }); } catch { throw new AppError("INVALID", "That address does not exist (no DNS record).", { url: "Check the spelling." }); }
  }
  if (!addrs.length) throw new AppError("INVALID", "That address does not exist (no DNS record).", { url: "Check the spelling." });
  if (!allowed && addrs.some((a) => !isPublicAddress(a.address))) throw new AppError("INVALID", "That address points to a private network and cannot be checked.", { url: "A public website address." });
  return { url, address: addrs[0]!.address, family: addrs[0]!.family };
}

export async function assertMonitorable(url: string) { await vet(url); }

type Outcome = { ok: boolean; result: "AVAILABLE" | "UNAVAILABLE" | "CHECK_FAILED" | "REFUSED"; httpStatus?: number; ms?: number; tlsValidTo?: Date | null; detail: string };

function requestOnce(t: Target): Promise<{ status: number; location: string | null; tlsValidTo: Date | null; tlsError: string | null; ms: number }> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const lib = t.url.protocol === "https:" ? https : http;
    const req = lib.request({
      protocol: t.url.protocol, hostname: t.url.hostname, port: t.url.port || undefined, path: `${t.url.pathname}${t.url.search}`, method: "GET",
      headers: { "user-agent": "WorksBeyondCare/1.0 (website care check; +https://www.worksbeyond.com)", accept: "text/html,*/*;q=0.5" },
      // Connect only to the vetted address, whatever DNS says now.
      lookup: (_h, opts, cb) => { if ((opts as { all?: boolean }).all) (cb as unknown as (e: null, a: { address: string; family: number }[]) => void)(null, [{ address: t.address, family: t.family }]); else cb(null, t.address, t.family); },
      servername: isIP(t.url.hostname) ? undefined : t.url.hostname,
      rejectUnauthorized: false, // read the certificate even when it is bad, then report it honestly
      timeout: 10_000, agent: false,
    }, (res) => {
      let tlsValidTo: Date | null = null; let tlsError: string | null = null;
      const sock = res.socket as TLSSocket;
      if (t.url.protocol === "https:" && typeof sock.getPeerCertificate === "function") {
        const cert = sock.getPeerCertificate();
        if (cert?.valid_to) tlsValidTo = new Date(cert.valid_to);
        if (!sock.authorized) tlsError = String(sock.authorizationError ?? "certificate not trusted");
      }
      let seen = 0;
      res.on("data", (c: Buffer) => { seen += c.length; if (seen > 65_536) res.destroy(); });
      const done = () => resolve({ status: res.statusCode ?? 0, location: typeof res.headers.location === "string" ? res.headers.location : null, tlsValidTo, tlsError, ms: Date.now() - started });
      res.on("end", done); res.on("close", done); res.on("error", done);
    });
    req.on("timeout", () => req.destroy(new Error("timed out after 10 seconds")));
    req.on("error", reject);
    req.end();
  });
}

async function checkOnce(start: string): Promise<Outcome> {
  let current = start;
  let tlsValidTo: Date | null = null;
  for (let hop = 0; hop < 4; hop++) {
    let t: Target;
    try { t = await vet(current); } catch (e) { // An address we will not visit (private network, odd port, login details) is a refused check, never an outage,
      // also when a redirect leads there. Only a name that does not resolve counts as unavailable.
      const refused = e instanceof AppError && !/no DNS record/i.test(e.message);
      return { ok: false, result: refused ? "REFUSED" : "UNAVAILABLE", detail: `${hop ? "A redirect led to an address that was not checked: " : ""}${e instanceof Error ? e.message : "address check failed"}` }; }
    let r: Awaited<ReturnType<typeof requestOnce>>;
    try { r = await requestOnce(t); } catch (e) { return { ok: false, result: "UNAVAILABLE", detail: `Could not connect: ${(e as Error).message}`.slice(0, 300) }; }
    if (hop === 0 || r.tlsValidTo) tlsValidTo = r.tlsValidTo ?? tlsValidTo;
    if (r.tlsError) return { ok: false, result: "UNAVAILABLE", httpStatus: r.status, ms: r.ms, tlsValidTo, detail: `Certificate problem: ${r.tlsError}. Visitors see a security warning.` };
    if ([301, 302, 303, 307, 308].includes(r.status) && r.location) {
      try { current = new URL(r.location, t.url).toString(); } catch { return { ok: false, result: "UNAVAILABLE", httpStatus: r.status, ms: r.ms, tlsValidTo, detail: "Redirects to an invalid address." }; }
      continue;
    }
    if (r.status >= 200 && r.status < 400) return { ok: true, result: "AVAILABLE", httpStatus: r.status, ms: r.ms, tlsValidTo, detail: hop ? `Answered ${r.status} after ${hop} redirect${hop > 1 ? "s" : ""}` : `Answered ${r.status}` };
    if ([401, 403, 429].includes(r.status)) return { ok: false, result: "CHECK_FAILED", httpStatus: r.status, ms: r.ms, tlsValidTo, detail: `The site refused our check (${r.status}); it may still work for visitors.` };
    return { ok: false, result: "UNAVAILABLE", httpStatus: r.status, ms: r.ms, tlsValidTo, detail: `Answered ${r.status}` };
  }
  return { ok: false, result: "UNAVAILABLE", detail: "Too many redirects." };
}

/** One check round: a failure is retried once after a short pause before it counts. */
async function checkRound(url: string) {
  const first = await checkOnce(url);
  if (first.ok || first.result === "REFUSED") return first;
  await new Promise((r) => setTimeout(r, 2000));
  return checkOnce(url);
}

/** Runs one round for an asset and records it. Two failing rounds in a row raise an outage alert. */
export async function checkAsset(assetId: string) {
  const a = await db.digitalAsset.findUnique({ where: { id: assetId }, include: { client: { select: { companyName: true } } } });
  if (!a || !a.monitor || !a.url || a.archivedAt) return null;
  const o = await checkRound(a.url);
  const failed = o.result === "UNAVAILABLE";
  const rounds = failed ? a.failedRounds + 1 : 0;
  const health = o.result === "AVAILABLE" ? "AVAILABLE" : o.result === "REFUSED" ? "NEEDS_VERIFICATION" : o.result === "CHECK_FAILED" ? "CHECK_FAILED" : rounds >= 2 ? "UNAVAILABLE" : a.health === "AVAILABLE" ? "AVAILABLE" : "CHECK_FAILED";
  await db.$transaction(async (tx) => {
    await tx.healthCheck.create({ data: { assetId, result: o.result, httpStatus: o.httpStatus ?? null, responseMs: o.ms ?? null, tlsValidTo: o.tlsValidTo ?? null, detail: o.detail.slice(0, 300) } });
    await tx.digitalAsset.update({ where: { id: assetId }, data: { lastCheckedAt: new Date(), failedRounds: rounds, health, ...(o.ok ? { lastAvailableAt: new Date() } : {}), ...(o.tlsValidTo ? { tlsValidTo: o.tlsValidTo } : {}) } });
    const since = a.lastAvailableAt ? a.lastAvailableAt.toISOString() : "never";
    if (health === "UNAVAILABLE" && a.health !== "UNAVAILABLE") {
      await notifyAdmins(tx, { kind: "care.down", title: `Website not answering: ${a.name}`, body: `${a.client.companyName} · ${o.detail}`, href: `/admin/care/assets/${assetId}`, key: `asset:${assetId}:down:${since}`, clientId: a.clientId, email: { subject: `Website not answering: ${a.client.companyName}`, heading: "A client website is not answering", intro: `${a.url} failed two check rounds in a row (each retried). Check it before telling the client.`, rows: [["Client", a.client.companyName], ["Result", o.detail]] } });
    }
    if (health === "AVAILABLE" && a.health === "UNAVAILABLE") {
      await notifyAdmins(tx, { kind: "care.up", title: `Website answering again: ${a.name}`, body: a.client.companyName, href: `/admin/care/assets/${assetId}`, key: `asset:${assetId}:up:${since}`, clientId: a.clientId });
    }
    if (o.tlsValidTo && o.tlsValidTo.getTime() - Date.now() < 14 * 86_400_000) {
      await notifyAdmins(tx, { kind: "care.tls", title: `Certificate ends ${fmtDate(o.tlsValidTo)}: ${a.name}`, body: a.client.companyName, href: `/admin/care/assets/${assetId}`, key: `asset:${assetId}:tls:${ymd(o.tlsValidTo)}`, clientId: a.clientId, email: { subject: `SSL certificate ending: ${a.client.companyName}`, heading: "A client's certificate ends soon", intro: `The certificate for ${a.url} is valid until ${fmtDate(o.tlsValidTo)}. Most hosts renew it automatically; check that it does.` } });
    }
  });
  return o;
}

/** Called by the tick: a few due websites per run, so checks stay light for the sites and for us. */
export async function runHealthChecks({ max = 2, deadlineMs = 20_000 }: { max?: number; deadlineMs?: number } = {}) {
  const started = Date.now();
  const s = await careSettings();
  const before = new Date(Date.now() - s.monitorHours * 3600_000);
  const due = await db.digitalAsset.findMany({ where: { monitor: true, archivedAt: null, url: { not: null }, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: before } }] }, orderBy: { lastCheckedAt: { sort: "asc", nulls: "first" } }, select: { id: true }, take: max });
  let n = 0;
  for (const { id } of due) {
    if (Date.now() - started > deadlineMs) break;
    try { await checkAsset(id); n++; } catch (e) { log("error", "care.check_failed", { assetId: id, error: (e as Error).message }); }
  }
  return n;
}

export async function checkNow(actor: Actor | null, assetId: string) {
  assertAdmin(actor);
  const a = await db.digitalAsset.findUnique({ where: { id: assetId }, select: { monitor: true, clientId: true, url: true } });
  if (!a) throw notFound("Asset");
  if (!a.monitor || !a.url) throw new AppError("CONFLICT", "Turn on monitoring for this website first.");
  const o = await checkAsset(assetId);
  await audit(actor, { action: "care.check_run", entityType: "DigitalAsset", entityId: assetId, clientId: a.clientId, details: { result: o?.result ?? null } });
  return o;
}
