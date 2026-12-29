// Test harness: resets the test database, seeds the admin, starts the built app on PORTAL_URL,
// and offers small HTTP, mail and TOTP helpers. Runs with `node --env-file=.env.test --test`.
import { spawn, execFileSync } from "node:child_process";
import { createHmac } from "node:crypto";
import { inflateRawSync } from "node:zlib";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import pg from "pg";

export const BASE = process.env.PORTAL_URL;
export const ADMIN = { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_INITIAL_PASSWORD };
const root = path.resolve(import.meta.dirname, "..", "..");

if (!/wb_portal_test/.test(process.env.DATABASE_URL ?? "")) {
  throw new Error("Refusing to run: DATABASE_URL must point at a wb_portal_test database.");
}

/**
 * Each run gets its own new database (never an existing one), migrated with the
 * non-destructive `migrate deploy`. dropRunDatabase() removes only that database.
 */
const baseUrl = new URL(process.env.DATABASE_URL);
const runDb = `wb_portal_test_run_${Date.now()}`;
const admin = () => { const u = new URL(baseUrl); u.pathname = "/postgres"; return new pg.Client({ connectionString: u.toString() }); };

export async function createRunDatabase() {
  const c = admin(); await c.connect();
  await c.query(`CREATE DATABASE ${runDb}`);
  await c.end();
  const u = new URL(baseUrl); u.pathname = `/${runDb}`;
  process.env.DATABASE_URL = u.toString();
  const prisma = path.join(root, "node_modules", "prisma", "build", "index.js");
  execFileSync(process.execPath, [prisma, "migrate", "deploy"], { cwd: root, env: process.env, stdio: "pipe" });
  execFileSync(process.execPath, ["scripts/portal/seed-admin.mjs"], { cwd: root, env: process.env, stdio: "pipe" });
}

export async function dropRunDatabase() {
  if (!/^wb_portal_test_run_\d+$/.test(runDb)) return;
  const c = admin(); await c.connect();
  await c.query(`DROP DATABASE IF EXISTS ${runDb} WITH (FORCE)`);
  await c.end();
}

export async function startServer() {
  const next = path.join(root, "node_modules", "next", "dist", "bin", "next");
  const { port, hostname } = new URL(BASE);
  const child = spawn(process.execPath, [next, "start", "-p", port, "-H", hostname], { cwd: root, env: { ...process.env, NODE_ENV: "production" }, stdio: ["ignore", "pipe", "pipe"] });
  let log = "";
  // SERVER_LOG=<file> keeps the server's own output, for debugging a failed run.
  const keep = process.env.SERVER_LOG ? (await import("node:fs")).createWriteStream(process.env.SERVER_LOG) : null;
  child.stdout.on("data", (d) => { log += d; keep?.write(d); });
  child.stderr.on("data", (d) => { log += d; keep?.write(d); });
  for (let i = 0; i < 100; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return { stop: () => child.kill(), log: () => log };
    } catch {}
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill();
  throw new Error(`server did not start:\n${log}`);
}

export const pool = (max) => new pg.Pool({ connectionString: process.env.DATABASE_URL, max });
export const db = () => new pg.Client({ connectionString: process.env.DATABASE_URL });

/** A tiny cookie-keeping HTTP client. `ip` sets X-Forwarded-For so rate limits can be tested per caller. */
export function agent(ip = "203.0.113.10") {
  const jar = new Map();
  async function request(method, url, body, extra = {}) {
    const headers = { origin: BASE, "x-forwarded-for": ip, ...extra };
    if (jar.size) headers.cookie = [...jar].map(([k, v]) => `${k}=${v}`).join("; ");
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await fetch(BASE + url, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), redirect: "manual" });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (!value || /max-age=0/i.test(c)) jar.delete(name);
      else jar.set(name, value);
    }
    const bytes = Buffer.from(await res.arrayBuffer());
    const text = bytes.toString("utf8");
    let json;
    try { json = JSON.parse(text); } catch {}
    return { status: res.status, headers: res.headers, text, bytes, json, location: res.headers.get("location") };
  }
  return {
    jar,
    get: (url, h) => request("GET", url, undefined, h),
    post: (url, body, h) => request("POST", url, body ?? {}, h),
    cookieHeader: () => [...jar].map(([k, v]) => `${k}=${v}`).join("; "),
    cookies: () => [...jar].map(([name, value]) => ({ name, value, domain: new URL(BASE).hostname, path: "/", httpOnly: true, sameSite: "Lax" })),
  };
}

/** Emails written by the file transport since `since` for `to`, newest first. */
export async function mailsFor(to, since) {
  const dir = path.join(root, ".storage", "mail");
  const files = await readdir(dir).catch(() => []);
  const out = [];
  for (const f of files) {
    const m = JSON.parse(await readFile(path.join(dir, f), "utf8"));
    if (m.to === to && new Date(m.at) >= since) out.push(m);
  }
  return out.sort((a, b) => b.at.localeCompare(a.at));
}

export async function waitForMail(to, since, match = () => true, ms = 15_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const m = (await mailsFor(to, since)).find(match);
    if (m) return m;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`no email for ${to}`);
}

/** RFC 6238 TOTP (SHA-1, 30 s, 6 digits), as authenticator apps compute it. */
export function totp(base32Secret, at = Date.now()) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits = "";
  for (const ch of base32Secret.replace(/=+$/, "").toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)));
  const h = createHmac("sha1", key).update(counter).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

/** Reads an .xlsx (a ZIP) without libraries: every part as text, plus sheet names and rows of cell text. */
export function readXlsx(buf) {
  const parts = {};
  let eocd = buf.length - 22;
  while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--;
  if (eocd < 0) throw new Error("not a zip file");
  let p = buf.readUInt32LE(eocd + 16);
  const count = buf.readUInt16LE(eocd + 10);
  for (let i = 0; i < count; i++) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), nameLen = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), comment = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.subarray(p + 46, p + 46 + nameLen).toString("utf8");
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    const data = buf.subarray(start, start + size);
    parts[name] = (method === 8 ? inflateRawSync(data) : data).toString("utf8");
    p += 46 + nameLen + extra + comment;
  }
  const unxml = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
  const names = [...parts["xl/workbook.xml"].matchAll(/<sheet [^>]*name="([^"]+)"/g)].map((m) => unxml(m[1]));
  const sheets = {};
  names.forEach((n, i) => {
    const xml = parts[`xl/worksheets/sheet${i + 1}.xml`] ?? "";
    const col = (ref) => [...ref.replace(/\d+$/, "")].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
    sheets[n] = [...xml.matchAll(/<row[^>]*>(.*?)<\/row>/gs)].map((r) => {
      const out = [];
      for (const c of r[1].matchAll(/<c r="([A-Z]+\d+)"[^>]*?(?:\/>|>(.*?)<\/c>)/gs)) { const t = c[2] ?? ""; const tx = t.match(/<t[^>]*>(.*?)<\/t>/s); const v = t.match(/<v>(.*?)<\/v>/s); out[col(c[1])] = tx ? unxml(tx[1]) : v ? v[1] : ""; }
      return Array.from(out, (x) => x ?? "");
    });
  });
  return { parts, names, sheets };
}
