// End to end tests of Phases 1 to 7 against the real built app and a real PostgreSQL test database.
// Covers: security headers, route guards, sign-up lockout, admin password + TOTP, rate limits,
// client registration in the browser, invitations, client email OTP, tenant isolation,
// access revocation, audit immutability and concurrent numbering.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash, createHmac } from "node:crypto";
import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
import { ADMIN, BASE, agent, db, pool, createRunDatabase, dropRunDatabase, startServer, totp, waitForMail, mailsFor, readXlsx } from "./helpers.mjs";
import { startRazorpayMock, sendWebhook } from "./razorpay-mock.mjs";

const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const startedAt = new Date();
let server;
let browser;
let totpSecret;
let mock;

/** Waits up to 10 s for something to appear: pages show a loading placeholder first, then the content. */
async function shown(page, selector, ms = 10_000) {
  try { await page.locator(selector).first().waitFor({ state: "visible", timeout: ms }); return true; } catch { return false; }
}

/** The required business details of the general onboarding form (test values). */
async function fillBusiness(p) {
  await p.selectOption("#ob-preferredChannel", { label: "WhatsApp" });
  await p.fill("#ob-addressLine1", "12 Test Road");
  await p.fill("#ob-city", "Hyderabad");
  await p.fill("#ob-state", "Telangana");
  await p.fill("#ob-postalCode", "500001");
}
/** Signs an onboarding form before sending it in. */
async function signForm(p, name) {
  await p.fill("#ob-confirmName", name);
  await p.check("input[name=confirm]");
}

const admin = agent("203.0.113.1");
const ids = {};

before(async () => {
  await createRunDatabase();
  mock = await startRazorpayMock();
  server = await startServer();
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
});
after(async () => {
  await browser?.close();
  if (server) { const fs = await import("node:fs/promises"); await fs.mkdir("test-results", { recursive: true }); await fs.writeFile("test-results/server.log", server.log()); }
  server?.stop();
  await new Promise((r) => setTimeout(r, 500));
  await mock?.stop();
  await dropRunDatabase();
});

test("health check reports the database without leaking details", async () => {
  const r = await agent().get("/api/health");
  assert.equal(r.status, 200);
  assert.equal(r.json.status, "ok");
  assert.deepEqual(Object.keys(r.json).sort(), ["database", "ms", "status"]);
});

test("job tick needs the cron secret", async () => {
  assert.equal((await agent().get("/api/jobs/tick")).status, 401);
  assert.equal((await agent().get("/api/jobs/tick", { authorization: "Bearer wrong" })).status, 401);
  const ok = await agent().get("/api/jobs/tick", { authorization: `Bearer ${process.env.CRON_SECRET}` });
  assert.equal(ok.status, 200);
});

test("a job that keeps failing never holds up new work, and one that cannot succeed stops at once", async () => {
  const tick = () => agent().get("/api/jobs/tick", { authorization: `Bearer ${process.env.CRON_SECRET}` });
  // An email queued for a feature that was removed, already retried once.
  await sql("INSERT INTO email_messages (id, template, to_email, subject, payload, updated_at) VALUES ('emailgone000000000000001', 'admin.contact-activated', 'x@example.test', 'Old', '{}', now())");
  await sql("INSERT INTO jobs (id, type, payload, status, run_at, attempts, updated_at) VALUES ('jobgone00000000000000001', 'email.send', '{\"emailId\":\"emailgone000000000000001\"}', 'FAILED', now() - interval '1 hour', 1, now())");
  await tick();
  const [j] = await sql("SELECT status, attempts FROM jobs WHERE id = 'jobgone00000000000000001'");
  assert.deepEqual([j.status, j.attempts], ["DEAD", 2], "no more retries once the template is known to be gone");
  assert.equal((await sql("SELECT status FROM email_messages WHERE id = 'emailgone000000000000001'"))[0].status, "FAILED");
  await sql("DELETE FROM jobs WHERE id = 'jobgone00000000000000001'");
  await sql("DELETE FROM email_messages WHERE id = 'emailgone000000000000001'");
});

test("pages send strict security headers with a fresh nonce", async () => {
  const a = await agent().get("/admin/sign-in");
  const b = await agent().get("/admin/sign-in");
  const csp = a.headers.get("content-security-policy");
  assert.match(csp, /script-src 'self' 'nonce-[^']+' 'strict-dynamic'/);
  assert.match(csp, /frame-ancestors 'none'/);
  assert.notEqual(csp, b.headers.get("content-security-policy"), "nonce must change per request");
  assert.equal(a.headers.get("x-frame-options"), "DENY");
  assert.match(a.headers.get("x-robots-tag"), /noindex/);
  assert.match(a.headers.get("strict-transport-security"), /max-age=/);
  assert.match(a.headers.get("cache-control"), /no-store/);
  const nonce = csp.match(/'nonce-([^']+)'/)[1];
  assert.ok(a.text.includes(`nonce="${nonce}"`), "scripts carry the nonce");
});

test("signed out visitors are sent to sign in", async () => {
  const anon = agent();
  assert.match((await anon.get("/admin")).location, /\/admin\/sign-in$/);
  assert.match((await anon.get("/admin/clients")).location, /\/admin\/sign-in$/);
  // The old client portal, sign in and invitation pages are gone.
  for (const p of ["/portal", "/portal/invoices", "/sign-in", "/invite/" + "x".repeat(43)]) assert.equal((await anon.get(p)).status, 404, `${p} is gone`);
  // A forged cookie passes the optimistic check but not the server check.
  const forged = await anon.get("/admin/clients", { cookie: "wbp.session_token=forged.value" });
  assert.ok([303, 307].includes(forged.status) && /\/admin\/sign-in/.test(forged.location ?? ""), `got ${forged.status}`);
});

test("nobody can sign up", async () => {
  const r = await agent().post("/api/auth/sign-up/email", { email: "attacker@example.test", password: "a-long-password-123", name: "X" });
  assert.ok(r.status >= 400, `sign-up returned ${r.status}`);
  const c = db(); await c.connect();
  const { rowCount } = await c.query("SELECT 1 FROM users WHERE email = 'attacker@example.test'");
  await c.end();
  assert.equal(rowCount, 0);
});

test("wrong admin password is refused with a generic error, then rate limited", async () => {
  const attacker = agent("198.51.100.7");
  const first = await attacker.post("/api/auth/sign-in/email", { email: ADMIN.email, password: "not-the-password" });
  assert.equal(first.status, 401);
  const unknown = await attacker.post("/api/auth/sign-in/email", { email: "nobody@example.test", password: "not-the-password" });
  assert.equal(unknown.status, 401, "same response for unknown accounts");
  let limited = false;
  for (let i = 0; i < 6 && !limited; i++) limited = (await attacker.post("/api/auth/sign-in/email", { email: ADMIN.email, password: "nope-nope-nope" })).status === 429;
  assert.ok(limited, "expected HTTP 429 after repeated failures");
});

test("a new admin must set up two factor before using the panel", async () => {
  const r = await admin.post("/api/auth/sign-in/email", { email: ADMIN.email, password: ADMIN.password });
  assert.equal(r.status, 200);
  assert.match((await admin.get("/admin")).location ?? "", /\/admin\/setup-2fa$/);

  const en = await admin.post("/api/auth/two-factor/enable", { password: ADMIN.password });
  assert.equal(en.status, 200);
  totpSecret = new URL(en.json.totpURI).searchParams.get("secret");
  assert.equal(en.json.backupCodes.length, 10);
  assert.equal((await admin.post("/api/auth/two-factor/verify-totp", { code: "000000" })).status >= 400, true, "wrong code refused");
  const ok = await admin.post("/api/auth/two-factor/verify-totp", { code: totp(totpSecret) });
  assert.equal(ok.status, 200);
  assert.equal((await admin.get("/admin")).status, 200);
});

test("admin sign in now needs the authenticator code", async () => {
  const fresh = agent("203.0.113.2");
  const r = await fresh.post("/api/auth/sign-in/email", { email: ADMIN.email, password: ADMIN.password });
  assert.equal(r.status, 200);
  assert.equal(r.json.twoFactorRedirect, true);
  assert.match((await fresh.get("/admin")).location ?? "", /\/admin\/sign-in$/, "password alone gives no session");
  // Wait into the next 30 s window so this is a code the server has not seen yet.
  await new Promise((res) => setTimeout(res, 30_000 - (Date.now() % 30_000) + 200));
  const v = await fresh.post("/api/auth/two-factor/verify-totp", { code: totp(totpSecret) });
  assert.equal(v.status, 200);
  assert.equal((await fresh.get("/admin")).status, 200);
});

test("the admin sidebar collapses to icons, stays collapsed on every page, and opens again", async () => {
  // Real browser cookies (not a fixed header) so the remembered choice is sent back like in a browser.
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await ctx.addCookies(admin.cookies().filter((c) => c.value).map((c) => ({ ...c, secure: true })));
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(`${BASE}/admin`);
  const shell = page.locator(".admin-shell");
  assert.equal(await shell.getAttribute("data-collapsed"), "false");
  await page.getByRole("button", { name: "Collapse sidebar" }).click();
  assert.equal(await shell.getAttribute("data-collapsed"), "true");
  const aside = page.locator("aside.sidebar");
  const widthSettles = async (ok) => { for (let i = 0; i < 40; i++) { if (ok((await aside.boundingBox()).width)) return true; await page.waitForTimeout(50); } return false; };
  assert.ok(await widthSettles((w) => w < 100), "the rail is narrow");
  // The choice is remembered: another page opens collapsed, with every link still reachable by its name.
  await page.goto(`${BASE}/admin/clients`);
  assert.equal(await shell.getAttribute("data-collapsed"), "true");
  assert.equal(await aside.getByRole("link", { name: "Invoices" }).getAttribute("title"), "Invoices");
  await aside.getByRole("link", { name: "Invoices" }).click();
  await page.waitForURL(/\/admin\/invoices$/);
  assert.equal(await shell.getAttribute("data-collapsed"), "true");
  await page.getByRole("button", { name: "Expand sidebar" }).click();
  assert.equal(await shell.getAttribute("data-collapsed"), "false");
  await page.reload();
  assert.equal(await shell.getAttribute("data-collapsed"), "false");
  assert.ok(await widthSettles((w) => w > 200), "the full sidebar is back");
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("the sign in page asks for the code in an empty box, not one holding the email", async () => {
  const ctx = await visitorContext();
  const page = await ctx.newPage();
  try {
    await page.goto(`${BASE}/admin/sign-in`);
    await page.fill("#email", ADMIN.email);
    await page.fill("#password", ADMIN.password);
    await page.click("button:has-text('Continue')");
    await page.waitForSelector("text=Authenticator code");
    assert.equal(await page.inputValue("#code"), "", "the code box starts empty");
    await page.type("#code", "12ab 3");
    assert.equal(await page.inputValue("#code"), "123", "only digits are kept");
    await page.fill("#code", "");
    await new Promise((res) => setTimeout(res, 30_000 - (Date.now() % 30_000) + 200));
    await page.type("#code", totp(totpSecret));
    await page.click("button:has-text('Verify and sign in')");
    await page.waitForURL(/\/admin(\?|$|\/(?!sign-in))/);
  } finally { await ctx.close(); }
});

test("the admin can change the password, stays signed in, and other devices are signed out", async () => {
  const other = agent("203.0.113.3");
  // The other device holds a session from a full sign in.
  await new Promise((res) => setTimeout(res, 30_000 - (Date.now() % 30_000) + 200));
  assert.equal((await other.post("/api/auth/sign-in/email", { email: ADMIN.email, password: ADMIN.password })).status, 200);
  assert.equal((await other.post("/api/auth/two-factor/verify-totp", { code: totp(totpSecret) })).status, 200);
  assert.equal((await other.get("/admin")).status, 200);

  const wrong = await admin.post("/api/auth/change-password", { currentPassword: "not-the-password", newPassword: "A-new-password-123", revokeOtherSessions: true });
  assert.equal(wrong.json?.code, "INVALID_PASSWORD");
  const changed = await admin.post("/api/auth/change-password", { currentPassword: ADMIN.password, newPassword: "A-new-password-123", revokeOtherSessions: true });
  assert.equal(changed.status, 200, changed.text);
  assert.equal((await admin.get("/admin")).status, 200, "this device keeps working");
  assert.match((await other.get("/admin")).location ?? "", /\/admin\/sign-in$/, "the other device is signed out");

  // Put it back for the tests that follow.
  assert.equal((await admin.post("/api/auth/change-password", { currentPassword: "A-new-password-123", newPassword: ADMIN.password, revokeOtherSessions: true })).status, 200);
  assert.equal((await admin.get("/admin")).status, 200);
});

test("there is no client sign in: email codes are switched off for everyone", async () => {
  const since = new Date();
  const anon = agent("203.0.113.3");
  const send = await anon.post("/api/auth/email-otp/send-verification-otp", { email: ADMIN.email, type: "sign-in" });
  assert.ok(send.status >= 400, `sending a code returned ${send.status}`);
  const signIn = await anon.post("/api/auth/sign-in/email-otp", { email: ADMIN.email, otp: "123456" });
  assert.ok(signIn.status >= 400, `signing in with a code returned ${signIn.status}`);
  await new Promise((res) => setTimeout(res, 800));
  assert.equal((await mailsFor(ADMIN.email, since)).length, 0);
});

test("admin registers clients in the browser, with duplicate protection", async () => {
  const ctx = await browser.newContext({ extraHTTPHeaders: { cookie: admin.cookieHeader() } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });

  async function register(company, name, email) {
    await page.goto(`${BASE}/admin/clients/new`);
    await page.fill("#contactName", name);
    await page.fill("#contactEmail", email);
    await page.fill("#companyName", company);
    await page.click("text=Websites");
    await page.click("button:has-text('Register client')");
  }

  const shot = async (n) => page.screenshot({ path: `test-results/${n}.png`, fullPage: true }).catch(() => {});
  try {
  await register("Alpha Test Studio", "Asha Alpha", "asha@alpha.example.test");
  await page.waitForURL(/\/admin\/clients\/[^/?]+\?created=1/);
  ids.a = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=Client registered as WB-C-0001"));

  await register("Beta Test Foods", "Bala Beta", "bala@beta.example.test");
  await page.waitForURL(/created=1/);
  ids.b = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=WB-C-0002"));

  // Same email again: refused with a field error, nothing created.
  await register("Gamma Test", "Gita Gamma", "asha@alpha.example.test");
  await page.waitForSelector("#contactEmail-error");
  assert.match(await page.textContent("#contactEmail-error"), /WB-C-0001/);
  assert.equal(await page.inputValue("#companyName"), "Gamma Test", "typed values survive an error");
  assert.equal(await page.inputValue("#contactName"), "Gita Gamma");

  // Similar company name: warning first, saved only after confirming.
  await register("Alpha Test Studio Pvt. Ltd.", "Arun Other", "arun@other.example.test");
  await page.waitForSelector("text=This is a different business");
  await page.check("text=This is a different business");
  await page.click("button:has-text('Register client')");
  await page.waitForURL(/created=1/);
  assert.ok(await shown(page, "text=WB-C-0003"));

  // Search and the directory.
  await page.goto(`${BASE}/admin/clients?q=beta`);
  assert.ok((await page.locator("text=Beta Test Foods >> visible=true").count()) > 0);
  assert.equal(await page.locator("text=Alpha Test Studio").count(), 0);

  assert.deepEqual(errors, [], "no browser or CSP errors");
  } catch (e) { await shot("register-failure"); console.log("URL at failure:", page.url(), "errors:", errors); throw e; }
  await ctx.close();
});

test("contacts have no accounts: registering a client sends nothing until the owner welcomes them", async () => {
  await new Promise((res) => setTimeout(res, 800));
  assert.equal((await mailsFor("asha@alpha.example.test", startedAt)).length, 0, "no invitation email");
  const rows = await sql("SELECT c.status FROM client_contacts c WHERE c.client_id = ANY($1)", [[ids.a, ids.b]]);
  assert.ok(rows.length >= 2);
  for (const r of rows) assert.equal(r.status, "ACTIVE", "a contact is active without any account");
  // The old portal's account columns and tables are gone for good.
  const gone = await sql("SELECT count(*)::int AS n FROM information_schema.columns WHERE table_name = 'client_contacts' AND column_name IN ('user_id', 'activated_at')");
  assert.equal(gone[0].n, 0, "contacts have no account columns");
  assert.equal((await sql("SELECT to_regclass('client_invitations') IS NULL AND to_regclass('update_request_files') IS NULL AS gone"))[0].gone, true, "no portal tables");
  assert.equal((await sql("SELECT count(*)::int AS n FROM users WHERE role = 'CLIENT'"))[0].n, 0, "no client user accounts");
  // An admin page is never reachable without the admin's own session.
  for (const p of ["/admin", "/admin/clients", `/admin/clients/${ids.a}`]) {
    const r = await agent("203.0.113.20").get(p);
    assert.ok([303, 307].includes(r.status) && /\/admin\/sign-in/.test(r.location ?? ""), `${p} gave ${r.status}`);
  }
});

/** The newest secure link in an email to `to` since `since` whose subject matches. */
const LINK_RE = /https?:\/\/[^\s)"<>]+\/l\/[A-Za-z0-9_-]{43}/;
async function mailLink(to, since, match) {
  const m = await waitForMail(to, since, match);
  const u = m.text.match(LINK_RE);
  assert.ok(u, `no secure link in "${m.subject}"`);
  return u[0];
}
const linkPath = (url) => new URL(url).pathname;
/** Each client browser gets its own address, as real visitors do (link pages are rate limited per address). */
let visitorNo = 100;
const visitorIp = () => `198.18.0.${visitorNo++}`;
/** A browser context whose requests to the app (only) carry its own visitor address. */
async function visitorContext() {
  const ctx = await browser.newContext();
  const ip = visitorIp();
  await ctx.route(`${BASE}/**`, (route) => route.continue({ headers: { ...route.request().headers(), "x-forwarded-for": ip } }));
  return ctx;
}
async function linkPage() {
  const ctx = await visitorContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("dialog", (d) => d.accept());
  return { ctx, page, errors };
}

/* ─── Phase 2: services and projects ─────────────────────────────────────── */

async function adminPage() {
  const ctx = await browser.newContext({ extraHTTPHeaders: { cookie: admin.cookieHeader() } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return { ctx, page, errors };
}

/** The owner creates a link for one record from the client's page, for the given contact, and reads it back. */
async function adminLink(page, clientId, what, contactId) {
  await page.goto(`${BASE}/admin/clients/${clientId}?send=${what}#links`);
  await page.selectOption("#ln-contact", contactId);
  await page.click("button:has-text('Create link')");
  return (await page.locator("code", { hasText: "/l/" }).first().textContent()).trim();
}
const contactId = async (email) => (await sql("SELECT id FROM client_contacts WHERE email = $1", [email]))[0].id;

test("files reach a client by a secure link, and the link opens nothing else", async () => {
  // A file of client A (stored in the database, as on a server without R2).
  const bytes = Buffer.from("%PDF-1.4\n% Works Beyond link test\n");
  const c = db(); await c.connect();
  const fileId = "linktestfile0000000000001";
  await c.query("INSERT INTO stored_files (id, driver, key, filename, content_type, size_bytes, sha256, client_id, status) VALUES ($1, 'db', $2, 'Brand guide.pdf', 'application/pdf', $3, $4, $5, 'READY')",
    [fileId, `test/${fileId}`, bytes.length, createHash("sha256").update(bytes).digest("hex"), ids.a]);
  await c.query("INSERT INTO file_blobs (file_id, bytes) VALUES ($1, $2)", [fileId, bytes]);
  await c.query("UPDATE client_contacts SET phone = '98765 43210' WHERE client_id = $1", [ids.a]);

  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/clients/${ids.a}`);
  await page.selectOption("#ln-what", `FILE:${fileId}`);
  await page.selectOption("#ln-contact", { index: 1 });
  await page.check("input[name=email]");
  const since = new Date();
  await page.click("button:has-text('Create link')");
  const url = (await page.locator("code", { hasText: "/l/" }).first().textContent()).trim();
  assert.match(url, new RegExp(`^${BASE}/l/[A-Za-z0-9_-]{43}$`));
  assert.ok(await shown(page, "a:has-text('Open in WhatsApp')"), "the contact has a phone number");
  const wa = await page.getAttribute("a:has-text('Open in WhatsApp')", "href");
  assert.match(wa, /^https:\/\/wa\.me\/\d{11,15}\?text=/);
  assert.ok(decodeURIComponent(wa).includes(url));
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => /file/i.test(m.subject));
  assert.ok(mail.html.includes(url), "the email carries the link");

  // Only a hash is stored; the outbox keeps no working copy once the email went out.
  const token = url.split("/l/")[1];
  const row = (await c.query("SELECT token_hash, emailed_at FROM client_links WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1", [ids.a])).rows[0];
  assert.equal(row.token_hash, createHash("sha256").update(token).digest("hex"));
  assert.ok(row.emailed_at);
  for (let i = 0; i < 40; i++) {
    const p = (await c.query("SELECT status, payload FROM email_messages WHERE template = 'client.link' ORDER BY created_at DESC LIMIT 1")).rows[0];
    if (p?.status === "SENT") { assert.equal(JSON.stringify(p.payload).includes(token), false, "the sent email's stored copy has no link"); break; }
    await new Promise((r) => setTimeout(r, 250));
  }

  // The client opens it with no account.
  const anon = agent("203.0.113.40");
  const pageRes = await anon.get(`/l/${token}`);
  assert.equal(pageRes.status, 200);
  assert.match(pageRes.text, /Brand guide\.pdf/);
  assert.match(pageRes.text, /name="referrer" content="no-referrer"/);
  assert.match(pageRes.headers.get("x-robots-tag") ?? "", /noindex/);
  const dl = await anon.get(`/api/links/${token}/file`);
  assert.equal(dl.status, 200);
  assert.deepEqual(dl.bytes, bytes);
  assert.match(dl.headers.get("content-disposition"), /attachment/);
  assert.match(dl.headers.get("cache-control"), /no-store/);

  // A wrong or shortened token reveals nothing.
  const wrong = token.slice(0, -1) + (token.endsWith("A") ? "B" : "A");
  assert.match((await anon.get(`/l/${wrong}`)).text, /This link does not work/);
  assert.equal((await anon.get(`/api/links/${wrong}/file`)).status, 404);
  assert.equal((await anon.get("/l/short")).status, 200);

  // If the file stops being this client's, the link stops working.
  await c.query("UPDATE stored_files SET client_id = $1 WHERE id = $2", [ids.b, fileId]);
  assert.equal((await anon.get(`/api/links/${token}/file`)).status, 404);
  await c.query("UPDATE stored_files SET client_id = $1 WHERE id = $2", [ids.a, fileId]);
  assert.equal((await anon.get(`/api/links/${token}/file`)).status, 200);

  // The admin sees it was opened, and can cancel it.
  await page.reload();
  assert.ok(await shown(page, "text=Opened once"));
  await page.click("li:has-text('Brand guide.pdf') button:has-text('Cancel')");
  assert.ok(await shown(page, "li:has-text('Brand guide.pdf') >> text=Cancelled"));
  assert.match((await anon.get(`/l/${token}`)).text, /This link was replaced/);
  assert.equal((await anon.get(`/api/links/${token}/file`)).status, 404);

  // An expired link stops working.
  await page.selectOption("#ln-what", `FILE:${fileId}`);
  await page.click("button:has-text('Create link')");
  const url2 = (await page.locator("code", { hasText: "/l/" }).first().textContent()).trim();
  const token2 = url2.split("/l/")[1];
  assert.equal((await anon.get(`/api/links/${token2}/file`)).status, 200);
  // Links last 3 days unless the owner chooses longer.
  const [{ days }] = await c.query("SELECT round(extract(epoch FROM expires_at - created_at) / 86400)::int AS days FROM client_links WHERE token_hash = $1", [createHash("sha256").update(token2).digest("hex")]).then((r) => r.rows);
  assert.equal(days, 3);
  await c.query("UPDATE client_links SET expires_at = now() - interval '1 minute' WHERE token_hash = $1", [createHash("sha256").update(token2).digest("hex")]);
  const expiredPage = (await anon.get(`/l/${token2}`)).text;
  assert.match(expiredPage, /This link has expired/);
  assert.match(expiredPage, /href="https:\/\/www\.worksbeyond\.com"/, "an ended link points to the website");
  assert.equal((await anon.get(`/api/links/${token2}/file`)).status, 404);

  // Robots are told to stay away.
  assert.match((await anon.get("/robots.txt")).text, /Disallow: \/l\//);
  assert.deepEqual(errors, []);
  await ctx.close();
  await c.end();
});

test("the service catalogue has the eight website services and takes real prices", async () => {
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/services`);
  for (const name of ["Brand identity", "Websites", "Digital marketing"]) assert.ok(await shown(page, `text=${name}`));
  assert.equal(await page.locator("text=No prices yet").count(), 8, "no invented prices");
  await page.click("text=Websites");
  await page.waitForSelector("text=Add a package");
  await page.fill("#new-name", "Starter website");
  await page.fill("#new-price", "abc");
  await page.click("button:has-text('Add package')");
  await page.waitForSelector("text=Enter an amount like 25000", { timeout: 8000 }).catch(async (e) => { await page.screenshot({ path: "test-results/catalogue-failure.png", fullPage: true }); throw e; });
  await page.fill("#new-price", "25,000");
  await page.fill("#new-inclusions", "Up to 5 pages\nContact form");
  await page.click("button:has-text('Add package')");
  await page.waitForSelector("text=Package added.");
  await page.reload();
  assert.ok(await shown(page, "text=₹25,000"));
  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT price_minor::text AS p, inclusions FROM service_packages");
  await c.end();
  assert.equal(rows[0].p, "2500000", "stored in paise");
  assert.deepEqual(rows[0].inclusions, ["Up to 5 pages", "Contact form"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("projects follow their rules, and only shared updates reach the client", async () => {
  const { ctx, page, errors } = await adminPage();
  // Create a project for Alpha. Bad dates are refused and the form keeps its values.
  await page.goto(`${BASE}/admin/projects/new?clientId=${ids.a}`);
  await page.fill("#name", "Alpha website");
  await page.fill("#summary", "A new website for Alpha Test Studio.");
  await page.click("label:has-text('Websites')");
  await page.fill("#startDate", "2027-02-01");
  await page.fill("#dueDate", "2027-01-01");
  await page.click("button:has-text('Create project')");
  await page.waitForSelector("text=The due date must be on or after the start date.");
  assert.equal(await page.inputValue("#name"), "Alpha website");
  await page.fill("#dueDate", "2027-03-01");
  await page.click("button:has-text('Create project')");
  await page.waitForURL(/\/admin\/projects\/[^/?]+\?created=1/);
  ids.pa = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=Project WB-P-0001 created as a draft"));

  for (const title of ["Design approved", "Site launched"]) {
    await page.fill("#ms-title", title);
    await page.click("button:has-text('Add')");
    await page.waitForSelector(`li:has-text("${title}")`);
  }

  async function moveTo(label) {
    await page.selectOption("#pstatus", { label });
    await page.click("button:has-text('Update status')");
  }
  await moveTo("Planning");
  await page.waitForSelector("text=Status updated.");
  await page.reload();
  await moveTo("In progress");
  await page.waitForSelector("text=Status updated.");
  await page.reload();
  await moveTo("In review");
  await page.waitForSelector("text=Status updated.");
  await page.reload();
  // Completion needs every milestone done.
  await moveTo("Completed");
  await page.waitForSelector("text=Finish the remaining 2 milestones");

  // Updates: internal stays internal; shared ones reach the client by email (there is no client app).
  const since = new Date();
  await page.fill("#up-title", "Internal pricing note");
  await page.fill("#up-body", "Margin is tight on this one.");
  await page.check("input[value=INTERNAL]");
  await page.click("button:has-text('Post update')");
  await page.waitForSelector("text=Update posted.");
  await page.fill("#up-title", "Homepage design ready");
  await page.fill("#up-body", "Please review the homepage design.");
  await page.check("input[value=CLIENT]");
  await page.click("button:has-text('Post update')");
  await page.waitForSelector("li:has-text('Homepage design ready')");
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => /Homepage design ready/.test(m.subject));
  assert.match(mail.html, /Alpha website/);
  assert.equal((await mailsFor("asha@alpha.example.test", since)).filter((m) => /Internal pricing/.test(m.subject)).length, 0);

  assert.match(mail.text, /Please review the homepage design/);
  assert.doesNotMatch(mail.html + mail.text, /Margin is tight|portal/i, "nothing internal, and no portal to point to");
  assert.match(mail.text, /WhatsApp/, "the client is pointed to WhatsApp");
  assert.equal((await sql("SELECT count(*)::int AS n FROM notifications n JOIN users u ON u.id = n.user_id WHERE u.role <> 'ADMIN'"))[0].n, 0, "no client in app notifications");

  // Finish the milestones, then completion is allowed.
  for (let i = 0; i < 2; i++) {
    await page.locator("button:has-text('Mark done')").first().click();
    await page.waitForFunction((n) => document.querySelectorAll("button").length && [...document.querySelectorAll("button")].filter((b) => b.textContent === "Mark done").length === n, 1 - i);
  }
  await page.reload();
  await moveTo("Completed");
  await page.waitForSelector("text=Status updated.");

  // A project for Beta is invisible to Alpha's contact, even with the exact id.
  // Made from the client's page, in a popup: the client is already chosen.
  await page.goto(`${BASE}/admin/clients/${ids.b}`);
  await page.click("button:has-text('New project')");
  await page.waitForSelector("dialog#new-project[open]");
  assert.equal(await page.inputValue("dialog #clientId"), ids.b);
  await page.keyboard.press("Escape");
  await page.waitForSelector("dialog#new-project", { state: "hidden" });
  await page.click("button:has-text('New project')");
  await page.fill("dialog #name", "Beta app");
  await page.click("dialog button:has-text('Create project')");
  await page.waitForURL(/created=1/);
  ids.pb = new URL(page.url()).pathname.split("/").pop();
  await page.selectOption("#pstatus", { label: "Planning" });
  await page.click("button:has-text('Update status')");
  await page.waitForSelector("text=Status updated.");

  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();

  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT action FROM audit_logs WHERE entity_id = $1", [ids.pa]);
  await c.end();
  const actions = rows.map((r) => r.action);
  for (const a of ["project.created", "project.milestone.added", "project.status.changed", "project.update.posted", "project.milestone.status"]) assert.ok(actions.includes(a), `missing ${a}`);
});

/* ─── Phase 3: meetings, documents and PDFs ──────────────────────────────── */

const istDate = (daysAhead) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() + daysAhead * 86400_000));
const tick = () => agent().get("/api/jobs/tick", { authorization: `Bearer ${process.env.CRON_SECRET}` });
async function sql(q, params) { const c = db(); await c.connect(); try { return (await c.query(q, params)).rows; } finally { await c.end(); } }
async function pdfReady(page, timeout = 45_000, versions = 1) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if ((await page.locator("a:has-text('Download PDF')").count()) >= versions) return;
    if (await page.locator("text=PDF failed").count()) throw new Error(`PDF failed: ${await page.locator(".text-danger").first().textContent()}`);
    await tick();
    await page.waitForTimeout(1500);
    await page.reload();
  }
  throw new Error("PDF was not ready in time");
}

test("meetings send calendar invitations, and a reschedule updates the same event", async () => {
  const { ctx, page, errors } = await adminPage();
  const day = istDate(3);
  await page.goto(`${BASE}/admin/meetings/new?clientId=${ids.a}`);
  await page.fill("#title", "Discovery call");
  await page.fill("#date", day);
  await page.fill("#start", "11:00");
  await page.fill("#end", "11:45");
  await page.fill("#meetingUrl", "http://meet.example.test/abc");
  await page.fill("#agenda", "Goals\nTimeline");
  assert.ok(await page.isChecked("input[name=attendeeIds]"), "the primary contact is invited by default");
  const since = new Date();
  await page.click("button:has-text('Schedule and send invitations')");
  await page.waitForSelector("text=Paste the full https:// meeting link.");
  assert.equal(await page.inputValue("#title"), "Discovery call", "the form keeps what was typed");
  await page.fill("#meetingUrl", "https://meet.google.com/abc-defg-hij");
  await page.click("button:has-text('Schedule and send invitations')");
  await page.waitForURL(/\/admin\/meetings\/[^/?]+\?scheduled=1/);
  ids.ma = new URL(page.url()).pathname.split("/").pop();

  const invite = await waitForMail("asha@alpha.example.test", since, (m) => /^Invitation: Discovery call/.test(m.subject));
  assert.equal(invite.calendar.method, "REQUEST");
  const ics = invite.calendar.content;
  for (const line of ["BEGIN:VCALENDAR", "METHOD:REQUEST", "SEQUENCE:0", "DTSTART:", "mailto:asha@alpha.example.test", "https://meet.google.com/abc-defg-hij"]) assert.ok(ics.replace(/\r\n /g, "").includes(line), `invite has ${line}`);
  const uid = ics.match(/UID:(\S+)/)[1];
  // 11:00 in India is 05:30 UTC.
  assert.match(ics, new RegExp(`DTSTART:${day.replace(/-/g, "")}T053000Z`));
  const [rem] = await sql("SELECT run_at FROM jobs WHERE type = 'meeting.reminder' AND payload->>'meetingId' = $1", [ids.ma]);
  assert.ok(rem, "a reminder is scheduled");

  // Reschedule: same calendar UID, higher SEQUENCE, "Rescheduled" email.
  await page.goto(`${BASE}/admin/meetings/${ids.ma}?tab=edit`);
  await page.fill("#start", "15:00");
  await page.fill("#end", "16:00");
  const since2 = new Date();
  await page.click("button:has-text('Save changes')");
  await page.waitForURL(/saved=1/);
  const moved = await waitForMail("asha@alpha.example.test", since2, (m) => /^Rescheduled: Discovery call/.test(m.subject));
  assert.ok(moved.calendar.content.includes(`UID:${uid}`));
  assert.match(moved.calendar.content, /SEQUENCE:1/);

  // The calendar file reaches the client in the email itself; the download address is the admin's only.
  assert.match(moved.text, /meet\.google\.com\/abc-defg-hij/);
  assert.equal((await agent("203.0.113.20").get(`/api/meetings/${ids.ma}/ics`)).status, 401);
  assert.equal((await admin.get(`/api/meetings/${ids.ma}/ics`)).status, 200);

  await page.goto(`${BASE}/admin/meetings/new?clientId=${ids.b}`);
  await page.fill("#title", "Beta kickoff");
  await page.fill("#date", istDate(5));
  await page.click("label:has-text('Phone call')");
  await page.click("button:has-text('Schedule and send invitations')");
  await page.waitForURL(/scheduled=1/);
  ids.mb = new URL(page.url()).pathname.split("/").pop();
  assert.equal((await mailsFor("asha@alpha.example.test", since2)).filter((m) => /Beta kickoff/.test(m.subject)).length, 0, "Beta's meeting never reaches Alpha");

  // Cancelling sends a calendar cancellation.
  const since3 = new Date();
  await page.click("button:has-text('Cancel meeting')");
  await page.fill("#reason", "We will find a better time.");
  await page.click("button:has-text('Cancel and notify')");
  await page.waitForURL(/cancelled=1/);
  const cancel = await waitForMail("bala@beta.example.test", since3, (m) => /^Cancelled: Beta kickoff/.test(m.subject));
  assert.equal(cancel.calendar.method, "CANCEL");
  assert.match(cancel.calendar.content, /STATUS:CANCELLED/);

  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("meeting notes become a summary PDF the client gets only after review", async () => {
  // The meeting happened: move it into the past.
  await sql("UPDATE meetings SET starts_at = now() - interval '2 hours', ends_at = now() - interval '1 hour' WHERE id = $1", [ids.ma]);
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/meetings/${ids.ma}?tab=notes`);
  await page.waitForSelector("#n-summary", { timeout: 8000 }).catch(async (e) => { await page.screenshot({ path: "test-results/notes-failure.png", fullPage: true }); console.log(await page.locator("main").innerText()); throw e; });
  await page.fill("#n-summary", "We agreed the goals for the new website and the launch window.");
  await page.fill("#n-requirements", "- Five page website\n- Enquiry form with WhatsApp button");
  await page.fill("#n-deliverables", "Homepage design\nResponsive website");
  await page.fill("#n-decisions", "Launch before the end of March");
  await page.fill("#n-actions", "Share brand assets | client | 2027-02-05\nSend proposal | works beyond");
  await page.fill("#n-internalNotes", "Secret margin note");
  await page.click("button:has-text('Complete meeting')");
  await page.waitForURL(/notes=1/);
  assert.ok(await shown(page, "text=Share brand assets"));

  await page.click("button:has-text('Create meeting summary')");
  await page.waitForURL(/\/admin\/documents\/[^/?]+$/);
  ids.da = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=Five page website"));
  assert.ok(await shown(page, "text=Share brand assets"));
  assert.equal(await page.locator("text=Secret margin note").count(), 0, "internal notes never reach documents");
  await pdfReady(page);

  // Not shared yet: nothing reaches the client, and the PDF needs the admin's session.
  const [v1] = await sql("SELECT dv.id, dv.page_count, dv.body, f.sha256 FROM document_versions dv JOIN stored_files f ON f.id = dv.file_id WHERE dv.document_id = $1 AND dv.version = 1", [ids.da]);
  assert.doesNotMatch(v1.body, /Secret margin/);
  assert.equal((await agent("203.0.113.20").get(`/api/documents/${v1.id}/pdf`)).status, 401);

  const since = new Date();
  await page.click("button:has-text('Share with the client')");
  await page.waitForSelector("text=Shared with the client.");
  // The email carries a secure link to this exact PDF.
  const pdfLink = await mailLink("asha@alpha.example.test", since, (m) => /Meeting summary: Discovery call/.test(m.subject));
  const res = await fetch(`${BASE}/api/links/${pdfLink.split("/l/")[1]}/file`, { headers: { "x-forwarded-for": "203.0.113.20" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), v1.sha256, "served bytes match the stored fingerprint");
  if (process.env.SCREENSHOTS) { const fs = await import("node:fs/promises"); await fs.mkdir("test-results", { recursive: true }); await fs.writeFile("test-results/meeting-summary.pdf", bytes); }
  const pdf = await PDFDocument.load(bytes);
  assert.equal(pdf.getTitle(), "Meeting summary: Discovery call");
  assert.equal(pdf.getPageCount(), v1.page_count);

  // A new version stays internal until shared; the client keeps getting the shared one.
  await page.goto(`${BASE}/admin/documents/${ids.da}?tab=edit`);
  const body = await page.inputValue("#body");
  await page.fill("#body", body.replace("## Next steps", "## Next steps\n\nWe will send the proposal by Friday."));
  await page.click("button:has-text('Save as new version')");
  await page.waitForURL(/saved=1/);
  await pdfReady(page, 45_000, 2);
  const [v2] = await sql("SELECT id FROM document_versions WHERE document_id = $1 AND version = 2", [ids.da]);
  assert.equal((await fetch(`${BASE}/api/links/${pdfLink.split("/l/")[1]}/file`, { headers: { "x-forwarded-for": "203.0.113.20" } })).status, 200, "the shared version's link keeps working");
  assert.equal((await admin.get(`/api/documents/${v2.id}/pdf`)).status, 200);

  // Issued records cannot be changed underneath: versions, template versions and file bytes are immutable.
  await assert.rejects(sql("UPDATE document_versions SET body = 'x' WHERE id = $1", [v1.id]), /immutable/);
  await assert.rejects(sql("DELETE FROM document_versions WHERE id = $1", [v1.id]), /cannot be deleted/);
  await assert.rejects(sql("UPDATE document_template_versions SET body = 'x'"), /immutable/);
  await assert.rejects(sql("UPDATE file_blobs SET bytes = 'x'"), /immutable/);
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("templates version safely, and PDFs handle long, incomplete and hostile content", async () => {
  const { ctx, page, errors } = await adminPage();
  // A long custom template: 150 table rows, long names, international text and markup that must stay text.
  const rows = Array.from({ length: 150 }, (_, i) => `| Item ${i + 1} with a deliberately long description that wraps across the cell | ₹${(i + 1) * 1250} |`).join("\n");
  const body = `# Long test\n\nDear {{client.name}}, café, naïve, Zürich, São Paulo, ₹ and € prices.\n\n<script>alert(1)</script> <img src="http://127.0.0.1:9/probe">\n\n## Missing data\n\n{{project.name}}\n\n## Items\n\n| Item | Price |\n| --- | --- |\n${rows}\n\n[[page-break]]\n\n## Afterword\n\n${"A very long sentence that keeps going without a break ".repeat(40)}${"x".repeat(300)}`;
  await page.goto(`${BASE}/admin/templates/new`);
  await page.fill("#name", "Long test template");
  await page.fill("#body", body);
  await page.click("button:has-text('Create template')");
  await page.waitForURL(/\/admin\/templates\/[^/?]+\?created=1/);
  const tplId = new URL(page.url()).pathname.split("/").pop();
  assert.equal(await page.locator(".doc-prose script, .doc-prose img").count(), 0, "markup is never rendered");
  assert.ok(await shown(page, "text=<script>alert(1)</script>"));

  // Make a document from version 1, then change the template: the document keeps version 1 wording.
  await page.goto(`${BASE}/admin/documents/new?clientId=${ids.a}`);
  await page.selectOption("#templateId", tplId);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  ids.dl = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=Some details were not on record"));
  await pdfReady(page, 60_000);

  await page.goto(`${BASE}/admin/templates/${tplId}?tab=edit`);
  await page.fill("#body", body.replace("Long test", "Long test, revised"));
  await page.fill("#changeNote", "Retitled");
  await page.click("button:has-text('Save as new version')");
  await page.waitForURL(/saved=1/);
  assert.ok(await shown(page, "text=used by 1 document"));
  const [doc] = await sql("SELECT dv.body, dv.page_count, tv.version FROM document_versions dv JOIN document_template_versions tv ON tv.id = dv.template_version_id WHERE dv.document_id = $1", [ids.dl]);
  assert.equal(doc.version, 1);
  assert.doesNotMatch(doc.body, /revised/);
  assert.ok(doc.page_count >= 4, `long document spans pages (got ${doc.page_count})`);

  const [v] = await sql("SELECT id FROM document_versions WHERE document_id = $1", [ids.dl]);
  const res = await fetch(`${BASE}/api/documents/${v.id}/pdf`, { headers: { cookie: admin.cookieHeader(), "x-forwarded-for": "203.0.113.1" } });
  const longBytes = new Uint8Array(await res.arrayBuffer());
  if (process.env.SCREENSHOTS) { const fs = await import("node:fs/promises"); await fs.writeFile("test-results/long-document.pdf", longBytes); }
  const pdf = await PDFDocument.load(longBytes);
  assert.equal(pdf.getPageCount(), doc.page_count);
  for (const p of pdf.getPages()) { const { width, height } = p.getSize(); assert.ok(Math.abs(width - 595.3) < 1 && Math.abs(height - 841.9) < 1, "A4 pages"); }

  // A short document from the welcome template, for a client with no project.
  await page.goto(`${BASE}/admin/documents/new?clientId=${ids.b}`);
  await page.selectOption("#templateId", { label: "Client welcome: Client welcome" });
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  await pdfReady(page);
  const [short] = await sql("SELECT dv.page_count, dv.body FROM documents d JOIN document_versions dv ON dv.document_id = d.id WHERE d.id = $1", [new URL(page.url()).pathname.split("/").pop()]);
  if (process.env.SCREENSHOTS) {
    const [sv] = await sql("SELECT id FROM document_versions WHERE document_id = $1", [new URL(page.url()).pathname.split("/").pop()]);
    const r = await fetch(`${BASE}/api/documents/${sv.id}/pdf`, { headers: { cookie: admin.cookieHeader(), "x-forwarded-for": "203.0.113.1" } });
    const fs = await import("node:fs/promises"); await fs.writeFile("test-results/welcome.pdf", new Uint8Array(await r.arrayBuffer()));
  }
  assert.equal(short.page_count, 1);
  assert.match(short.body, /Beta Test Foods/);

  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

/* ─── Phase 4: proposals and quotations ──────────────────────────────────── */

const confirmDialogs = (page) => page.on("dialog", (d) => d.accept());
const rejects = async (q, params, re) => { await assert.rejects(sql(q, params), re); };

test("GST is only charged after the registration is recorded in settings", async () => {
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/settings`);
  assert.ok(await shown(page, "text=No tax is added to documents"));
  await page.check("input[name=taxRegistered]");
  await page.fill("#gstin", "12345");
  await page.click("button:has-text('Save settings')");
  await page.waitForSelector("text=Enter a valid 15 character GSTIN.");
  assert.ok(await page.isChecked("input[name=taxRegistered]"), "the form keeps what was typed");
  await page.fill("#gstin", "36ABCDE1234F1Z5");
  await page.fill("#state", "Telangana");
  await page.fill("#taxRate", "18");
  await page.fill("#defaultPaymentTerms", "Invoices are due within 7 days.");
  await page.click("button:has-text('Save settings')");
  await page.waitForSelector("text=Settings saved.");
  const [p] = await sql("SELECT tax_registered, default_tax_rate_bps, gstin FROM business_profile");
  assert.deepEqual([p.tax_registered, p.default_tax_rate_bps, p.gstin], [true, 1800, "36ABCDE1234F1Z5"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("quotations are priced on the server, sent as frozen versions and accepted exactly once", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/offers/new?kind=QUOTATION&clientId=${ids.a}`);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/offers\/[^/?]+\?tab=edit&created=1/);
  ids.qa = new URL(page.url()).pathname.split("/").pop();
  const [{ reference }] = await sql("SELECT reference FROM offers WHERE id = $1", [ids.qa]);
  assert.match(reference, /^WB-Q-\d+/);

  // A catalogue package is copied in by value, then a custom line with awkward numbers.
  await page.selectOption("#add-package", { label: "Starter website · ₹25,000" });
  assert.equal(await page.inputValue("#item-unit-0"), "25000");
  await page.click("button:has-text('Add a line')");
  await page.fill("#item-name-1", "Extra page");
  await page.fill("#item-qty-1", "1.5");
  await page.fill("#item-unit-1", "1333.33");
  await page.fill("#item-disc-1", "10");
  await page.click("button:has-text('Add a line')");
  await page.fill("#item-name-2", "Logo refresh");
  await page.fill("#item-unit-2", "8000");
  await page.click("li:has(#item-name-2) >> text=Optional extra");
  await page.fill("#discount", "500");
  await page.fill("#schedule", "Advance | 40");
  await page.fill("#internalNotes", "Margin note for the team only");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=adds up to 40%. It must be 100%", { timeout: 8000 }).catch(async (e) => { await page.screenshot({ path: "test-results/offer-failure.png", fullPage: true }); throw e; });
  await page.fill("#schedule", "Advance | 50\nOn launch | 50");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  assert.equal(await page.locator("input[name*=total i]").count(), 0, "the browser never submits totals");

  // 25,000 + (1,333.33 × 1.5 = 1,999.995 → 2,000.00, less 10%) − 500 = 26,300; GST 18% = 4,734; total 31,034.
  await page.goto(`${BASE}/admin/offers/${ids.qa}`);
  const preview = await page.textContent("main");
  for (const s of ["₹25,000", "₹1,800", "minus ₹500", "₹31,034", "Optional extras", "Logo refresh", "Advance", "₹15,517"]) assert.ok(preview.includes(s), `preview shows ${s}`);
  const since = new Date();
  await page.click("button:has-text('Send quotation')");
  await page.waitForSelector("text=Sent. The client has been emailed a secure link.");
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => m.subject.includes(reference));
  assert.match(mail.subject, /^Quotation: /);
  const quoteLink = mail.text.match(LINK_RE)?.[0];
  assert.ok(quoteLink, "the quotation email carries the client's own secure link");
  let [v1] = await sql("SELECT status, one_time_total_minor::text AS total, content_hash, snapshot FROM offer_versions WHERE offer_id = $1 AND version = 1", [ids.qa]);
  assert.equal(v1.total, "3103400", "total stored in paise, computed on the server");
  const tax = v1.snapshot.oneTime.tax.reduce((a, t) => a + Number(t.amountMinor), 0);
  assert.equal(tax, 473400);
  assert.ok(!JSON.stringify(v1.snapshot).includes("Margin note"), "internal notes never enter what is sent");

  // What was sent cannot be changed, even directly in the database.
  await rejects("UPDATE offer_versions SET snapshot = '{}' WHERE offer_id = $1", [ids.qa], /immutable/);
  await rejects("UPDATE offer_versions SET one_time_total_minor = 1 WHERE offer_id = $1", [ids.qa], /immutable/);
  await rejects("DELETE FROM offer_versions WHERE offer_id = $1", [ids.qa], /cannot be deleted/);

  // The client opens the link (marking it viewed) and keeps that tab open.
  const c = await linkPage();
  await c.page.goto(quoteLink);
  const seen = await c.page.textContent("main");
  for (const s of ["₹31,034", "Starter website", "Version 1".toLowerCase()]) assert.ok(seen.toLowerCase().includes(s.toLowerCase()), `client sees ${s}`);
  assert.ok(!seen.includes("Margin note"));
  [v1] = await sql("SELECT status, viewed_at FROM offer_versions WHERE offer_id = $1 AND version = 1", [ids.qa]);
  assert.equal(v1.status, "VIEWED");

  // We revise it: no overall discount. Version 1 is replaced.
  await page.goto(`${BASE}/admin/offers/${ids.qa}?tab=edit`);
  await page.fill("#discount", "");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  await page.click("button:has-text('Send version 2')");
  await page.waitForSelector("text=Sent. The client has been emailed a secure link.");
  const rows = await sql("SELECT version, status, one_time_total_minor::text AS total FROM offer_versions WHERE offer_id = $1 ORDER BY version", [ids.qa]);
  assert.deepEqual(rows.map((r) => [r.version, r.status, r.total]), [[1, "SUPERSEDED", "3103400"], [2, "SENT", "3162400"]]);

  // Accepting from the stale tab is refused: they must accept what they actually see.
  await c.page.click("button:text-is('Accept')");
  await c.page.click("button:has-text('Accept quotation')");
  await c.page.waitForSelector("text=Confirm that you accept on behalf of your company.");
  await c.page.check("input[name=consent]");
  await c.page.fill("#designation", "Founder");
  await c.page.click("button:has-text('Accept quotation')");
  await c.page.waitForSelector("text=A newer version has been sent.");
  await c.page.reload();
  assert.ok((await c.page.textContent("main")).includes("₹31,624"));
  const adminSince = new Date();
  await c.page.click("button:text-is('Accept')");
  await c.page.check("input[name=consent]");
  await c.page.click("button:has-text('Accept quotation')");
  await c.page.waitForSelector("text=Your acceptance is recorded");
  const [acc] = await sql("SELECT o.status, o.accepted_version_id = v.id AS same, v.response FROM offers o JOIN offer_versions v ON v.offer_id = o.id AND v.version = 2 WHERE o.id = $1", [ids.qa]);
  assert.equal(acc.status, "ACCEPTED");
  assert.ok(acc.same);
  assert.equal(acc.response.fullName, "Asha Alpha");
  assert.equal(acc.response.consent, "I accept this on behalf of my company.");
  assert.match(acc.response.contentHash, /^[0-9a-f]{64}$/);
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, adminSince, (m) => m.subject.includes(`accepted ${reference}`));
  // A second answer, or changing the agreed record, is impossible.
  await c.page.reload();
  assert.equal(await c.page.locator("button:text-is('Accept')").count(), 0);
  assert.ok(await shown(c.page, "text=Accepted by Asha Alpha"));
  await rejects("UPDATE offer_versions SET status = 'REJECTED' WHERE offer_id = $1 AND version = 2", [ids.qa], /cannot change status/);
  await rejects("UPDATE offers SET status = 'DRAFT' WHERE id = $1", [ids.qa], /cannot change status/);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();

  // The PDFs: one per version, and the client's link opens only the current one.
  await page.goto(`${BASE}/admin/offers/${ids.qa}`);
  assert.equal(await page.locator("a:has-text('Edit')").count(), 0, "an accepted quotation cannot be edited");
  await pdfReady(page, 60_000, 2);
  const dv = await sql("SELECT v.version, v.document_version_id AS id, dv.file_id FROM offer_versions v JOIN document_versions dv ON dv.id = v.document_version_id WHERE v.offer_id = $1 ORDER BY v.version", [ids.qa]);
  const pdf = await fetch(`${BASE}/api/documents/${dv[1].id}/pdf`, { headers: { cookie: admin.cookieHeader(), "x-forwarded-for": "203.0.113.1" } });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-disposition"), new RegExp(`${reference}-v2\\.pdf`));
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pdf.headers.get("x-content-sha256"), createHash("sha256").update(bytes).digest("hex"));
  const doc = await PDFDocument.load(bytes);
  assert.match(doc.getTitle() ?? "", /Quotation for Alpha Test Studio/);
  const qt = quoteLink.split("/l/")[1];
  assert.equal((await agent("203.0.113.20").get(`/api/links/${qt}/files/${dv[1].file_id}`)).status, 200, "the current PDF opens from the link");
  assert.equal((await agent("203.0.113.20").get(`/api/links/${qt}/files/${dv[0].file_id}`)).status, 404, "a replaced version is not served to the client");
  assert.equal((await agent("203.0.113.20").get(`/api/documents/${dv[1].id}/pdf`)).status, 401, "the document address itself needs the admin");
  if (process.env.SCREENSHOTS) { const fs = await import("node:fs/promises"); await fs.writeFile("test-results/quotation.pdf", bytes); }

  // Turning it into project scope happens once, with the agreed budget.
  await page.click("button:has-text('Turn into project scope')");
  await page.waitForURL(/\/admin\/projects\/[^/?]+$/);
  const [proj] = await sql("SELECT p.budget_minor::text AS budget, o.converted_at FROM offers o JOIN projects p ON p.id = o.project_id WHERE o.id = $1", [ids.qa]);
  assert.equal(proj.budget, "3162400");
  assert.ok(proj.converted_at);
  await page.goto(`${BASE}/admin/offers/${ids.qa}`);
  assert.equal(await page.locator("button:has-text('Turn into project scope')").count(), 0);

  // Changes after acceptance start a new linked draft; the accepted one stays as it was.
  await page.click("button:has-text('Duplicate')");
  await page.waitForURL(/created=1/);
  ids.qa2 = new URL(page.url()).pathname.split("/").pop();
  const [dup] = await sql("SELECT title, parent_offer_id, status, (SELECT count(*)::int FROM offer_items WHERE offer_id = $1) AS items FROM offers WHERE id = $1", [ids.qa2]);
  assert.match(dup.title, new RegExp(`^Change to ${reference}`));
  assert.equal(dup.parent_offer_id, ids.qa);
  assert.equal(dup.items, 3);
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("proposals carry narrative scope, take client questions, expire, and stay private to their client", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/offers/new?kind=PROPOSAL&clientId=${ids.a}`);
  await page.fill("#title", "Website redesign proposal");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  ids.pr = new URL(page.url()).pathname.split("/").pop();
  await page.click("button:has-text('Save draft')"); // nothing written yet: saving is fine, sending is not
  await page.waitForSelector("text=Draft saved.");
  await page.goto(`${BASE}/admin/offers/${ids.pr}`);
  await page.click("button:has-text('Send proposal')");
  await page.waitForSelector("text=Write at least one section before sending.");
  await page.goto(`${BASE}/admin/offers/${ids.pr}?tab=edit`);
  await page.fill("#section_overview", "A faster, clearer website for Alpha.");
  await page.fill("#section_deliverables", "- Homepage\n- Five inner pages\n- <script>alert(1)</script>");
  await page.fill("#item-name-0", "Design and build");
  await page.fill("#item-unit-0", "60000");
  await page.fill("#validUntil", istDate(10));
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  await page.goto(`${BASE}/admin/offers/${ids.pr}`);
  const prSince = new Date();
  await page.click("button:has-text('Send proposal')");
  await page.waitForSelector("text=Sent. The client has been emailed a secure link.");

  const c = await linkPage();
  await c.page.goto(await mailLink("asha@alpha.example.test", prSince, (m) => /^Proposal: /.test(m.subject)));
  for (const s of ["Website redesign proposal", "Project overview", "A faster, clearer website", "Five inner pages", "<script>alert(1)</script>"]) assert.ok(await shown(c.page, `text=${s}`), `client sees ${s}`);
  assert.equal(await c.page.locator("main script").count(), 0, "hostile text is shown, never run");
  await c.page.fill("#fb", "Could you add a blog section?");
  await c.page.click("button:has-text('Send to Works Beyond')");
  await c.page.waitForSelector("text=Sent. We will reply on WhatsApp or email");
  assert.match((await admin.get("/admin/notifications")).text, /Alpha Test Studio commented on WB-PR-/);
  await page.reload();
  assert.ok(await shown(page, "text=Could you add a blog section?"));
  await page.fill("#reply", "Yes, we will add it in the next version.");
  await page.click("button:has-text('Post reply')");
  await page.waitForSelector("text=Reply posted.");
  await c.page.reload();
  assert.ok(await shown(c.page, "text=Yes, we will add it in the next version."));

  // Past its validity date it expires on the next tick and can no longer be accepted.
  await sql("ALTER TABLE offer_versions DISABLE TRIGGER offer_versions_guard");
  await sql("UPDATE offer_versions SET valid_until = current_date - 1 WHERE offer_id = $1", [ids.pr]);
  await sql("ALTER TABLE offer_versions ENABLE TRIGGER offer_versions_guard");
  const t = (await tick()).json;
  assert.ok(t.expiredOffers >= 1);
  const [ex] = await sql("SELECT o.status, v.status AS vstatus FROM offers o JOIN offer_versions v ON v.offer_id = o.id WHERE o.id = $1", [ids.pr]);
  assert.deepEqual([ex.status, ex.vstatus], ["EXPIRED", "EXPIRED"]);
  await c.page.reload();
  assert.ok(await shown(c.page, "text=passed its validity date"));
  assert.equal(await c.page.locator("button:text-is('Accept')").count(), 0);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();

  // Another company's quotation is invisible to Alpha, even with the exact id.
  await page.goto(`${BASE}/admin/offers/new?kind=QUOTATION&clientId=${ids.b}`);
  await page.fill("#title", "Beta menu app");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  ids.qb = new URL(page.url()).pathname.split("/").pop();
  await page.fill("#item-name-0", "App build");
  await page.fill("#item-unit-0", "90000");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  await page.goto(`${BASE}/admin/offers/${ids.qb}`);
  // Beta's quotation goes to Beta's contacts only.
  const qbSince = new Date();
  await page.click("button:has-text('Send quotation')");
  await page.waitForSelector("text=Sent. The client has been emailed a secure link.");
  await waitForMail("bala@beta.example.test", qbSince, (m) => /^Quotation: /.test(m.subject));
  assert.equal((await mailsFor("asha@alpha.example.test", qbSince)).filter((m) => /Beta menu app/.test(m.subject + m.text)).length, 0, "Alpha never hears of Beta's quotation");
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

/* ─── Phase 5: electronic signatures ─────────────────────────────────────── */

async function sharedWelcomeDoc(page, clientId) {
  await page.goto(`${BASE}/admin/documents/new?clientId=${clientId}`);
  await page.selectOption("#templateId", { label: "Client welcome: Client welcome" });
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  const id = new URL(page.url()).pathname.split("/").pop();
  await pdfReady(page, 60_000);
  await page.click("button:has-text('Share with the client')");
  await page.waitForSelector("text=Shared with the client.");
  return id;
}
async function signedPdfReady(requestId, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const [r] = await sql("SELECT pdf_status, pdf_error FROM signature_requests WHERE id = $1", [requestId]);
    if (r.pdf_status === "READY") return;
    if (r.pdf_status === "FAILED") throw new Error(`signed PDF failed: ${r.pdf_error}`);
    await tick();
    await new Promise((res) => setTimeout(res, 1000));
  }
  throw new Error("signed PDF was not ready in time");
}
async function drawOn(page, selector) {
  const box = await page.locator(selector).boundingBox();
  const at = (fx, fy) => [box.x + box.width * fx, box.y + box.height * fy];
  for (const stroke of [[[0.1, 0.6], [0.2, 0.3], [0.3, 0.65], [0.4, 0.35], [0.5, 0.6]], [[0.55, 0.55], [0.7, 0.3], [0.85, 0.62]]]) {
    await page.mouse.move(...at(...stroke[0]));
    await page.mouse.down();
    for (const p of stroke.slice(1)) await page.mouse.move(...at(...p), { steps: 8 });
    await page.mouse.up();
  }
}

test("agreements are signed with drawn and typed signatures, then sealed into a verifiable PDF", async () => {
  const { ctx, page, errors } = await adminPage();
  ids.sdoc = await sharedWelcomeDoc(page, ids.a);
  await page.click("a:has-text('Request signatures')");
  await page.waitForURL(/\/admin\/signatures\/new/);
  assert.ok(await page.isChecked("input[name=contactIds]"), "the primary contact signs by default");
  await page.check("input[name=askEffectiveDate]");
  const since = new Date();
  await page.click("button:has-text('Send for signature')");
  await page.waitForURL(/\/admin\/signatures\/[^/?]+\?sent=1/);
  ids.sr = new URL(page.url()).pathname.split("/").pop();
  const ask = await waitForMail("asha@alpha.example.test", since, (m) => /^Please sign: /.test(m.subject));
  const signLink = ask.text.match(LINK_RE)?.[0];
  assert.ok(signLink, "the request carries the signer's own secure link");
  const [req] = await sql("SELECT r.reference, r.document_sha256, f.sha256, r.verification_code FROM signature_requests r JOIN document_versions v ON v.id = r.document_version_id JOIN stored_files f ON f.id = v.file_id WHERE r.id = $1", [ids.sr]);
  assert.equal(req.document_sha256, req.sha256, "the exact PDF is fixed when sent");

  // While out for signature, the document cannot change.
  await rejects("INSERT INTO document_versions (id, document_id, version, body, data) VALUES ('x1', $1, 9, 'changed', '{}')", [ids.sdoc], /out for signature or signed/);
  await page.goto(`${BASE}/admin/documents/${ids.sdoc}`);
  assert.ok(await shown(page, "text=Locked while out for signature or signed."));

  // The client signs by drawing, after a wrong code and the right one.
  const c = await linkPage();
  await c.page.goto(signLink);
  assert.ok(await shown(c.page, "text=How we work together"), "the full document is shown for review");
  const doc = await c.page.textContent("main");
  assert.ok(doc.includes("Secure links") && !/client portal|Sign in/i.test(doc), "the welcome describes links and WhatsApp, not a portal");
  await c.page.fill("#legalName", "आशा अल्फा");
  assert.ok(await shown(c.page, "text=Typed signatures support Latin letters only"));
  await c.page.fill("#legalName", "Asha Alpha");
  await c.page.click("button[role=tab]:has-text('Draw')");
  await drawOn(c.page, "canvas.sig-pad");
  await c.page.click("button:has-text('Undo')");
  await c.page.click("button:has-text('Redo')");
  await c.page.fill("#effectiveDate", istDate(7));
  await c.page.click("button:has-text('Continue to sign')");
  await c.page.waitForSelector("text=Tick the box to agree to sign electronically.");
  await c.page.check("label:has-text('I agree to sign') input[type=checkbox]");
  const codeSince = new Date();
  await c.page.click("button:has-text('Continue to sign')");
  await c.page.waitForSelector("#code");
  const codeMail = await waitForMail("asha@alpha.example.test", codeSince, (m) => /is your signing code$/.test(m.subject));
  const code = codeMail.subject.slice(0, 6);
  await c.page.fill("#code", code === "000000" ? "111111" : "000000");
  await c.page.click("button:has-text('Sign client welcome')");
  await c.page.waitForSelector("text=That code is not right.");
  await c.page.fill("#code", code);
  await c.page.click("button:has-text('Sign client welcome')");
  await c.page.waitForSelector("h2:has-text('You have signed')");
  const [rec] = await sql("SELECT r.method, r.legal_name, r.effective_date::text AS eff, r.email_verified_at, r.document_sha256, r.signed_at, jsonb_array_length(r.strokes) AS strokes FROM signature_records r JOIN signatories s ON s.id = r.signatory_id WHERE s.request_id = $1", [ids.sr]);
  assert.equal(rec.method, "DRAWN");
  assert.equal(rec.strokes, 2, "undo then redo keeps both strokes");
  assert.equal(rec.eff, istDate(7), "the chosen effective date is kept apart from the signing time");
  assert.ok(rec.email_verified_at);
  assert.equal(rec.document_sha256, req.sha256);
  const [{ used }] = await sql("SELECT count(*)::int AS used FROM signing_challenges ch JOIN signatories s ON s.id = ch.signatory_id WHERE s.request_id = $1 AND ch.used_at IS NOT NULL", [ids.sr]);
  assert.equal(used, 1, "the signing step was consumed once");

  // Evidence cannot be changed, and the signing time always comes from the database clock.
  await rejects("UPDATE signature_records SET legal_name = 'Someone else'", [], /cannot be changed/);
  await rejects("DELETE FROM signature_records", [], /cannot be changed/);
  const raw = db(); await raw.connect();
  try {
    await raw.query("BEGIN");
    const [{ id: wbs }] = (await raw.query("SELECT id FROM signatories WHERE request_id = $1 AND kind = 'WORKS_BEYOND'", [ids.sr])).rows;
    const { rows: [fake] } = await raw.query("INSERT INTO signature_records (id, signatory_id, method, legal_name, typed_style, consent_text, consent_version, verified_email, document_sha256, signed_at) VALUES ('fake', $1, 'TYPED', 'X', 'allison', 'c', 'v', 'e', $2, '2001-01-01') RETURNING signed_at", [wbs, req.sha256]);
    assert.ok(new Date(fake.signed_at).getFullYear() >= 2026, "a backdated signing time is replaced by the server time");
  } finally { await raw.query("ROLLBACK"); await raw.end(); }
  await c.page.reload();
  assert.ok(await shown(c.page, "text=You have signed"));
  assert.equal(await c.page.locator("button:has-text('Continue to sign')").count(), 0, "no second signature");

  // Works Beyond countersigns with a typed signature, in the admin panel.
  await page.goto(`${BASE}/admin/signatures/${ids.sr}`);
  assert.ok(await shown(page, "text=Countersign for Works Beyond"));
  assert.equal(await page.locator("#effectiveDate").count(), 0, "the effective date is the client's to choose");
  await page.click("label:has-text('Formal')");
  await page.check("label:has-text('I agree to sign') input[type=checkbox]");
  await page.click("button:has-text('Continue to sign')");
  await page.click("button:has-text('Sign client welcome')");
  await page.waitForSelector("text=Countersign for Works Beyond", { state: "detached" });
  await signedPdfReady(ids.sr);
  await page.reload();
  assert.ok(await shown(page, "text=Download signed PDF"));
  assert.equal(await page.locator("text=2 of 2 signed").count(), 1);

  // The sealed PDF: original pages stamped, plus the certificate, with a matching fingerprint.
  const res = await fetch(`${BASE}/api/signatures/${ids.sr}/pdf`, { headers: { cookie: admin.cookieHeader(), "x-forwarded-for": "203.0.113.1" } });
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  const [done] = await sql("SELECT signed_sha256, status FROM signature_requests WHERE id = $1", [ids.sr]);
  assert.equal(done.status, "COMPLETED");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), done.signed_sha256);
  const signed = await PDFDocument.load(bytes);
  assert.ok(signed.getPageCount() >= 2, "original page plus the certificate");
  assert.match(signed.getTitle() ?? "", /\(signed\)$/);
  if (process.env.SCREENSHOTS) { const fs = await import("node:fs/promises"); await fs.writeFile("test-results/signed.pdf", bytes); }
  // The client's copy comes by its own link to the sealed file.
  const signedLink = await mailLink("asha@alpha.example.test", since, (m) => /^Signed: /.test(m.subject));
  const copy = await fetch(`${BASE}/api/links/${signedLink.split("/l/")[1]}/file`, { headers: { "x-forwarded-for": "203.0.113.20" } });
  assert.equal(copy.status, 200);
  assert.equal(createHash("sha256").update(Buffer.from(await copy.arrayBuffer())).digest("hex"), done.signed_sha256, "the client gets exactly the sealed PDF");
  await rejects("UPDATE signature_requests SET status = 'CANCELLED' WHERE id = $1", [ids.sr], /cannot change status/);
  await rejects("UPDATE signature_requests SET signed_sha256 = repeat('a', 64) WHERE id = $1", [ids.sr], /cannot be replaced/);

  // Anyone can verify, but sees no names, company or contents.
  const anon = agent("203.0.113.77");
  const v = await anon.get(`/verify/${req.verification_code}`);
  assert.equal(v.status, 200);
  assert.match(v.text, /genuine signed record/);
  assert.ok(v.text.includes(done.signed_sha256));
  for (const secret of ["Asha", "Alpha Test Studio", "asha@", "How we work together"]) assert.ok(!v.text.includes(secret), `verification hides ${secret}`);
  assert.match((await anon.get("/verify/AAAAAAAAAAAAAAAAAAAA")).text, /No signed record found/);
  assert.equal((await anon.get(`/api/signatures/${ids.sr}/pdf`)).status, 401);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("declining stops a request, and uploaded signatures are cleaned and checked", async () => {
  const { ctx, page, errors } = await adminPage();
  const doc = await sharedWelcomeDoc(page, ids.a);
  const request = async (opts = {}) => {
    await page.goto(`${BASE}/admin/signatures/new?documentId=${doc}`);
    await page.uncheck("input[name=includeWorksBeyond]");
    if (opts.noCode) await page.uncheck("input[name=requireEmailCode]");
    const at = new Date();
    await page.click("button:has-text('Send for signature')");
    await page.waitForURL(/sent=1/);
    const id = new URL(page.url()).pathname.split("/").pop();
    links[id] = await mailLink("asha@alpha.example.test", at, (m) => /^Please sign: /.test(m.subject));
    return id;
  };
  const links = {};
  const first = await request();
  const c = await linkPage();
  await c.page.goto(links[first]);
  await c.page.click("button:has-text('I cannot sign this')");
  await c.page.fill("#reason", "Our legal name is spelled differently.");
  const since = new Date();
  await c.page.click("button:has-text('Decline to sign')");
  await c.page.waitForSelector("text=You declined to sign this.");
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, since, (m) => /declined to sign/.test(m.subject));
  const [d1] = await sql("SELECT status FROM signature_requests WHERE id = $1", [first]);
  assert.equal(d1.status, "DECLINED");

  // A declined request no longer locks the document, so a fresh request can go out.
  ids.sr2 = await request({ noCode: true });
  await c.page.goto(links[ids.sr2]);
  await c.page.click("button[role=tab]:has-text('Upload')");
  await c.page.setInputFiles("#sig-file", { name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really an image at all, just text") });
  await c.page.waitForSelector("text=That file is not a PNG or JPEG image.");
  // A real photo of a signature: dark ink on an off white page, as a JPEG.
  const maker = await browser.newPage();
  const jpeg = await maker.evaluate(() => {
    const cv = document.createElement("canvas"); cv.width = 900; cv.height = 500;
    const x = cv.getContext("2d"); x.fillStyle = "#f6f4ef"; x.fillRect(0, 0, 900, 500);
    x.strokeStyle = "#1a1f4a"; x.lineWidth = 7; x.lineCap = "round"; x.beginPath();
    x.moveTo(150, 300); x.bezierCurveTo(220, 120, 300, 380, 380, 220); x.bezierCurveTo(450, 100, 520, 360, 600, 240); x.lineTo(760, 260); x.stroke();
    return cv.toDataURL("image/jpeg", 0.92);
  });
  await maker.close();
  await c.page.setInputFiles("#sig-file", { name: "signature.jpg", mimeType: "image/jpeg", buffer: Buffer.from(jpeg.split(",")[1], "base64") });
  await c.page.waitForSelector("img[alt='Preview of your uploaded signature']");
  await c.page.check("label:has-text('I agree to sign') input[type=checkbox]");
  await c.page.click("button:has-text('Continue to sign')");
  await c.page.waitForSelector("text=Ready. Your signature will be applied");
  await c.page.click("button:has-text('Sign client welcome')");
  await c.page.waitForSelector("h2:has-text('Signed by everyone')");
  const [img] = await sql("SELECT f.content_type, f.size_bytes, r.method, r.email_verified_at FROM signature_records r JOIN signatories s ON s.id = r.signatory_id JOIN stored_files f ON f.id = r.image_file_id WHERE s.request_id = $1", [ids.sr2]);
  assert.equal(img.method, "UPLOADED");
  assert.equal(img.content_type, "image/png", "re-encoded as a clean PNG");
  assert.ok(img.size_bytes < 700 * 1024);
  assert.equal(img.email_verified_at, null, "no email code was required for this request");
  await signedPdfReady(ids.sr2);
  if (process.env.SCREENSHOTS) {
    const r = await fetch(`${BASE}/api/signatures/${ids.sr2}/pdf`, { headers: { cookie: admin.cookieHeader(), "x-forwarded-for": "203.0.113.1" } });
    const fs = await import("node:fs/promises"); await fs.writeFile("test-results/signed-upload.pdf", Buffer.from(await r.arrayBuffer()));
  }
  // The evidence view shows the stored image only to the admin.
  await page.goto(`${BASE}/admin/signatures/${ids.sr2}`);
  const src = await page.getAttribute("img[alt='Signature of Asha Alpha']", "src");
  assert.equal((await agent().get(src)).status, 401);
  assert.equal((await admin.get(src)).status, 200);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

/* ─── Phase 6: invoices and payments ─────────────────────────────────────── */

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const proofFile = (name = "upi.png") => ({ name, mimeType: "image/png", buffer: PNG });
async function invoicePdfs(rows, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    const r = await sql(`SELECT dv.id, dv.pdf_status FROM document_versions dv WHERE dv.document_id = ANY($1)`, [rows]);
    if (r.length === rows.length && r.every((x) => x.pdf_status === "READY")) return r.map((x) => x.id);
    if (r.some((x) => x.pdf_status === "FAILED")) throw new Error("a billing PDF failed");
    await tick();
    await new Promise((res) => setTimeout(res, 1200));
  }
  throw new Error("billing PDFs not ready in time");
}

test("invoices are numbered only when issued, frozen, and counted as paid only after the owner checks the bank", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);

  // Payment details shown to clients. Only a made up UPI ID; no bank account is typed in tests.
  await page.goto(`${BASE}/admin/settings`);
  assert.ok(await shown(page, "text=Test keys"), "test keys are recognised as test mode");
  await page.fill("#upiId", "not a upi");
  await page.click("button:has-text('Save payment settings')");
  await page.waitForSelector("text=Enter a UPI ID like name@bank.");
  await page.fill("#upiId", "worksbeyond.test@testbank");
  await page.fill("#paymentInstructions", "Quote the invoice number with every payment.");
  await page.check("input[name=razorpayEnabled]");
  await page.click("button:has-text('Save payment settings')");
  await page.waitForSelector("text=Payment settings saved.");
  const [bp] = await sql("SELECT upi_id, razorpay_enabled FROM business_profile");
  assert.deepEqual([bp.upi_id, bp.razorpay_enabled], ["worksbeyond.test@testbank", true]);

  // The advance from the accepted quotation: 50% of 26,800 plus 18% GST = 15,812.
  await page.goto(`${BASE}/admin/invoices/new?offerId=${ids.qa}`);
  await page.click("label:has-text('Advance (50%)')");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  ids.inv1 = new URL(page.url()).pathname.split("/").pop();
  let [inv] = await sql("SELECT number, status, kind FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.number, inv.status, inv.kind], [null, "DRAFT", "ADVANCE"], "a draft has no number yet");
  assert.equal((await sql("SELECT count(*)::int AS n FROM client_links WHERE purpose = 'INVOICE' AND target_id = $1", [ids.inv1]))[0].n, 0, "no link exists for a draft");
  await page.goto(`${BASE}/admin/invoices/${ids.inv1}?tab=preview`);
  const preview = await page.textContent("main");
  for (const s of ["Tax invoice", "₹13,400", "₹15,812", "worksbeyond.test@testbank"]) assert.ok(preview.includes(s), `preview shows ${s}`);

  const since = new Date();
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  [inv] = await sql("SELECT number, status, total_minor::text AS total, tax_minor::text AS tax, issue_date, content_hash, document_id FROM invoices WHERE id = $1", [ids.inv1]);
  assert.match(inv.number, /^WB\/\d{4}-\d{2}\/0001$/);
  assert.deepEqual([inv.status, inv.total, inv.tax], ["ISSUED", "1581200", "241200"]);
  assert.ok(inv.issue_date && inv.content_hash && inv.document_id);
  ids.inv1Number = inv.number;
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => m.subject.includes(inv.number));
  assert.match(mail.subject, /₹15,812 due/);
  ids.inv1Link = mail.text.match(LINK_RE)?.[0];
  assert.ok(ids.inv1Link, "the invoice email carries a secure link to view and pay");

  // Issued means frozen, even directly in the database.
  await rejects("UPDATE invoices SET total_minor = 1 WHERE id = $1", [ids.inv1], /issued invoice cannot be changed/);
  await rejects("UPDATE invoices SET status = 'DRAFT' WHERE id = $1", [ids.inv1], /cannot go back to draft/);
  await rejects("DELETE FROM invoices WHERE id = $1", [ids.inv1], /issued invoice cannot be deleted/);
  await rejects("UPDATE invoice_items SET unit_minor = 1 WHERE invoice_id = $1", [ids.inv1], /lines of an issued invoice/);
  await rejects("UPDATE invoices SET number = 'WB/2026-27/12' WHERE id = $1", [ids.inv1], /issued invoice cannot be changed/);

  await pdfReady(page);
  const href = await page.getAttribute("a:has-text('Download PDF')", "href");
  const pdf = await admin.get(href);
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-disposition") ?? "", /WB-\d{4}-\d{2}-0001/);

  // The client opens the link, sees both ways to pay, and tells us about a UPI payment.
  const c = await linkPage();
  await c.page.goto(ids.inv1Link);
  const seen = await c.page.textContent("main");
  for (const s of ["₹15,812", "worksbeyond.test@testbank", "Pay ₹15,812 online", "Already paid?"]) assert.ok(seen.includes(s), `client sees ${s}`);
  await c.page.fill("#mp-amount", "5000");
  await c.page.fill("#mp-ref", "UTR4455667788");
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=Upload the payment screenshot or bank advice.");
  assert.equal(await c.page.inputValue("#mp-ref"), "UTR4455667788", "the form keeps what was typed");
  await c.page.setInputFiles("#mp-proof", { name: "fake.png", mimeType: "image/png", buffer: Buffer.from("not really an image") });
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=Upload a PNG or JPEG screenshot, or a PDF.");
  await c.page.setInputFiles("#mp-proof", proofFile());
  await c.page.fill("#mp-amount", "20000");
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=At most");
  await c.page.fill("#mp-amount", "5000");
  await c.page.setInputFiles("#mp-proof", proofFile());
  const adminSince = new Date();
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=We will check our bank records");
  let [p1] = await sql("SELECT id, status, amount_minor::text AS amount, proof_file_id FROM payments WHERE invoice_id = $1", [ids.inv1]);
  [inv] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([p1.status, p1.amount, inv.status, inv.paid], ["SUBMITTED", "500000", "ISSUED", "0"], "a screenshot alone never marks anything paid");
  assert.ok(p1.proof_file_id);
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, adminSince, (m) => m.subject.includes(inv.number ?? ids.inv1Number));

  // The same UTR cannot be reported twice, in any spelling.
  await c.page.reload();
  await c.page.fill("#mp-amount", "5000");
  await c.page.fill("#mp-ref", "utr 4455-667788");
  await c.page.setInputFiles("#mp-proof", proofFile());
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=This transaction reference has already been recorded.");

  // The proof is private: only the admin can open it.
  assert.equal((await agent().get(`/api/payments/${p1.id}/proof`)).status, 401);
  const proof = await admin.get(`/api/payments/${p1.id}/proof`);
  assert.equal(proof.status, 200);
  assert.match(proof.headers.get("content-security-policy") ?? "", /sandbox/);

  // The owner confirms it: balance, status and a numbered receipt follow.
  const receiptSince = new Date();
  await page.goto(`${BASE}/admin/invoices/${ids.inv1}`);
  assert.ok(await shown(page, "text=Reported by the client"));
  await page.click("button:has-text('Confirm received')");
  await page.waitForSelector("text=/Receipt WB-R-0001/");
  [inv] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.status, inv.paid], ["PARTIALLY_PAID", "500000"]);
  const [r1] = await sql("SELECT number, amount_minor::text AS amount, balance_after_minor::text AS balance FROM receipts WHERE payment_id = $1", [p1.id]);
  assert.deepEqual([r1.number, r1.amount, r1.balance], ["WB-R-0001", "500000", "1081200"]);
  await waitForMail("asha@alpha.example.test", receiptSince, (m) => m.subject.startsWith("Payment received: ₹5,000"));
  await rejects("UPDATE payments SET amount_minor = 1 WHERE id = $1", [p1.id], /recorded payment cannot be changed/);
  await rejects("UPDATE payments SET status = 'REJECTED' WHERE id = $1", [p1.id], /reviewed payment cannot change status/);
  await rejects("DELETE FROM payments WHERE id = $1", [p1.id], /Payments cannot be deleted/);
  await rejects("UPDATE receipts SET amount_minor = 1 WHERE payment_id = $1", [p1.id], /cannot be changed/);

  // A second report that the owner cannot find is rejected with a reason the client sees.
  await c.page.goto(ids.inv1Link);
  await c.page.selectOption("#mp-method", "BANK_TRANSFER");
  await c.page.fill("#mp-amount", "1000");
  await c.page.fill("#mp-ref", "NEFT0099887766");
  await c.page.setInputFiles("#mp-proof", proofFile("neft.png"));
  await c.page.click("button:has-text('Tell us about this payment')");
  await c.page.waitForSelector("text=We will check our bank records");
  await page.reload();
  await page.click("button:text-is('Reject')");
  await page.click("button:has-text('Reject and tell the client')");
  await page.waitForSelector(".field-error, .alert-error");
  await page.fill("#rv-reason", "We could not find this transfer in our account.");
  await page.click("button:has-text('Reject and tell the client')");
  await page.waitForSelector("text=Rejected: We could not find this transfer");
  await waitForMail("asha@alpha.example.test", receiptSince, (m) => m.subject.startsWith("We could not confirm your payment"));
  [inv] = await sql("SELECT paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.equal(inv.paid, "500000", "a rejected report changes nothing");

  // Money the owner already has is recorded directly; a credit note lowers what is owed.
  await page.click("button:has-text('Record a payment')");
  await page.selectOption("#rp-method", "CASH");
  await page.fill("#rp-amount", "2000");
  await page.click("button:has-text('Record payment')");
  await page.waitForSelector("text=Payment recorded.");
  await page.click("button:has-text('Issue a credit note')");
  await page.fill("#cn-amount", "812");
  await page.click("button:has-text('Issue credit note')");
  await page.waitForSelector(".field-error, .alert-error");
  await page.fill("#cn-reason", "Goodwill discount agreed on the call.");
  await page.click("button:has-text('Issue credit note')");
  await page.waitForSelector("text=/Credit note CN\\/\\d{4}-\\d{2}\\/0001 issued/");
  [inv] = await sql("SELECT status, paid_minor::text AS paid, credited_minor::text AS credited, total_minor::text AS total FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.status, inv.paid, inv.credited, inv.total], ["PARTIALLY_PAID", "700000", "81200", "1581200"], "the invoice total never changes");
  const [cn] = await sql("SELECT amount_minor::text AS amount, taxable_minor::text AS taxable, tax_minor::text AS tax, document_id FROM credit_notes WHERE invoice_id = $1", [ids.inv1]);
  assert.deepEqual([cn.amount, BigInt(cn.taxable) + BigInt(cn.tax)], ["81200", 81200n], "credit note tax is split from its amount");
  await rejects("DELETE FROM credit_notes WHERE invoice_id = $1", [ids.inv1], /cannot be deleted/);
  await rejects("UPDATE invoices SET credited_minor = 0 WHERE id = $1", [ids.inv1], /issued invoice cannot be changed|Credit notes cannot be undone/);
  await page.reload();
  assert.equal(await page.locator("button:has-text('Cancel invoice')").count(), 0, "a credited invoice can no longer be cancelled");

  // Every billing PDF is produced, and the client downloads receipts and credit notes from the invoice link.
  const docs = (await sql("SELECT document_id FROM receipts WHERE invoice_id = $1 UNION ALL SELECT document_id FROM credit_notes WHERE invoice_id = $1", [ids.inv1])).map((r) => r.document_id);
  const versionIds = await invoicePdfs(docs);
  const invToken = ids.inv1Link.split("/l/")[1];
  for (const { file_id } of await sql("SELECT file_id FROM document_versions WHERE id = ANY($1)", [versionIds])) {
    const r = await agent("203.0.113.20").get(`/api/links/${invToken}/files/${file_id}`);
    assert.equal(r.status, 200, "the client can download receipts and credit notes");
  }
  assert.equal((await agent("203.0.113.20").get(`/api/documents/${versionIds[0]}/pdf`)).status, 401);
  if (process.env.SCREENSHOTS) {
    const fs = await import("node:fs/promises");
    await fs.mkdir("test-results", { recursive: true });
    for (const [name, url] of [["invoice", href], ["receipt", `/api/documents/${versionIds[0]}/pdf`], ["credit-note", `/api/documents/${versionIds.at(-1)}/pdf`]]) {
      const res = await fetch(BASE + url, { headers: { cookie: admin.cookieHeader() } });
      await fs.writeFile(`test-results/${name}.pdf`, Buffer.from(await res.arrayBuffer()));
    }
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  await ctx.close();
});

test("online payments count only once Razorpay itself confirms them, however the news arrives", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  const c = await linkPage();

  // Paying the rest of the advance through checkout.
  mock.state.outcome = "captured";
  await c.page.goto(ids.inv1Link);
  await c.page.click("button:has-text('Pay ₹8,000 online')");
  await c.page.waitForSelector("text=Payment received. Thank you.", { timeout: 15_000 }).catch((e) => { throw new Error(`${e.message}\n${c.errors.join("\n")}`); });
  let [inv] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.status, inv.paid], ["PAID", "1500000"]);
  const [online] = await sql("SELECT id, provider_payment_id, amount_minor::text AS amount, source, method FROM payments WHERE invoice_id = $1 AND method = 'RAZORPAY'", [ids.inv1]);
  assert.deepEqual([online.amount, online.source], ["800000", "RAZORPAY"]);
  const [order] = await sql("SELECT status, mode FROM razorpay_orders WHERE invoice_id = $1", [ids.inv1]);
  assert.deepEqual([order.status, order.mode], ["PAID", "test"]);

  // Razorpay then sends its webhooks, more than once and out of order: nothing is counted twice.
  const entity = mock.payments.get(online.provider_payment_id);
  const first = await sendWebhook(BASE, "payment.captured", { payment: entity });
  assert.deepEqual([first.status, first.text], [200, "ok"]);
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: entity }, { eventId: first.eventId })).text, "duplicate");
  assert.equal((await sendWebhook(BASE, "payment.authorized", { payment: { ...entity, status: "authorized" } })).status, 200);
  assert.equal((await sendWebhook(BASE, "order.paid", { payment: entity, order: { id: entity.order_id } })).status, 200);
  assert.equal((await sql("SELECT count(*)::int AS n FROM payments WHERE provider_payment_id = $1", [entity.id]))[0].n, 1);
  assert.equal((await sql("SELECT count(*)::int AS n FROM receipts WHERE invoice_id = $1", [ids.inv1]))[0].n, 3);

  // Forged or broken webhooks are refused before anything is read.
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: entity }, { signature: "a".repeat(64) })).status, 400);
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: entity }, { secret: "not-the-secret" })).status, 400);
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: entity }, { eventId: "" })).status, 400);
  const tampered = JSON.stringify({ event: "payment.captured", payload: { payment: { entity } } });
  const signed = await sendWebhook(BASE, "x", {}, { raw: tampered });
  assert.equal(signed.status, 200);
  const sigOfOriginal = createHmac("sha256", process.env.RAZORPAY_WEBHOOK_SECRET).update(tampered).digest("hex");
  assert.equal((await sendWebhook(BASE, "x", {}, { raw: tampered.replace("captured", "failed"), signature: sigOfOriginal })).status, 400, "the signature covers the exact raw body");
  await rejects("UPDATE webhook_events SET payload = '{}' WHERE event_id = $1", [first.eventId], /webhook event cannot be changed/);
  await rejects("DELETE FROM webhook_events WHERE event_id = $1", [first.eventId], /Webhook events are kept/);

  // A second invoice that allows part payments: the milestone on launch.
  await page.goto(`${BASE}/admin/invoices/new?offerId=${ids.qa}`);
  await page.click("label:has-text('On launch (50%)')");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  ids.inv2 = new URL(page.url()).pathname.split("/").pop();
  await page.check("input[name=allowPartial]");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  const inv2Since = new Date();
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  const [inv2] = await sql("SELECT number, kind FROM invoices WHERE id = $1", [ids.inv2]);
  ids.inv2Link = await mailLink("asha@alpha.example.test", inv2Since, (m) => m.subject.includes(inv2.number));
  assert.match(inv2.number, /^WB\/\d{4}-\d{2}\/0002$/, "numbers run on without gaps");
  assert.equal(inv2.kind, "FINAL");

  // A checkout success with a bad signature is not trusted...
  mock.state.outcome = "badsig";
  await c.page.goto(ids.inv2Link);
  await c.page.fill("#pay-amount", "5000");
  await c.page.click("button:has-text('Pay online')");
  await c.page.waitForSelector("text=We could not verify this payment.");
  assert.equal((await sql("SELECT count(*)::int AS n FROM payments WHERE invoice_id = $1", [ids.inv2]))[0].n, 0);
  // ...but Razorpay did capture it, so its webhook settles it from Razorpay's own record.
  const badsig = [...mock.payments.values()].at(-1);
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: badsig })).status, 200);
  assert.equal((await sql("SELECT amount_minor::text AS a FROM payments WHERE provider_payment_id = $1", [badsig.id]))[0]?.a, "500000");

  // A failed and a cancelled attempt change no money.
  mock.state.outcome = "failed";
  await c.page.reload();
  await c.page.fill("#pay-amount", "5000");
  await c.page.click("button:has-text('Pay online')");
  await c.page.waitForSelector("text=The payment failed");
  mock.state.outcome = "dismiss";
  await c.page.click("button:has-text('Pay online')");
  await c.page.waitForSelector("text=Payment cancelled. Nothing was charged.");
  const [failedOrder] = await sql("SELECT provider_order_id, status, last_error FROM razorpay_orders WHERE invoice_id = $1 AND last_error IS NOT NULL", [ids.inv2]);
  assert.match(failedOrder.last_error, /declined/);

  // An amount the browser was not given is never accepted: the remaining 10,812, part paid by hand-typed value.
  await c.page.fill("#pay-amount", "999999");
  await c.page.click("button:has-text('Pay online')");
  await c.page.waitForSelector("text=/At most ₹10,812/");

  // A payment that is only authorised is captured by the server, for the order's amount.
  mock.state.outcome = "authorized";
  await c.page.fill("#pay-amount", "10812");
  await c.page.click("button:has-text('Pay online')");
  await c.page.waitForSelector("text=Payment received. Thank you.");
  assert.ok(mock.state.calls.some((x) => /\/capture$/.test(x)), "the server captured the payment");
  let [i2] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv2]);
  assert.deepEqual([i2.status, i2.paid], ["PAID", "1581200"]);

  // A payment on one of our orders for a different amount is flagged, not counted.
  const odd = mock.pay(failedOrder.provider_order_id, "captured", { amount: 150 });
  assert.equal((await sendWebhook(BASE, "payment.captured", { payment: odd })).status, 200);
  assert.equal((await sql("SELECT count(*)::int AS n FROM payments WHERE provider_payment_id = $1", [odd.id]))[0].n, 0);
  assert.match((await sql("SELECT last_error FROM razorpay_orders WHERE provider_order_id = $1", [failedOrder.provider_order_id]))[0].last_error, /mismatch/);
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, startedAt, (m) => m.subject.startsWith("Payment needs checking"));

  // Refunds go through Razorpay and count only when Razorpay reports them processed.
  mock.state.refundStatus = "pending";
  const refundSince = new Date();
  await page.goto(`${BASE}/admin/invoices/${ids.inv1}`);
  const row = page.locator("li", { hasText: "by Razorpay" });
  await row.locator("button:text-is('Refund')").click();
  await row.locator("input[name=amount]").fill("1000");
  await row.locator("input[name=reason]").fill("Part of the work was dropped.");
  await row.locator("button:text-is('Refund')").click();
  await page.waitForSelector("text=Refund sent to Razorpay.");
  const [rf] = await sql("SELECT status, provider_refund_id FROM refunds WHERE payment_id = $1", [online.id]);
  assert.equal(rf.status, "PENDING");
  [inv] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.status, inv.paid], ["PAID", "1500000"], "nothing changes until Razorpay processes it");
  mock.refunds.get(rf.provider_refund_id).status = "processed";
  const ev = await sendWebhook(BASE, "refund.processed", { refund: mock.refunds.get(rf.provider_refund_id), payment: entity });
  assert.equal(ev.status, 200);
  assert.equal((await sendWebhook(BASE, "refund.processed", { refund: mock.refunds.get(rf.provider_refund_id) })).status, 200);
  [inv] = await sql("SELECT status, paid_minor::text AS paid FROM invoices WHERE id = $1", [ids.inv1]);
  assert.deepEqual([inv.status, inv.paid], ["PARTIALLY_PAID", "1400000"]);
  assert.equal((await sql("SELECT refunded_minor::text AS r FROM payments WHERE id = $1", [online.id]))[0].r, "100000", "applied once");
  await waitForMail("asha@alpha.example.test", refundSince, (m) => m.subject.startsWith("Refund of ₹1,000"));
  await rejects("UPDATE refunds SET status = 'FAILED' WHERE payment_id = $1", [online.id], /finished refund cannot change status/);

  // The client sees the history with downloadable receipts, from the same link.
  await c.page.goto(ids.inv1Link);
  const hist = await c.page.textContent("main");
  for (const s of ["Receipt WB-R-0001", "₹1,000 refunded", "Not confirmed"]) assert.ok(hist.includes(s), `history shows ${s}`);
  assert.deepEqual(errors, []);
  assert.deepEqual(c.errors.filter((e) => !/the server responded with a status of 4\d\d/.test(e)), []);
  await c.ctx.close();
  await ctx.close();
});

test("invoices stay private to their client, and cancelling keeps the number", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/invoices/new?clientId=${ids.b}`);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  ids.invB = new URL(page.url()).pathname.split("/").pop();
  await page.fill("#item-name-0", "Brand workshop");
  await page.fill("#item-unit-0", "abc");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector(".field-error");
  await page.fill("#item-unit-0", "12000");
  await page.fill("#item-sac-0", "998391");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  const bSince = new Date();
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  const [b] = await sql("SELECT number, client_id FROM invoices WHERE id = $1", [ids.invB]);
  assert.match(b.number, /\/0003$/);

  // Only Beta's contact gets it; Alpha's invoice link never opens Beta's files.
  const bLink = await mailLink("bala@beta.example.test", bSince, (m) => m.subject.includes(b.number));
  assert.equal((await mailsFor("asha@alpha.example.test", bSince)).filter((m) => m.subject.includes(b.number)).length, 0);
  await pdfReady(page);
  const [{ file_id: bPdf }] = await sql("SELECT dv.file_id FROM invoices i JOIN document_versions dv ON dv.document_id = i.document_id WHERE i.id = $1", [ids.invB]);
  assert.equal((await agent("203.0.113.20").get(`/api/links/${ids.inv1Link.split("/l/")[1]}/files/${bPdf}`)).status, 404, "Alpha's link cannot open Beta's invoice");
  assert.equal((await agent("203.0.113.21").get(`/api/links/${bLink.split("/l/")[1]}/files/${bPdf}`)).status, 200);

  // Cancelling needs a reason and keeps the number used.
  await page.click("button:has-text('Cancel invoice')");
  await page.click("button:has-text('Cancel and notify')");
  await page.waitForSelector(".field-error, .alert-error");
  await page.fill("#ci-reason", "Raised against the wrong company.");
  await page.click("button:has-text('Cancel and notify')");
  await page.waitForSelector("text=Cancelled: Raised against the wrong company.");
  const [bc] = await sql("SELECT number, status, cancel_reason FROM invoices WHERE id = $1", [ids.invB]);
  assert.deepEqual([bc.number, bc.status], [b.number, "CANCELLED"]);
  await rejects("UPDATE invoices SET status = 'ISSUED' WHERE id = $1", [ids.invB], /cannot change status/);

  // A draft left for the screenshots.
  await page.goto(`${BASE}/admin/invoices/new?clientId=${ids.a}`);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  ids.invDraft = new URL(page.url()).pathname.split("/").pop();

  // The owner's views.
  await page.goto(`${BASE}/admin/invoices?view=PARTIAL`);
  assert.ok((await page.textContent("main")).includes(ids.inv1Number));
  await page.goto(`${BASE}/admin/invoices?view=CANCELLED`);
  assert.ok((await page.textContent("main")).includes(b.number));
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ─── Phase 7: files, deliverables, change requests, support and retainers ── */

const PNG1 = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const pngNamed = (name) => ({ name, mimeType: "image/png", buffer: PNG1 });
async function upload(page, files, expect = "Ready") {
  await page.setInputFiles("input[type=file]", files);
  for (const f of files) await page.waitForSelector(`li:has-text("${f.name}") >> text=${expect}`, { timeout: 20_000 });
}
const idFromUrl = (page) => new URL(page.url()).pathname.split("/").pop();

test("uploads are checked by their content, and files open only for the people they belong to", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/projects/${ids.pa}`);
  await page.fill("#ms-title", "Homepage signed off");
  await page.click("button:has-text('Add')");
  await page.waitForSelector("text=Homepage signed off");
  await page.click("button:has-text('New deliverable')");
  await page.fill("#nd-title", "Homepage design");
  await page.selectOption("#nd-kind", "DESIGN");
  const [ms] = await sql("SELECT id FROM milestones WHERE project_id = $1 AND title = 'Homepage signed off'", [ids.pa]);
  ids.msDel = ms.id;
  await page.selectOption("#nd-milestoneId", ms.id);
  await page.fill("#nd-includedRevisions", "1");
  await page.check("#nd-completeMilestone");
  await page.click("button:has-text('Create deliverable')");
  await page.waitForURL(/\/admin\/deliverables\/[^/?]+\?created=1/);
  ids.del = idFromUrl(page);
  const [d] = await sql("SELECT reference, status FROM deliverables WHERE id = $1", [ids.del]);
  assert.match(d.reference, /^WB-DL-\d{4}$/);

  // A real image is accepted; a program renamed to .png and a mislabelled file are refused.
  await upload(page, [pngNamed("homepage.png")]);
  await page.waitForSelector("a:has-text('homepage.png')");
  await page.setInputFiles("input[type=file]", [{ name: "setup.png", mimeType: "image/png", buffer: Buffer.concat([Buffer.from("MZ"), Buffer.alloc(200)]) }]);
  await page.waitForSelector("li:has-text('setup.png') >> text=Not accepted");
  assert.ok(await shown(page, "text=Programs and unknown formats are refused"));
  await page.setInputFiles("input[type=file]", [{ name: "brief.pdf", mimeType: "application/pdf", buffer: PNG1 }]);
  await page.waitForSelector("li:has-text('brief.pdf') >> text=Not accepted");
  assert.ok(await shown(page, "text=which does not match its name"));
  const files = await sql("SELECT filename, status, sha256 IS NOT NULL AS hashed, (SELECT count(*) FROM file_blobs b WHERE b.file_id = f.id)::int AS blobs FROM stored_files f WHERE purpose LIKE 'deliverable:%' ORDER BY created_at");
  assert.deepEqual(files.map((f) => [f.filename, f.status, f.hashed, f.blobs]), [["homepage.png", "READY", true, 1], ["setup.png", "REJECTED", false, 0], ["brief.pdf", "REJECTED", false, 0]]);
  const [good] = await sql("SELECT id FROM stored_files WHERE filename = 'homepage.png'");
  ids.fileV1 = good.id;

  // Unsent work stays private: no link exists for it, and its files need the admin's session.
  assert.equal((await sql("SELECT count(*)::int AS n FROM client_links WHERE purpose = 'DELIVERABLE' AND target_id = $1", [ids.del]))[0].n, 0);
  assert.equal((await agent().get(`/api/files/${ids.fileV1}`)).status, 401);

  // An upload link cannot be reused or forged.
  const forged = await agent("203.0.113.20").post(`/api/uploads/${ids.fileV1}?exp=9999999999&sig=${"0".repeat(64)}`);
  assert.ok([403, 404, 405].includes(forged.status));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("clients approve one exact version, and approving an old screen never approves newer work", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  const since = new Date();
  await page.goto(`${BASE}/admin/deliverables/${ids.del}`);
  await page.fill("#dv-note", "First direction for the homepage.");
  await page.click("button:has-text('Save note and link')");
  await page.waitForSelector("text=Draft saved.");
  await page.click("button:has-text('Send version 1 for review')");
  await page.waitForSelector("text=Sent for review. The client has been emailed.");
  const delLink = await mailLink("asha@alpha.example.test", since, (m) => /Ready for your review: Homepage design/.test(m.subject));
  const [v1] = await sql("SELECT id, status, content_hash FROM deliverable_versions WHERE deliverable_id = $1 AND version = 1", [ids.del]);
  assert.equal(v1.status, "IN_REVIEW");
  assert.match(v1.content_hash, /^[0-9a-f]{64}$/);

  // A sent version is frozen in the database itself.
  await rejects("UPDATE deliverable_versions SET note = 'changed' WHERE id = $1", [v1.id], /cannot be changed/);
  await rejects("DELETE FROM deliverable_files WHERE version_id = $1", [v1.id], /cannot be changed/);

  // The client opens the link, sees the version and its file, and asks for changes (a note is required).
  const r = await agent("203.0.113.20").get(`/api/links/${delLink.split("/l/")[1]}/files/${ids.fileV1}?inline=1`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get("content-type"), "image/png");
  assert.equal(r.headers.get("x-content-type-options"), "nosniff");
  const c = await linkPage();
  await c.page.goto(delLink);
  assert.ok(await shown(c.page, "img[alt='homepage.png']"));
  await c.page.click("button[role=radio]:has-text('Ask for changes')");
  await c.page.click("button:has-text('Send change request')");
  await c.page.waitForSelector(".field-error");
  await c.page.fill("#dc-note", "Make the hero image larger.");
  await c.page.click("button:has-text('Send change request')");
  await c.page.waitForSelector("text=Changes requested by Asha Alpha");
  const [afterChanges] = await sql("SELECT status, revision_count FROM deliverables WHERE id = $1", [ids.del]);
  assert.deepEqual([afterChanges.status, afterChanges.revision_count], ["CHANGES_REQUESTED", 1]);

  // Version 2 goes out; the client opens it, but version 3 replaces it before they decide.
  for (const n of [2, 3]) {
    await page.goto(`${BASE}/admin/deliverables/${ids.del}`);
    await page.click(`button:has-text('Start version ${n}')`);
    await page.waitForSelector(`text=Version ${n}, draft`);
    await upload(page, [pngNamed(`homepage-v${n}.png`)]);
    await page.waitForSelector(`a:has-text('homepage-v${n}.png')`);
    await page.click(`button:has-text('Send version ${n} for review')`);
    await page.waitForSelector("text=Sent for review.");
    if (n === 2) {
      await c.page.goto(delLink);
      await c.page.waitForSelector("text=Approve version 2");
    }
  }
  await c.page.check("input[name=confirm]");
  await c.page.click("button:has-text('Approve version 2')");
  await c.page.waitForSelector("text=A newer version has been sent. Review the latest version.");
  const versions = await sql("SELECT version, status FROM deliverable_versions WHERE deliverable_id = $1 ORDER BY version", [ids.del]);
  assert.deepEqual(versions.map((v) => v.status), ["CHANGES_REQUESTED", "SUPERSEDED", "IN_REVIEW"]);

  // Approving the latest needs the confirmation, then records it, completes the milestone and files a record.
  await c.page.goto(delLink);
  await c.page.click("button:has-text('Approve version 3')");
  await c.page.waitForSelector("text=Tick to confirm.");
  await c.page.check("input[name=confirm]");
  await c.page.click("button:has-text('Approve version 3')");
  await c.page.waitForSelector("text=Approved by Asha Alpha");
  const [del] = await sql("SELECT d.status, v.version, d.revision_count FROM deliverables d JOIN deliverable_versions v ON v.id = d.approved_version_id WHERE d.id = $1", [ids.del]);
  assert.deepEqual([del.status, del.version, del.revision_count], ["APPROVED", 3, 1]);
  assert.equal((await sql("SELECT status FROM milestones WHERE id = $1", [ids.msDel]))[0].status, "DONE");
  assert.equal((await sql("SELECT count(*)::int AS n FROM documents WHERE type = 'DELIVERABLE_APPROVAL' AND client_id = $1", [ids.a]))[0].n, 1);
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, since, (m) => /approved WB-DL-/.test(m.subject));
  const [v2] = await sql("SELECT id FROM deliverable_versions WHERE deliverable_id = $1 AND version = 2", [ids.del]);
  await rejects("UPDATE deliverables SET approved_version_id = $2 WHERE id = $1", [ids.del, v2.id], /approved|cannot/i);
  await rejects("DELETE FROM deliverable_comments", [], /kept as history/);

  // Delivery and the client's confirmation.
  await page.goto(`${BASE}/admin/deliverables/${ids.del}`);
  await page.click("button:has-text('Mark final files delivered')");
  await page.waitForSelector("text=Marked as delivered.");
  await c.page.goto(delLink);
  await c.page.click("button:has-text('I have received the files')");
  await c.page.waitForSelector("text=We have recorded that you received the files.");
  assert.ok((await sql("SELECT received_at FROM deliverables WHERE id = $1", [ids.del]))[0].received_at);
  assert.deepEqual([...errors, ...c.errors], []);
  await c.ctx.close();
  await ctx.close();
});

test("change requests change the budget, timeline and billing only after the client approves", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  const [before] = await sql("SELECT budget_minor, due_date FROM projects WHERE id = $1", [ids.pa]);
  await page.goto(`${BASE}/admin/projects/${ids.pa}`);
  await page.click("button:has-text('New change request')");
  await page.fill("#nc-title", "Two extra landing pages");
  await page.fill("#nc-description", "Design and build two campaign landing pages.");
  await page.click("button:has-text('Create draft')");
  await page.waitForSelector("text=A change request needs a price, a change to the timeline, or both.");
  await page.fill("#nc-amount", "20000");
  await page.fill("#nc-extraDays", "7");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/changes\/[^/?]+\?created=1/);
  ids.cr = idFromUrl(page);
  assert.equal((await sql("SELECT count(*)::int AS n FROM client_links WHERE purpose = 'CHANGE' AND target_id = $1", [ids.cr]))[0].n, 0, "drafts are private");
  const crSince = new Date();
  await page.click("button:has-text('Send for approval')");
  await page.waitForSelector("text=Sent. The client has been emailed");
  const [cr] = await sql("SELECT status, snapshot->>'totalMinor' AS total, document_id FROM change_requests WHERE id = $1", [ids.cr]);
  assert.deepEqual([cr.status, cr.total], ["SENT", "2360000"], "GST at 18% is added");
  assert.ok(cr.document_id);
  await rejects("UPDATE change_requests SET amount_minor = 1 WHERE id = $1", [ids.cr], /cannot be changed/);
  const [unchanged] = await sql("SELECT budget_minor, due_date FROM projects WHERE id = $1", [ids.pa]);
  assert.deepEqual(unchanged, before, "nothing changes before approval");

  const c = await linkPage();
  await c.page.goto(await mailLink("asha@alpha.example.test", crSince, (m) => /Two extra landing pages/.test(m.subject)));
  assert.ok(await shown(c.page, "text=₹23,600"));
  await c.page.click("button:has-text('Approve the change')");
  await c.page.waitForSelector("text=Tick to confirm.");
  await c.page.check("input[name=confirm]");
  await c.page.click("button:has-text('Approve the change')");
  await c.page.waitForSelector("text=Approve the change", { state: "detached" });
  // The button goes as soon as the answer is on its way; wait for it to be recorded.
  await until(async () => (await sql("SELECT status FROM change_requests WHERE id = $1", [ids.cr]))[0].status === "ACCEPTED", 15_000, "the approval to be recorded");
  const [after] = await sql("SELECT budget_minor, due_date FROM projects WHERE id = $1", [ids.pa]);
  if (before.budget_minor !== null) assert.equal(BigInt(after.budget_minor) - BigInt(before.budget_minor), 2000000n);
  if (before.due_date) assert.equal((after.due_date - before.due_date) / 86_400_000, 7);

  // One invoice draft, however many times the owner asks.
  for (let i = 0; i < 2; i++) {
    await page.goto(`${BASE}/admin/changes/${ids.cr}`);
    await page.click("button:has-text('Create invoice draft'), a:has-text('Open invoice')");
    await page.waitForURL(/\/admin\/invoices\//);
  }
  const inv = await sql("SELECT i.status, it.unit_minor FROM change_requests c JOIN invoices i ON i.id = c.invoice_id JOIN invoice_items it ON it.invoice_id = i.id WHERE c.id = $1", [ids.cr]);
  assert.deepEqual(inv.map((x) => [x.status, String(x.unit_minor)]), [["DRAFT", "2000000"]]);
  assert.deepEqual([...errors, ...c.errors], []);
  await c.ctx.close();
  await ctx.close();
});

test("support keeps one conversation per request, recorded from WhatsApp and answered by email", async () => {
  const since = new Date();
  const { ctx, page, errors } = await adminPage();
  const [asha] = await sql("SELECT id FROM client_contacts WHERE email = 'asha@alpha.example.test'");
  await page.goto(`${BASE}/admin/support`);
  if (!(await page.locator("#wa-subject").isVisible())) await page.click("summary:has-text('Record a request from WhatsApp')");
  await page.selectOption("#wa-contactId", asha.id);
  await page.selectOption("#wa-category", "ISSUE");
  await page.fill("#wa-subject", "Contact form not sending");
  await page.fill("#wa-body", "The contact form shows an error after pressing send.");
  await page.click("button:has-text('Record request')");
  await page.waitForURL(/\/admin\/support\/[^/?]+\?recorded=1/);
  ids.sup = idFromUrl(page);
  await page.fill("#rp-body", "Fixed: the mail key was missing. Please try again.");
  await page.selectOption("#rp-status", "RESOLVED");
  await page.click("button:has-text('Send reply')");
  await page.waitForSelector("text=Reply sent.");
  const reply = await waitForMail("asha@alpha.example.test", since, (m) => /Re: WB-S-\d+ Contact form/.test(m.subject));
  assert.match(reply.text, /Fixed: the mail key was missing/);
  assert.match(reply.text, /WhatsApp/, "the client answers on WhatsApp");
  assert.equal((await mailsFor("bala@beta.example.test", since)).filter((m) => /Contact form/.test(m.subject)).length, 0, "private to its client");

  // A reply from the client on WhatsApp opens a resolved request again; history cannot be edited.
  await page.click("summary:has-text('The client replied on WhatsApp')");
  await page.fill("#wr-body", "Still failing on mobile.");
  await page.click("button:has-text('Record reply')");
  await page.waitForSelector("text=Recorded. The request is open again.");
  assert.equal((await sql("SELECT status FROM support_requests WHERE id = $1", [ids.sup]))[0].status, "OPEN");
  await rejects("UPDATE support_messages SET body = 'edited'", [], /kept as history/);
  await rejects("DELETE FROM support_requests", [], /cannot be deleted|kept/i);

  await page.goto(`${BASE}/admin/support/${ids.sup}`);
  await page.selectOption("#st-status", "CLOSED");
  await page.click("button:has-text('Update')");
  await page.waitForSelector("text=Updated.");
  assert.equal((await sql("SELECT status FROM support_requests WHERE id = $1", [ids.sup]))[0].status, "CLOSED");
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("retainers draft exactly one invoice per period, even when billing runs twice at once", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  const ist = new Date(Date.now() + 5.5 * 3600_000);
  const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 1, Math.min(ist.getUTCDate(), 28) - 3)).toISOString().slice(0, 10);
  await page.goto(`${BASE}/admin/retainers/new?clientId=${ids.a}`);
  await page.fill("#rt-title", "Monthly video editing");
  await page.fill("#rt-amount", "15000");
  await page.fill("#rt-startDate", start);
  await page.fill("#rt-unitsIncluded", "4");
  await page.fill("#rt-unitLabel", "videos");
  await page.fill("#rt-scope", "Up to four edited reels each month.");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/retainers\/[^/?]+\?created=1/);
  ids.rt = idFromUrl(page);
  await page.click("button:has-text('Start retainer')");
  await page.waitForSelector("text=Started.");

  // Two ticks at the same moment, then a third: two periods have begun, so two drafts.
  await Promise.all([tick(), tick()]);
  await tick();
  const periods = await sql("SELECT p.period_start, i.status, i.kind FROM retainer_periods p JOIN invoices i ON i.id = p.invoice_id WHERE p.retainer_id = $1 ORDER BY p.period_start", [ids.rt]);
  assert.equal(periods.length, 2);
  assert.ok(periods.every((p) => p.status === "DRAFT" && p.kind === "RECURRING"), "drafted for the owner, never issued or charged");
  await rejects("INSERT INTO retainer_periods (id, retainer_id, period_start, period_end) SELECT 'dup', retainer_id, period_start, period_end FROM retainer_periods WHERE retainer_id = $1 LIMIT 1", [ids.rt], /unique|duplicate/i);
  await rejects("DELETE FROM retainer_periods WHERE retainer_id = $1", [ids.rt], /cannot be deleted|kept/i);

  await page.goto(`${BASE}/admin/retainers/${ids.rt}`);
  await page.fill("#us-description", "Launch reel");
  await page.fill("#us-units", "2");
  await page.click("button:has-text('Record')");
  await page.waitForSelector("text=Recorded.");
  await page.reload();
  assert.ok(await shown(page, "text=2 of 4 videos"));
  await rejects("UPDATE retainer_usage SET units = 9", [], /kept as history/);

  assert.equal((await sql("SELECT count(*)::int AS n FROM email_messages WHERE template IN ('invoice.issued') AND payload->>'title' ILIKE '%video editing%'"))[0].n, 0, "drafted invoices are never sent to the client");

  await page.click("button:has-text('Cancel retainer')");
  await page.click("form button:has-text('Cancel retainer')");
  await page.waitForSelector(".field-error");
  await page.fill("#cx-reason", "Client paused video work.");
  await page.click("form button:has-text('Cancel retainer')");
  await page.waitForSelector("text=Cancelled. It will not be billed again.");
  await rejects("UPDATE retainers SET status = 'ACTIVE' WHERE id = $1", [ids.rt], /cannot restart/);
  await tick();
  assert.equal((await sql("SELECT count(*)::int AS n FROM retainer_periods WHERE retainer_id = $1", [ids.rt]))[0].n, 2);
  assert.deepEqual(errors, []);
  await ctx.close();
});

/* ─── Phase 8: onboarding, automation, operations ────────────────────────── */

test("onboarding asks for the requested services, keeps drafts, refuses passwords and tells the owner when it is complete", async () => {
  const forms = await sql("SELECT id, service, status FROM onboarding_forms WHERE client_id = $1 ORDER BY service", [ids.a]);
  assert.deepEqual(forms.map((f) => f.service), ["general", "websites"], "general plus the service asked for at registration");
  ids.obGeneral = forms[0].id; ids.obWeb = forms[1].id;
  const { ctx, page, errors } = await adminPage();
  const asha = await contactId("asha@alpha.example.test");
  const generalLink = await adminLink(page, ids.a, `ONBOARDING:${ids.obGeneral}`, asha);
  const webLink = await adminLink(page, ids.a, `ONBOARDING:${ids.obWeb}`, asha);
  const c = await linkPage();

  await c.page.goto(generalLink);
  await c.page.fill("#ob-about", "We design interiors for homes and offices.");
  await c.page.click("button:has-text('Save and finish later')");
  await c.page.waitForSelector("text=Saved. Open this link again to finish it later.");
  await c.page.reload();
  assert.equal(await c.page.inputValue("#ob-about"), "We design interiors for homes and offices.", "a saved draft is there for the whole team");

  // Sending in checks the required answers and keeps what was typed.
  await c.page.click("button:has-text('Send in')");
  await c.page.waitForSelector("text=A few answers need attention before you send this in.");
  assert.equal(await c.page.inputValue("#ob-about"), "We design interiors for homes and offices.");
  assert.ok(await shown(c.page, "text=Type your full name to sign."), "sending in is signed");
  await c.page.fill("#ob-audience", "Homeowners and small offices in Hyderabad.");
  await c.page.fill("#ob-goals", "More enquiries. Hosting password: hunter22secret");
  await fillBusiness(c.page);
  await c.page.fill("#ob-gstin", "36ABC");
  await signForm(c.page, "Asha Alpha");
  await c.page.click("button:has-text('Send in')");
  await c.page.waitForSelector("text=Please remove passwords or keys");
  assert.ok(await shown(c.page, "text=A GSTIN has 15 characters"));
  assert.equal(await c.page.inputValue("#ob-city"), "Hyderabad", "typed details survive a failed send");
  await c.page.fill("#ob-gstin", "36abcde9876f1z2");
  await c.page.fill("#ob-goals", "More enquiries from the website.");
  await c.page.click("button:has-text('Send in')");
  await c.page.waitForSelector("text=Your answers are with us");
  const [g] = await sql("SELECT status, submitted_by_name, answers FROM onboarding_forms WHERE id = $1", [ids.obGeneral]);
  assert.deepEqual([g.status, g.submitted_by_name, g.answers.audience, g.answers.gstin], ["SUBMITTED", "Asha Alpha", "Homeowners and small offices in Hyderabad.", "36ABCDE9876F1Z2"]);
  assert.equal((await sql("SELECT count(*)::int AS n FROM onboarding_forms WHERE answers::text ILIKE '%hunter22%'"))[0].n, 0, "the password never reached the database");

  // The website form: choices, a file, then completion.
  const since = new Date();
  await c.page.goto(webLink);
  await c.page.fill("#ob-objectives", "Show our portfolio and get enquiries.");
  await c.page.fill("#ob-pages", "Home, Projects, About, Contact");
  await c.page.click("label.chip-check:has-text('Contact form')");
  await c.page.click("label.chip-check:has-text('Booking')");
  await c.page.selectOption("#ob-content", { label: "We will provide all text and photos" });
  await upload(c.page, [pngNamed("brand-logo.png")]);
  assert.equal(await c.page.inputValue("#ob-objectives"), "Show our portfolio and get enquiries.", "an upload does not lose typed answers");
  await signForm(c.page, "Asha Alpha");
  await c.page.click("button:has-text('Send in')");
  await c.page.waitForSelector("text=Your answers are with us");
  const [w] = await sql("SELECT status, answers FROM onboarding_forms WHERE id = $1", [ids.obWeb]);
  assert.deepEqual(w.answers.features, ["Contact form", "Booking"]);
  assert.equal((await sql("SELECT count(*)::int AS n FROM onboarding_files WHERE form_id = $1", [ids.obWeb]))[0].n, 1);
  assert.ok((await sql("SELECT onboarding_completed_at FROM clients WHERE id = $1", [ids.a]))[0].onboarding_completed_at);
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, since, (m) => m.subject.includes("completed onboarding"));
  assert.equal((await sql("SELECT count(*)::int AS n FROM notifications WHERE kind = 'onboarding.completed'"))[0].n >= 1, true);
  // A used link only says thank you: it no longer shows the answers, and points to the website.
  await c.page.goto(webLink);
  assert.equal(await c.page.locator("button:has-text('Send in')").count(), 0, "a sent in form cannot be sent again");
  assert.ok(!(await c.page.textContent("main")).includes("Contact form, Booking"), "a used link no longer shows the answers");
  assert.ok(await shown(c.page, "main a[href='https://www.worksbeyond.com']"), "a used link offers the website");
  await rejects("DELETE FROM onboarding_forms WHERE id = $1", [ids.obGeneral], /cannot be deleted/);

  // The owner asks for more; the client is told by a fresh link, keeps the answers and sends it in again.
  await page.goto(`${BASE}/admin/clients/${ids.a}`);
  await page.waitForSelector("#onboarding >> text=2 of 2 sent in");
  await page.goto(`${BASE}/admin/clients/${ids.a}/onboarding/${ids.obWeb}`);
  assert.ok((await page.textContent("main")).includes("brand-logo.png"));
  const since2 = new Date();
  await page.click("button:has-text('Ask for more detail')");
  await page.fill("#mr-note", "Which booking system do you use today?");
  await page.click("button:has-text('Send back to the client')");
  await page.waitForSelector("text=Sent back to the client with your note.");
  const moreLink = await mailLink("asha@alpha.example.test", since2, (m) => m.subject.startsWith("A little more detail please"));
  assert.equal((await sql("SELECT onboarding_completed_at FROM clients WHERE id = $1", [ids.a]))[0].onboarding_completed_at, null);
  await c.page.goto(moreLink);
  await c.page.waitForSelector("text=Which booking system do you use today?");
  assert.equal(await c.page.inputValue("#ob-objectives"), "Show our portfolio and get enquiries.");
  await c.page.fill("#ob-integrations", "We use Calendly for bookings.");
  await signForm(c.page, "Asha Alpha");
  await c.page.click("button:has-text('Send in')");
  await c.page.waitForSelector("text=Your answers are with us");
  await page.goto(`${BASE}/admin/clients/${ids.a}/onboarding/${ids.obGeneral}`);
  const before = (await sql("SELECT city, gstin, preferred_channel FROM clients WHERE id = $1", [ids.a]))[0];
  const since3 = new Date();
  await page.click("button:has-text('Verify and send the copy')");
  await page.waitForSelector("text=Verified. The client gets a PDF copy by email");
  assert.equal((await sql("SELECT status FROM onboarding_forms WHERE id = $1", [ids.obGeneral]))[0].status, "REVIEWED");
  // Verified answers fill only the empty profile fields, and the client gets a PDF copy of them.
  const after = (await sql("SELECT city, gstin, preferred_channel FROM clients WHERE id = $1", [ids.a]))[0];
  assert.equal(after.city, before.city ?? "Hyderabad", "an existing city is kept, an empty one is filled");
  assert.equal(after.gstin, before.gstin ?? "36ABCDE9876F1Z2");
  assert.equal(after.preferred_channel, "WHATSAPP", "the client's own choice of channel is used");
  await sql("UPDATE clients SET preferred_channel = 'EMAIL' WHERE id = $1", [ids.a]); // later tests expect email first
  const copy = await waitForMail("asha@alpha.example.test", since3, (m) => m.subject.startsWith("Your details are verified"), 60_000);
  assert.equal(copy.attachments?.length, 1, "the PDF copy is attached");
  assert.ok(copy.attachments[0].pdf && copy.attachments[0].name.endsWith(".pdf"));
  assert.ok(!/\/l\/[A-Za-z0-9_-]{20,}/.test(copy.html), "the copy needs no link");
  const [{ summary_file_id: summary }] = await sql("SELECT summary_file_id FROM onboarding_forms WHERE id = $1", [ids.obGeneral]);
  assert.ok(summary, "the copy is kept with the form");
  await page.reload();
  assert.ok(await shown(page, `a[href='/api/files/${summary}']`), "the owner can download the same copy");

  // The owner can ask for another service's form; the client is told.
  await page.goto(`${BASE}/admin/clients/${ids.a}`);
  await page.selectOption("#ob-service", "branding");
  await page.click("button:has-text('Ask for this form')");
  await page.waitForSelector("text=Form added. The client has been told.");
  assert.equal((await sql("SELECT count(*)::int AS n FROM onboarding_forms WHERE client_id = $1 AND service = 'branding' AND status = 'PENDING'", [ids.a]))[0].n, 1);

  // Forms belong to one client: the wrong client path is a 404, and nobody else reaches the owner's view.
  assert.equal((await admin.get(`/admin/clients/${ids.b}/onboarding/${ids.obWeb}`)).status, 404);
  const r = await agent("203.0.113.20").get(`/admin/clients/${ids.a}/onboarding/${ids.obWeb}`);
  assert.ok([303, 307].includes(r.status));
  assert.deepEqual(errors.concat(c.errors), []);
  await ctx.close(); await c.ctx.close();
});

test("a project starts by itself once its advance is paid, and completion tells the client once", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/projects/new?clientId=${ids.a}`);
  await page.fill("#name", "Alpha booking page");
  await page.click("button:has-text('Create project')");
  await page.waitForURL(/\/admin\/projects\/[^/?]+\?created=1/);
  ids.pAuto = idFromUrl(page);
  await page.selectOption("#pstatus", { label: "Planning" });
  await page.click("button:has-text('Update status')");
  await page.waitForSelector("text=Status updated.");
  await page.reload();

  // A rule is required, then the rules show what is still waiting.
  await page.check("#sr-autoStart");
  await page.click("button:has-text('Save rules')");
  await page.waitForSelector("text=Choose at least one rule below.");
  await page.check("#sr-startNeedsAdvance");
  await page.click("button:has-text('Save rules')");
  await page.waitForSelector("text=Start rules saved.");
  await page.waitForSelector("text=Advance invoice paid in full");
  await tick();
  assert.equal((await sql("SELECT status FROM projects WHERE id = $1", [ids.pAuto]))[0].status, "PLANNING", "nothing is paid yet");

  // The advance invoice for this project, paid in two parts.
  await page.goto(`${BASE}/admin/invoices/new?clientId=${ids.a}`);
  await page.click("label:has-text('Advance')");
  await page.selectOption("#projectId", ids.pAuto);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  const invId = idFromUrl(page);
  await page.fill("#item-name-0", "Booking page advance");
  await page.fill("#item-unit-0", "4000");
  await page.fill("#item-sac-0", "998314");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  const [inv] = await sql("SELECT total_minor::text AS total FROM invoices WHERE id = $1", [invId]);
  const rupees = Number(inv.total) / 100;
  await page.click("button:has-text('Record a payment')");
  await page.selectOption("#rp-method", "CASH");
  await page.fill("#rp-amount", String(Math.floor(rupees / 2)));
  await page.click("button:has-text('Record payment')");
  await page.locator("text=Payment recorded.").or(page.locator(".alert-error, .field-error")).first().waitFor();
  assert.equal(await page.locator(".alert-error, .field-error").count(), 0, `record payment: ${await page.locator(".alert-error, .field-error").allTextContents()} (total ${inv.total})`);
  await tick();
  assert.equal((await sql("SELECT status FROM projects WHERE id = $1", [ids.pAuto]))[0].status, "PLANNING", "a part payment does not start it");
  const since = new Date();
  await page.goto(`${BASE}/admin/invoices/${invId}`);
  await page.click("button:has-text('Record a payment')");
  await page.selectOption("#rp-method", "CASH");
  await page.fill("#rp-amount", String(rupees - Math.floor(rupees / 2)));
  await page.click("button:has-text('Record payment')");
  await page.locator("text=Payment recorded.").or(page.locator(".alert-error, .field-error")).first().waitFor();
  assert.equal(await page.locator(".alert-error, .field-error").count(), 0, `second payment: ${await page.locator(".alert-error, .field-error").allTextContents()}`);
  await tick(); await tick();
  const [p] = await sql("SELECT status, started_at FROM projects WHERE id = $1", [ids.pAuto]);
  assert.deepEqual([p.status, !!p.started_at], ["IN_PROGRESS", true]);
  await waitForMail("asha@alpha.example.test", since, (m) => m.subject === "Alpha booking page has started");
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'project.started' AND entity_id = $1", [ids.pAuto]))[0].n, 1);
  await tick();
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'project.started' AND entity_id = $1", [ids.pAuto]))[0].n, 1, "running the check again changes nothing");

  // Completing it tells the client and asks for feedback on WhatsApp, with one reminder scheduled.
  await page.goto(`${BASE}/admin/projects/${ids.pAuto}`);
  await page.selectOption("#pstatus", { label: "In review" });
  await page.click("button:has-text('Update status')");
  await page.waitForSelector("text=Status updated.");
  await page.reload();
  const since2 = new Date();
  await page.selectOption("#pstatus", { label: "Completed" });
  await page.click("button:has-text('Update status')");
  await page.waitForSelector("text=Status updated.");
  await waitForMail("asha@alpha.example.test", since2, (m) => m.subject === "Alpha booking page is complete");
  assert.equal((await sql("SELECT count(*)::int AS n FROM jobs WHERE type = 'project.feedback_reminder' AND dedupe_key = $1", [`project.feedback_reminder:${ids.pAuto}`]))[0].n, 1);

  const done = await waitForMail("asha@alpha.example.test", since2, (m) => m.subject === "Alpha booking page is complete");
  assert.match(done.text, /WhatsApp/);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the owner sees real figures, failed work can be retried or dismissed, and the activity log exports safely", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin`);
  const main = await page.textContent("main");
  for (const s of ["Outstanding", "Received", "Active projects", "Awaiting client approval", "Recent client activity"]) assert.ok(main.includes(s), `overview shows ${s}`);
  // Figures match the database.
  const [o] = await sql("SELECT COALESCE(SUM(total_minor - paid_minor - credited_minor), 0)::text AS due FROM invoices WHERE status IN ('ISSUED', 'PARTIALLY_PAID')");
  const v = BigInt(o.due);
  const due = `₹${new Intl.NumberFormat("en-IN").format(v / 100n)}${v % 100n ? `.${String(v % 100n).padStart(2, "0")}` : ""}`;
  assert.ok(main.includes(due), `outstanding ${due} is shown`);
  await page.selectOption("#d-client", ids.b);
  await page.click("button:has-text('Apply')");
  await page.waitForURL(/client=/);
  assert.doesNotMatch(await page.textContent("section[aria-labelledby=recent]"), /Alpha Test Studio/, "the client filter applies");

  // A job that keeps failing stops; the owner retries it or dismisses it.
  await sql("INSERT INTO jobs (id, type, payload, status, attempts, max_attempts, last_error, updated_at) VALUES ('job-dead-1', 'no.such.job', '{}', 'DEAD', 6, 6, 'no handler for job type no.such.job', now()), ('job-dead-2', 'no.such.job', '{}', 'DEAD', 6, 6, 'boom', now())");
  await page.goto(`${BASE}/admin`);
  await page.waitForSelector("text=failed automations or emails");
  await page.goto(`${BASE}/admin/system`);
  const sys = await page.textContent("main");
  for (const s of ["Database", "Connected", "Email", "File storage", "Razorpay", "Test mode", "no handler for job type"]) assert.ok(sys.includes(s), `system shows ${s}`);
  assert.doesNotMatch(sys, new RegExp(process.env.RAZORPAY_KEY_SECRET), "no secret values");
  await page.locator("li:has-text('boom') >> button:has-text('Dismiss')").click();
  await page.waitForSelector("text=Dismissed. It stays in the record.");
  await page.locator("li:has-text('no handler for job type') >> button:has-text('Retry now')").click();
  await page.waitForSelector("text=Queued again.");
  const jobs = await sql("SELECT id, status, dismissed_at FROM jobs WHERE id IN ('job-dead-1', 'job-dead-2') ORDER BY id");
  assert.equal(jobs[1].dismissed_at !== null, true);
  assert.ok(["PENDING", "FAILED", "RUNNING"].includes(jobs[0].status), jobs[0].status);
  await sql("UPDATE jobs SET dismissed_at = now(), status = 'DEAD' WHERE id = 'job-dead-1'");

  // An email whose outcome is unknown is offered for resending only with a warning.
  await sql("INSERT INTO email_messages (id, template, to_email, subject, payload, status, attempts, updated_at) VALUES ('mail-stuck-1', 'portal.notice', 'asha@alpha.example.test', 'Stuck test email', '{\"name\":\"Asha\",\"subject\":\"Stuck test email\",\"heading\":\"Hello\",\"intro\":\"test\",\"cta\":\"Open\",\"url\":null}', 'SENDING', 1, now() - interval '1 hour')");
  await page.goto(`${BASE}/admin/system`);
  await page.waitForSelector("text=Outcome unknown");
  const since = new Date();
  await page.locator("li:has-text('Stuck test email') >> button:has-text('Send again')").click();
  await page.waitForSelector("text=Queued to send again.");
  await tick();
  await waitForMail("asha@alpha.example.test", since, (m) => m.subject === "Stuck test email");

  // The activity log filters, pages and exports; exports neutralise spreadsheet formulas and are logged.
  await page.goto(`${BASE}/admin/activity?client=${ids.a}&type=OnboardingForm`);
  const act = await page.textContent("main section.card");
  assert.ok(act.includes("Onboarding form sent in"));
  assert.doesNotMatch(act, /Beta Test Foods/);
  const xl = await admin.get(`/api/admin/activity?client=${ids.a}`);
  assert.equal(xl.status, 200);
  assert.match(xl.headers.get("content-type") ?? "", /spreadsheetml/);
  assert.match(xl.headers.get("content-disposition") ?? "", /\.xlsx"/);
  const book = readXlsx(xl.bytes);
  assert.deepEqual(book.names, ["Activity"]);
  assert.ok(book.sheets.Activity.some((r) => r.includes("onboarding.submitted")));
  assert.ok(!Object.values(book.parts).some((x) => /<f>/.test(x)), "no formulas in the workbook");
  assert.ok(book.sheets.Activity.flat().every((c) => !/^[=+@-]/.test(c) || c === "-"), "no cell starts with a formula character");
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'system.activity_exported'"))[0].n >= 1, true);

  // Client workbook: complete for one client, nothing internal, logged.
  const ex = await admin.get(`/api/admin/clients/${ids.a}/export`);
  assert.equal(ex.status, 200);
  assert.match(ex.headers.get("content-type") ?? "", /spreadsheetml/);
  const cb = readXlsx(ex.bytes);
  for (const n of ["Profile", "Contacts", "Projects", "Invoices", "Payments", "Onboarding Answers", "Domains", "AMC Agreements"]) assert.ok(cb.names.includes(n), `client workbook has ${n}`);
  assert.ok(cb.sheets.Profile.some((r) => r[1] === "Alpha Test Studio"));
  assert.ok(cb.sheets["Onboarding Answers"].length >= 2 && cb.sheets.Invoices.length >= 2);
  const all = Object.values(cb.parts).join(" ");
  assert.doesNotMatch(all, /Beta Test Foods|bala@beta|Margin note for the team only|Secret margin note/);
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'client.exported'"))[0].n >= 1, true);

  // None of this is reachable by a signed out visitor, even with a forged session cookie.
  for (const p of ["/api/admin/activity", `/api/admin/clients/${ids.a}/export`, "/api/admin/care/export"]) {
    assert.equal((await agent().get(p)).status, 404, `${p} signed out`);
    assert.equal((await agent().get(p, { cookie: "wbp.session_token=forged.value" })).status, 404, `${p} forged`);
  }
  for (const p of ["/admin/system", "/admin/activity"]) assert.ok([303, 307].includes((await agent("203.0.113.20").get(p)).status));

  // Readiness needs the cron secret and reveals only booleans.
  assert.equal((await agent().get("/api/health?ready=1")).status, 401);
  const ready = await agent().get("/api/health?ready=1", { authorization: `Bearer ${process.env.CRON_SECRET}` });
  const rj = JSON.parse(ready.text);
  assert.deepEqual(Object.keys(rj).sort(), ["cron", "database", "deadJobs", "mail", "ms", "payments", "queueLagSeconds", "status", "storage"]);
  const pageRes = await admin.get("/admin");
  assert.match(pageRes.headers.get("x-request-id") ?? "", /^[0-9a-f-]{36}$/, "responses carry a request id");
  assert.deepEqual(errors, []);
  await ctx.close();
});

// ─── Client care: websites, domains, AMC, update requests, renewals, maintenance, reports, Excel ───

const plusDays = (n) => { const d = new Date(`${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date())}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
// pg returns DATE columns as local midnight, so read them back with local parts.
const ymdOf = (d) => typeof d === "string" ? d.slice(0, 10) : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
async function until(fn, ms = 20_000, what = "condition") { const end = Date.now() + ms; while (Date.now() < end) { const v = await fn(); if (v) return v; await new Promise((r) => setTimeout(r, 300)); } throw new Error(`timed out waiting for ${what}`); }
const careErrors = (page) => page.locator(".alert-error, .field-error").allTextContents();

test("care: websites and domains are recorded without secrets, and website checks never raise false alarms", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Add website or asset')");
  await page.fill("#na-name", "Alpha website");
  await page.fill("#na-url", "http://169.254.169.254/latest/meta-data/");
  await page.check("#na-monitor");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForSelector("text=That address points to a private network and cannot be checked.");
  await page.fill("#na-url", "http://localhost/");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForSelector("text=Enter a web address like https://example.com");
  await page.fill("#na-url", "http://203.0.113.9:8080/");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForSelector("text=Only the standard web ports can be checked.");
  await page.fill("#na-url", "http://127.0.0.1:3299/site");
  await page.fill("#na-internalNotes", "admin password: hunter2");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForSelector("text=Passwords, codes and keys are never stored here.");
  assert.equal((await sql("SELECT count(*)::int AS n FROM digital_assets"))[0].n, 0, "nothing saved while refused");
  await page.fill("#na-internalNotes", "Built in the 2026 project. =HYPERLINK(\"http://evil.example\")");
  await page.fill("#na-techStack", "=HYPERLINK(\"http://evil.example\",\"click\")");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForURL(/\/admin\/care\/assets\/[^/?]+\?done=created/);
  ids.asset = new URL(page.url()).pathname.split("/").pop();

  // Checks: one failed round is not an outage; two in a row alert once; recovery alerts once.
  const checks = async () => (await sql("SELECT count(*)::int AS n FROM health_checks WHERE asset_id = $1", [ids.asset]))[0].n;
  const checkNow = async () => { const n = await checks(); await page.click("button:has-text('Check now')"); await until(async () => (await checks()) > n, 20_000, "a check"); };
  await checkNow();
  let [a] = await sql("SELECT health, failed_rounds FROM digital_assets WHERE id = $1", [ids.asset]);
  assert.equal(a.health, "AVAILABLE");
  mock.state.siteUp = false;
  await checkNow();
  [a] = await sql("SELECT health, failed_rounds FROM digital_assets WHERE id = $1", [ids.asset]);
  assert.deepEqual([a.health, a.failed_rounds], ["AVAILABLE", 1], "one failed round (already retried once) is not reported as an outage");
  const downAlerts = async () => (await sql("SELECT count(*)::int AS n FROM notifications WHERE kind = 'care.down'"))[0].n;
  assert.equal(await downAlerts(), 0);
  await checkNow();
  [a] = await sql("SELECT health FROM digital_assets WHERE id = $1", [ids.asset]);
  assert.equal(a.health, "UNAVAILABLE");
  assert.equal(await downAlerts(), 1);
  await checkNow();
  assert.equal(await downAlerts(), 1, "a continuing outage alerts once");
  mock.state.siteUp = true;
  await checkNow();
  [a] = await sql("SELECT health FROM digital_assets WHERE id = $1", [ids.asset]);
  assert.equal(a.health, "AVAILABLE");
  assert.equal((await sql("SELECT count(*)::int AS n FROM notifications WHERE kind = 'care.up'"))[0].n, 1);
  const [r503] = await sql("SELECT result, http_status FROM health_checks WHERE asset_id = $1 AND http_status = 503 LIMIT 1", [ids.asset]);
  assert.deepEqual([r503.result, r503.http_status], ["UNAVAILABLE", 503]);

  // A site that redirects into a private network is not followed and is never reported as down.
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Add website or asset')");
  await page.fill("#na-name", "Redirect test");
  await page.fill("#na-url", "http://127.0.0.1:3299/site/private");
  await page.check("#na-monitor");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForURL(/\/admin\/care\/assets\/[^/?]+\?done=created/);
  const redirectAsset = new URL(page.url()).pathname.split("/").pop();
  await page.click("button:has-text('Check now')");
  await until(async () => (await sql("SELECT count(*)::int AS n FROM health_checks WHERE asset_id = $1", [redirectAsset]))[0].n > 0, 20_000, "the redirect check");
  const [rc] = await sql("SELECT result, detail FROM health_checks WHERE asset_id = $1", [redirectAsset]);
  assert.equal(rc.result, "REFUSED");
  assert.match(rc.detail, /redirect led to an address that was not checked/);
  assert.equal((await sql("SELECT health FROM digital_assets WHERE id = $1", [redirectAsset]))[0].health, "NEEDS_VERIFICATION");
  assert.equal(await downAlerts(), 1);
  await page.goto(`${BASE}/admin/care/assets/${redirectAsset}`);
  await page.click("button:has-text('Archive')");
  await page.waitForSelector("text=Archived. It is no longer monitored.");
  await rejects("DELETE FROM digital_assets WHERE id = $1", [redirectAsset], /kept as history|cannot be deleted/);

  // A domain the client authorised us to renew, and a hosting plan the client renews without a date yet.
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Add domain, hosting or service')");
  await page.selectOption("#ns-kind", "DOMAIN");
  await page.fill("#ns-name", "https://www.Alpha-Test.example/home");
  await page.selectOption("#ns-assetId", ids.asset);
  await page.fill("#ns-provider", "Test Registrar");
  await page.fill("#ns-expiresOn", plusDays(20));
  await page.fill("#ns-estimated", "950");
  await page.fill("#ns-accountRef", "EPP: X7k9-transfer");
  await page.check("#ns-wbMayRenew");
  await page.locator('form:has(#ns-name) button:text-is("Add")').click();
  await page.waitForSelector("text=Passwords, codes and keys are never stored here.");
  await page.fill("#ns-accountRef", "Order 4471");
  await page.locator('form:has(#ns-name) button:text-is("Add")').click();
  await page.waitForSelector("text=If the client renews it, Works Beyond cannot also be the one authorised to renew.");
  await page.selectOption("#ns-responsibility", "WORKS_BEYOND");
  await page.locator('form:has(#ns-name) button:text-is("Add")').click();
  await page.waitForURL(/\/admin\/care\/services\/[^/?]+\?done=created/);
  ids.domain = new URL(page.url()).pathname.split("/").pop();
  const [svc] = await sql("SELECT name, expires_on FROM care_services WHERE id = $1", [ids.domain]);
  assert.equal(svc.name, "alpha-test.example", "the domain is stored as a plain name");
  const [ren] = await sql("SELECT id, status, due_on, amount_minor::text AS amount, responsibility FROM renewals WHERE service_id = $1", [ids.domain]);
  assert.deepEqual([ren.status, ymdOf(ren.due_on), ren.amount, ren.responsibility], ["UPCOMING", plusDays(20), "95000", "WORKS_BEYOND"]);
  ids.domainRenewal = ren.id;

  // Registration data is a suggestion to check, never saved by itself.
  mock.state.rdap["alpha-test.example"] = { registered: "2024-01-10T00:00:00Z", expires: "2027-01-14T00:00:00Z", registrar: "Test Registrar Ltd" };
  await page.click("button:has-text('Look up expiry')");
  await page.waitForSelector("text=Registration data shows expiry 2027-01-14, registrar Test Registrar Ltd.");
  assert.equal(ymdOf((await sql("SELECT expires_on FROM care_services WHERE id = $1", [ids.domain]))[0].expires_on), plusDays(20), "the lookup changes nothing");

  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Add domain, hosting or service')");
  await page.selectOption("#ns-kind", "HOSTING");
  await page.fill("#ns-name", "Alpha shared hosting");
  await page.locator('form:has(#ns-name) button:text-is("Add")').click();
  await page.waitForURL(/\/admin\/care\/services\/[^/?]+\?done=created/);
  await page.goto(`${BASE}/admin/renewals?view=verify`);
  assert.ok((await page.textContent("main")).includes("Alpha shared hosting"), "services without a date are listed to verify");
  await page.goto(`${BASE}/admin/renewals`);
  assert.ok((await page.textContent("main")).includes("alpha-test.example"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("care: an AMC is priced per client, starts only once paid and accepted, and global price changes never reach it", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/care/amc/new?clientId=${ids.a}`);
  assert.equal(await page.inputValue("#amc-fee"), "3000", "the global default is ₹3,000");
  await page.check(`input[name=assetIds][value="${ids.asset}"]`);
  await page.fill("#amc-discount", "500");
  await page.click("button:has-text('Save draft AMC')");
  await page.waitForSelector("text=Record why the discount was approved.");
  await page.fill("#amc-discount", "");
  await page.click("button:has-text('Save draft AMC')");
  await page.waitForURL(/\/admin\/care\/amc\/[^/?]+\?done=created/);
  ids.amc = new URL(page.url()).pathname.split("/").pop();
  const [v1] = await sql("SELECT fee_minor::text AS fee, allowance, needs_acceptance FROM care_agreement_versions WHERE agreement_id = $1", [ids.amc]);
  assert.deepEqual([v1.fee, v1.allowance, v1.needs_acceptance], ["300000", 4, true]);
  const [t1] = await sql("SELECT id, status, starts_on, ends_on FROM care_terms WHERE agreement_id = $1", [ids.amc]);
  assert.equal(t1.status, "PENDING");
  assert.equal(ymdOf(t1.starts_on), plusDays(0));
  ids.term1 = t1.id;
  assert.equal((await sql("SELECT count(*)::int AS n FROM client_links WHERE purpose = 'AMC' AND target_id = $1", [ids.amc]))[0].n, 0, "a draft is invisible to the client");

  const since = new Date();
  await page.click("button:has-text('Send to client')");
  await page.waitForSelector("text=Sent. The client has been emailed a secure link to the plan.");
  const amcLink = await mailLink("asha@alpha.example.test", since, (m) => m.subject.startsWith("Your website maintenance plan"));

  // Raising the global price changes new offers only.
  await page.goto(`${BASE}/admin/settings/care`);
  await page.fill("#cs-defaultFee", "3500");
  await page.click("button:has-text('Save defaults')");
  await page.waitForSelector("text=Saved. New AMC offers use these defaults");
  assert.equal((await sql("SELECT fee_minor::text AS fee FROM care_agreement_versions WHERE agreement_id = $1", [ids.amc]))[0].fee, "300000");
  const [audit1] = await sql("SELECT details FROM audit_logs WHERE action = 'care.settings_updated' ORDER BY at DESC LIMIT 1");
  assert.deepEqual([audit1.details.feeFrom, audit1.details.feeTo], ["300000", "350000"]);

  // The year's invoice: drafted once, issued, paid in cash. Payment alone does not start the year: terms first.
  await page.goto(`${BASE}/admin/care/amc/${ids.amc}`);
  await page.click("button:has-text('Draft invoice')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?drafted=renewal/);
  ids.amcInvoice = new URL(page.url()).pathname.split("/").pop();
  const [ai] = await sql("SELECT i.kind, i.status, (SELECT sum(unit_minor)::text FROM invoice_items WHERE invoice_id = i.id) AS sub FROM invoices i WHERE i.id = $1", [ids.amcInvoice]);
  assert.deepEqual([ai.kind, ai.status, ai.sub], ["RENEWAL", "DRAFT", "300000"]);
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  await page.goto(`${BASE}/admin/care/amc/${ids.amc}`);
  assert.equal(await page.locator("button:has-text('Draft invoice')").count(), 0, "a year is invoiced once");
  const [{ total }] = await sql("SELECT total_minor::text AS total FROM invoices WHERE id = $1", [ids.amcInvoice]);
  await page.goto(`${BASE}/admin/invoices/${ids.amcInvoice}`);
  await page.click("button:has-text('Record a payment')");
  await page.selectOption("#rp-method", "CASH");
  await page.fill("#rp-amount", String(Number(total) / 100));
  await page.click("button:has-text('Record payment')");
  await page.waitForSelector("text=Payment recorded.");
  await tick(); await tick();
  assert.equal((await sql("SELECT status FROM care_terms WHERE id = $1", [ids.term1]))[0].status, "PENDING", "not active until the client accepts the terms");

  const c = await linkPage();
  await c.page.goto(amcLink);
  const cv = await c.page.textContent("main");
  for (const s of ["Accept the terms", "₹3,000", "4 complimentary minor updates", "Awaiting activation"]) assert.ok(cv.includes(s), `client sees ${s}`);
  await c.page.click("button:has-text('Accept terms')");
  await c.page.waitForSelector("text=Tick the box to accept.");
  await c.page.check("#amc-agree");
  const activeSince = new Date();
  await c.page.click("button:has-text('Accept terms')");
  await c.page.waitForSelector("text=Accepted by Asha Alpha");
  await until(async () => { await tick(); return (await sql("SELECT status FROM care_terms WHERE id = $1", [ids.term1]))[0].status === "ACTIVE"; }, 20_000, "the AMC year to start");
  await waitForMail("asha@alpha.example.test", activeSince, (m) => m.subject.startsWith("Your website maintenance is active"));
  const [grant] = await sql("SELECT units FROM allowance_entries WHERE term_id = $1 AND kind = 'GRANT'", [ids.term1]);
  assert.equal(grant.units, 4);
  const [next] = await sql("SELECT due_on, status FROM renewals WHERE agreement_id = $1", [ids.amc]);
  assert.equal(ymdOf(next.due_on), ymdOf((await sql("SELECT ends_on FROM care_terms WHERE id = $1", [ids.term1]))[0].ends_on), "the next renewal is due when this year ends");
  const [v] = await sql("SELECT accepted_by_name FROM care_agreement_versions WHERE agreement_id = $1", [ids.amc]);
  assert.equal(v.accepted_by_name, "Asha Alpha");

  // History is frozen in the database itself.
  await rejects("UPDATE care_agreement_versions SET fee_minor = 1 WHERE agreement_id = $1", [ids.amc], /versions are frozen/);
  await rejects("UPDATE care_terms SET ends_on = ends_on + 30 WHERE id = $1", [ids.term1], /confirmed AMC term cannot be changed/);
  await rejects("DELETE FROM allowance_entries WHERE term_id = $1", [ids.term1], /./);
  await rejects("INSERT INTO care_terms (id, agreement_id, version_id, number, starts_on, ends_on, status, updated_at) SELECT 'overlap1', agreement_id, version_id, 9, starts_on + 10, ends_on + 10, 'PENDING', now() FROM care_terms WHERE id = $1", [ids.term1], /care_terms_no_overlap/);

  // Another client gets their own price, and a 29 February start ends on 28 February.
  await page.goto(`${BASE}/admin/clients/${ids.b}?tab=care`);
  await page.click("button:has-text('Add website or asset')");
  await page.fill("#na-name", "Beta shop");
  await page.locator('form:has(#na-name) button:text-is("Add")').click();
  await page.waitForURL(/\/admin\/care\/assets\//);
  await page.goto(`${BASE}/admin/care/amc/new?clientId=${ids.b}`);
  assert.equal(await page.inputValue("#amc-fee"), "3500", "new offers use the new default");
  await page.fill("#amc-fee", "2500");
  await page.fill("#amc-startsOn", "2028-02-29");
  await page.click("button:has-text('Save draft AMC')");
  await page.waitForURL(/\/admin\/care\/amc\/[^/?]+\?done=created/);
  const bAmc = new URL(page.url()).pathname.split("/").pop();
  const [bt] = await sql("SELECT t.starts_on, t.ends_on, v.fee_minor::text AS fee FROM care_terms t JOIN care_agreement_versions v ON v.id = t.version_id WHERE t.agreement_id = $1", [bAmc]);
  assert.deepEqual([ymdOf(bt.starts_on), ymdOf(bt.ends_on), bt.fee], ["2028-02-29", "2029-02-28", "250000"]);
  assert.equal((await agent("203.0.113.20").get(`/admin/care/amc/${bAmc}`)).status >= 300, true);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("care: update requests reserve, use and give back the yearly allowance, and can never overspend it", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  // The client asks on WhatsApp; the owner records each request under the client's name.
  const asha = await contactId("asha@alpha.example.test");
  const fill = async (title, description) => {
    await page.goto(`${BASE}/admin/care/requests`);
    if (!(await page.locator("#wu-title").isVisible())) await page.click("summary:has-text('Record a request from WhatsApp')");
    await page.selectOption("#wu-contactId", asha);
    await page.fill("#wu-title", title);
    await page.fill("#wu-description", description);
    await page.click("button:has-text('Record request')");
  };
  const submit = async (title) => {
    await fill(title, "Please change the opening hours on the contact page to 9 to 6.");
    await page.waitForURL(/\/admin\/care\/requests\/[^/?]+\?done=recorded/);
    return new URL(page.url()).pathname.split("/").pop();
  };
  const reply = async (id, outcome, note) => {
    await page.goto(`${BASE}/admin/care/requests/${id}`);
    await page.click("button:has-text('The client replied on WhatsApp')");
    await page.selectOption("#wr-outcome", outcome);
    await page.fill("#wr-note", note);
    await page.click("button:has-text('Record reply')");
    await page.waitForURL(/done=reply/);
  };
  await fill("Hours", "Log in with password: alpha123 and change the hours.");
  await page.waitForSelector("text=Passwords, codes and keys are never stored here.");
  const r1 = await submit("Update opening hours");
  const remaining = async () => { const rows = await sql("SELECT kind, sum(units)::int AS n FROM allowance_entries WHERE term_id = $1 GROUP BY kind", [ids.term1]); const g = (k) => rows.find((r) => r.kind === k)?.n ?? 0; return g("GRANT") + g("ADJUST") - (g("RESERVE") - g("RELEASE")); };

  // Review, then classify as a minor update: one update is reserved.
  await page.goto(`${BASE}/admin/care/requests/${r1}`);
  await page.click("button:has-text('Start reviewing')");
  await page.waitForSelector("text=Marked under review.");
  await page.click("button:has-text('Decide how to treat it')");
  await page.selectOption("#cl-classification", "MINOR");
  await page.click("button:has-text('Save decision')");
  await page.waitForSelector("text=Decision saved and the client was told.");
  assert.equal(await remaining(), 3);

  // Work, client review with a change, then approval: the update is used and recorded as maintenance.
  await page.click("button:has-text('Start work')");
  await page.click("form:has(#st-start-note) button:has-text('Start work')");
  await page.waitForSelector("text=Work started.");
  await page.click("button:has-text('Send for client review')");
  await page.fill("#st-ready-note", "Hours changed on the contact page.");
  await page.click("form:has(#st-ready-note) button:has-text('Send for client review')");
  await page.waitForSelector("text=Sent to the client to review.");
  await reply(r1, "changes", "Saturday is missing.");
  assert.equal((await sql("SELECT status FROM update_requests WHERE id = $1", [r1]))[0].status, "IN_PROGRESS");
  await page.goto(`${BASE}/admin/care/requests/${r1}`);
  await page.click("button:has-text('Send for client review')");
  await page.fill("#st-ready-note", "Saturday added.");
  await page.click("form:has(#st-ready-note) button:has-text('Send for client review')");
  await page.waitForURL(/done=ready/);
  assert.equal((await sql("SELECT status FROM update_requests WHERE id = $1", [r1]))[0].status, "READY_FOR_REVIEW");
  await reply(r1, "approved", "Looks good, thank you.");
  const [done1] = await sql("SELECT status, complimentary FROM update_requests WHERE id = $1", [r1]);
  assert.deepEqual([done1.status, done1.complimentary], ["COMPLETED", true]);
  assert.equal((await sql("SELECT count(*)::int AS n FROM allowance_entries WHERE request_id = $1 AND kind = 'CONSUME'", [r1]))[0].n, 1);
  assert.equal((await sql("SELECT count(*)::int AS n FROM maintenance_activities WHERE request_id = $1 AND source = 'request'", [r1]))[0].n, 1);
  assert.equal(await remaining(), 3);

  // A request the client cancels on WhatsApp is declined, and gives its reserved update back.
  const r2 = await submit("New team photo");
  await page.goto(`${BASE}/admin/care/requests/${r2}`);
  await page.click("button:has-text('Decide how to treat it')");
  await page.click("button:has-text('Save decision')");
  await page.waitForSelector("text=Decision saved");
  assert.equal(await remaining(), 2);
  await page.click("button:has-text('Decline')");
  await page.fill("#st-reject-note", "The client cancelled this on WhatsApp.");
  await page.click("form:has(#st-reject-note) button:has-text('Decline')");
  await page.waitForSelector("text=Declined. The client was told why.");
  assert.equal(await remaining(), 3, "cancelling returns the update");

  // A correction needs a reason; the allowance can never drop below what is used.
  await page.goto(`${BASE}/admin/care/amc/${ids.amc}`);
  await page.click("button:has-text('Correct the allowance')");
  await page.fill("#adj-units", "-2");
  await page.click("button:has-text('Save correction')");
  await page.waitForSelector("text=Say why, for the record.");
  await page.fill("#adj-reason", "Agreed two updates were used before this record.");
  await page.click("button:has-text('Save correction')");
  await page.waitForSelector("text=Allowance corrected");
  assert.equal(await remaining(), 1);

  // Two requests decided at the same moment with one update left: exactly one gets it.
  const r3 = await submit("Swap hero image");
  const r4 = await submit("Fix footer typo");
  const p2 = await ctx.newPage();
  for (const [pg, id] of [[page, r3], [p2, r4]]) { await pg.goto(`${BASE}/admin/care/requests/${id}`); await pg.click("button:has-text('Decide how to treat it')"); await pg.selectOption("#cl-classification", "MINOR"); }
  await Promise.all([page.click("button:has-text('Save decision')"), p2.click("button:has-text('Save decision')")]);
  await Promise.all([page, p2].map((pg) => pg.locator("text=Decision saved").or(pg.locator("text=No complimentary updates are left this AMC year.")).first().waitFor()));
  const states = await sql("SELECT status FROM update_requests WHERE id = ANY($1) ORDER BY status", [[r3, r4]]);
  assert.deepEqual(states.map((s) => s.status).sort(), ["ACCEPTED", "SUBMITTED"], "one accepted, one left for a decision");
  assert.equal(await remaining(), 0, "never below zero");

  // The other becomes a major update: a draft quotation, then a correction, then declined.
  const loser = (await sql("SELECT id FROM update_requests WHERE id = ANY($1) AND status = 'SUBMITTED'", [[r3, r4]]))[0].id;
  await page.goto(`${BASE}/admin/care/requests/${loser}`);
  await page.click("button:has-text('Decide how to treat it')");
  await page.selectOption("#cl-classification", "MAJOR");
  await page.click("button:has-text('Save decision')");
  await page.waitForURL(/\/admin\/offers\/[^/?]+\?from=request/);
  const [q] = await sql("SELECT o.kind, o.status, u.status AS rs FROM update_requests u JOIN offers o ON o.id = u.offer_id WHERE u.id = $1", [loser]);
  assert.deepEqual([q.kind, q.status, q.rs], ["QUOTATION", "DRAFT", "AWAITING_QUOTE_APPROVAL"]);
  await page.goto(`${BASE}/admin/care/requests/${loser}`);
  await page.click("button:has-text('Reconsider the decision')");
  await page.fill("#ro-note", "Quoting the wrong scope.");
  await page.click("button:has-text('Reopen')");
  await page.waitForSelector("text=Decision reopened.");
  await page.click("button:has-text('Decline')");
  await page.fill("#st-reject-note", "This needs a new page design, which is a separate project.");
  await page.click("form:has(#st-reject-note) button:has-text('Decline')");
  await page.waitForSelector("text=Declined. The client was told why.");

  // Requests are private to their client.
  await sql("INSERT INTO update_requests (id, reference, client_id, title, description, status, priority, updated_at) VALUES ('ur_beta_private', 'WB-UR-9999', $1, 'Beta secret', 'Beta only request text', 'SUBMITTED', 'NORMAL', now())", [ids.b]);
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  assert.doesNotMatch(await page.textContent("main"), /Beta secret/);
  assert.equal((await agent().get(`/admin/care/requests/${r1}`)).status >= 300, true);
  await rejects("DELETE FROM update_requests WHERE id = $1", [r1], /./);
  await rejects("UPDATE update_request_events SET note = 'x' WHERE request_id = $1", [r1], /./);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("care: renewals remind once, a paid invoice never renews by itself, and WhatsApp is only sent when the owner confirms", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await ctx.route("https://wa.me/**", (route) => route.fulfill({ status: 200, contentType: "text/html", body: "<title>WhatsApp stand-in</title>" }));

  // The daily run records the 30 day reminder once, however often the tick runs. It already ran today
  // before these records existed, so its key is moved aside to stand in for the next day.
  const nextDay = () => sql("UPDATE jobs SET dedupe_key = dedupe_key || ':' || id WHERE type = 'care.daily' AND dedupe_key NOT LIKE '%:%:%'");
  await nextDay();
  await tick(); await tick(); await tick();
  await until(async () => (await sql("SELECT count(*)::int AS n FROM renewal_reminders WHERE renewal_id = $1", [ids.domainRenewal]))[0].n > 0, 20_000, "the reminder");
  await tick();
  await nextDay();
  await tick(); await tick();
  const reminders = await sql("SELECT offset_days, audience FROM renewal_reminders WHERE renewal_id = $1 AND audience = 'admin'", [ids.domainRenewal]);
  assert.deepEqual(reminders.map((r) => [r.offset_days, r.audience]), [[30, "admin"]]);
  assert.equal((await sql("SELECT count(*)::int AS n FROM notifications WHERE href = $1", [`/admin/renewals/${ids.domainRenewal}`]))[0].n, 1);
  await rejects("INSERT INTO renewal_reminders (id, renewal_id, offset_days, audience) VALUES ('dup1', $1, 30, 'admin')", [ids.domainRenewal], /unique|duplicate/i);

  // Invoice the domain renewal; paying it only marks it paid, waiting for the owner to renew and confirm.
  await page.goto(`${BASE}/admin/renewals/${ids.domainRenewal}`);
  await page.click("button:has-text('Draft the invoice')");
  await page.click("form:has(input[name=renewalIds]) button:has-text('Draft invoice')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?drafted=renewal/);
  const domInv = new URL(page.url()).pathname.split("/").pop();
  const items = await sql("SELECT name AS description, unit_minor::text AS unit FROM invoice_items WHERE invoice_id = $1", [domInv]);
  assert.equal(items.length, 1);
  assert.match(items[0].description, /alpha-test\.example/);
  assert.equal(items[0].unit, "95000");
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=The client has been emailed a secure link to view and pay it.");
  const [{ total }] = await sql("SELECT total_minor::text AS total FROM invoices WHERE id = $1", [domInv]);
  await page.click("button:has-text('Record a payment')");
  await page.selectOption("#rp-method", "CASH");
  await page.fill("#rp-amount", String(Number(total) / 100));
  await page.click("button:has-text('Record payment')");
  await page.waitForSelector("text=Payment recorded.");
  let [rn] = await sql("SELECT status FROM renewals WHERE id = $1", [ids.domainRenewal]);
  assert.equal(rn.status, "PAID");
  assert.equal(ymdOf((await sql("SELECT expires_on FROM care_services WHERE id = $1", [ids.domain]))[0].expires_on), plusDays(20), "payment does not change the expiry");

  // The owner confirms with the provider's new date and where it was seen.
  await page.goto(`${BASE}/admin/renewals/${ids.domainRenewal}`);
  assert.ok((await page.textContent("main")).includes("Renew with the provider, then confirm the new date"));
  await page.click("button:has-text('Confirm renewed')");
  await page.fill("#cf-newExpiresOn", plusDays(10));
  await page.fill("#cf-evidence", "Registrar dashboard, order 4471");
  await page.click("button:has-text('Confirm renewal')");
  await page.waitForSelector(".field-error:has-text('After')");
  const since = new Date();
  await page.fill("#cf-newExpiresOn", plusDays(385));
  await page.click("button:has-text('Confirm renewal')");
  await page.waitForSelector("text=Renewal confirmed.");
  [rn] = await sql("SELECT status, new_expires_on, evidence FROM renewals WHERE id = $1", [ids.domainRenewal]);
  assert.deepEqual([rn.status, ymdOf(rn.new_expires_on), rn.evidence], ["COMPLETED", plusDays(385), "Registrar dashboard, order 4471"]);
  const [nextRn] = await sql("SELECT id, due_on, status FROM renewals WHERE service_id = $1 AND status = 'UPCOMING'", [ids.domain]);
  assert.equal(ymdOf(nextRn.due_on), plusDays(385));
  await waitForMail("asha@alpha.example.test", since, (m) => m.subject === "Domain renewed: alpha-test.example");
  assert.equal((await sql("SELECT count(*)::int AS n FROM notifications WHERE href = $1 AND resolved_at IS NULL", [`/admin/renewals/${ids.domainRenewal}`]))[0].n, 0, "its alerts are resolved");

  // An email reminder from the template, previewed and edited, with its delivery status.
  await sql("UPDATE clients SET whatsapp = '+91 98765 43210' WHERE id = $1", [ids.a]);
  await page.goto(`${BASE}/admin/renewals/${nextRn.id}`);
  const body = await page.inputValue("#em-body");
  assert.match(body, /alpha-test\.example/);
  assert.doesNotMatch(body, /\{[a-z_]+\}/, "every variable is filled in");
  await page.fill("#em-subject", "Your domain renews next year");
  await page.click("button:has-text('Preview')");
  assert.ok(await shown(page, "text=Your domain renews next year"));
  const mailSince = new Date();
  await page.click("button:has-text('Send email')");
  await page.waitForSelector("text=Email queued.");
  await tick();
  await waitForMail("asha@alpha.example.test", mailSince, (m) => m.subject === "Your domain renews next year");
  await tick();
  const [em] = await sql("SELECT c.status, e.status AS delivery FROM communications c JOIN email_messages e ON e.id = c.email_id WHERE c.renewal_id = $1", [nextRn.id]);
  assert.deepEqual([em.status, em.delivery], ["QUEUED", "SENT"]);

  // WhatsApp: opening the chat is recorded as opened, never as sent, until the owner says so.
  await page.click("[role=tab]:has-text('WhatsApp')");
  assert.match(await page.inputValue("#wa-text"), /alpha-test\.example/);
  const [popup] = await Promise.all([page.waitForEvent("popup"), page.click("button:has-text('Open WhatsApp')")]);
  await popup.waitForURL(/wa\.me\/\d{10,15}\?text=/);
  await popup.close();
  await page.waitForSelector("text=It is only marked as sent once you confirm");
  let [wa] = await sql("SELECT id, status, to_address FROM communications WHERE renewal_id = $1 AND channel = 'WHATSAPP'", [nextRn.id]);
  assert.equal(wa.status, "OPENED");
  assert.match(wa.to_address, /^\+\d{10,15}$/);
  await page.click("button:has-text('I sent it')");
  await until(async () => (await sql("SELECT status FROM communications WHERE id = $1", [wa.id]))[0].status === "CONFIRMED", 10_000, "confirmation");
  await page.reload();
  assert.ok(await shown(page, "text=Sent (you confirmed)"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("care: maintenance is recorded only when really done, reports show only real records, and Excel exports are safe", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Record work')");
  await page.fill("#act-title", "Checked the contact form delivers");
  await page.fill("#act-outcome", "Form delivered to the inbox in 20 seconds.");
  await page.selectOption("#act-category", "forms");
  await page.click("button:has-text('Record work')");
  await page.waitForSelector("text=Confirm this work was really done.");
  await page.fill("#act-performedOn", plusDays(3));
  await page.check("#act-confirm");
  await page.click("button:has-text('Record work')");
  await page.waitForSelector("text=Record work after it is done, not in advance.");
  await page.fill("#act-performedOn", plusDays(0));
  await page.check("#act-confirm");
  await page.click("button:has-text('Record work')");
  await page.waitForURL(/tab=care&done=activity/);
  await page.waitForSelector("text=Work recorded in the maintenance history.");
  await page.click("button:has-text('Record work')");
  await page.fill("#act-title", "Internal: reviewed hosting bill");
  await page.uncheck("#act-clientVisible");
  await page.check("#act-confirm");
  await page.click("button:has-text('Record work')");
  await page.waitForURL(/done=activity/);
  const [act] = await sql("SELECT id, term_id FROM maintenance_activities WHERE title = 'Checked the contact form delivers'");
  assert.equal(act.term_id, ids.term1, "work is linked to the AMC year it was done in");
  await rejects("UPDATE maintenance_activities SET title = 'Edited' WHERE id = $1", [act.id], /cannot be edited/);
  await rejects("DELETE FROM maintenance_activities WHERE id = $1", [act.id], /cannot be deleted/);

  // A report built from the records, with honest gaps, published to the client's documents.
  await page.goto(`${BASE}/admin/clients/${ids.a}?tab=care`);
  await page.click("button:has-text('Draft a report')");
  await page.fill("#cr-periodEnd", plusDays(0));
  await page.click("button:has-text('Draft report')");
  await page.waitForURL(/\/admin\/care\/reports\/[^/?]+\?done=created/);
  const reportId = new URL(page.url()).pathname.split("/").pop();
  const draft = await page.textContent("main");
  for (const s of ["Checked the contact form delivers", "Not checked in this period", "Broken links", "Update opening hours", "alpha-test.example"]) assert.ok(draft.includes(s), `report shows ${s}`);
  assert.doesNotMatch(draft, /reviewed hosting bill/);
  await page.fill("#rp-summary", "A quiet month. The contact form was tested and the opening hours were updated.");
  await page.click("button:text-is('Save')");
  await page.waitForSelector("text=Saved.");
  const since = new Date();
  await page.click("button:has-text('Publish and tell the client')");
  await page.waitForSelector("text=Published.");
  const [rep] = await sql("SELECT r.status, d.type, d.client_id FROM care_reports r JOIN documents d ON d.id = r.document_id WHERE r.id = $1", [reportId]);
  assert.deepEqual([rep.status, rep.type, rep.client_id], ["PUBLISHED", "CARE_REPORT", ids.a]);
  await waitForMail("asha@alpha.example.test", since, (m) => m.subject.startsWith("Your website care report"));
  await rejects("DELETE FROM care_reports WHERE id = $1", [reportId], /./);

  // The bulk workbook: filtered, one sheet per record type, matching client references, formulas neutralised, nothing secret.
  await page.goto(`${BASE}/admin/care/export`);
  assert.ok(await shown(page, "text=Download Excel workbook"));
  const x = await admin.get("/api/admin/care/export?filter=amc");
  assert.equal(x.status, 200);
  assert.match(x.headers.get("content-type") ?? "", /spreadsheetml/);
  const wb = readXlsx(x.bytes);
  assert.deepEqual(wb.names, ["Client Directory", "Websites", "Domains", "Hosting and Services", "AMC Agreements", "AMC Years", "Upcoming Renewals", "Renewal History", "Maintenance Activities", "Update Requests", "Invoices", "Payments"]);
  const dir = wb.sheets["Client Directory"];
  assert.equal(dir.length, 2, "only clients with an active AMC");
  const ref = (await sql("SELECT reference FROM clients WHERE id = $1", [ids.a]))[0].reference;
  assert.equal(dir[1][0], ref);
  for (const n of ["Websites", "Domains", "AMC Agreements", "Maintenance Activities", "Update Requests"]) assert.ok(wb.sheets[n].slice(1).every((r) => r[0] === ref), `${n} rows carry the client reference`);
  assert.ok(wb.sheets.Domains.some((r) => r.includes("alpha-test.example")));
  const amcRow = wb.sheets["AMC Agreements"][1];
  assert.ok(amcRow.includes("Active") && amcRow.includes("300000") === false, "money is a number in rupees, not paise");
  assert.ok(amcRow.includes("3000"));
  const flat = Object.values(wb.parts).join(" ");
  assert.doesNotMatch(flat, /<f>/, "no formulas");
  assert.match(flat, /&apos;=HYPERLINK|'=HYPERLINK/, "a formula typed into a field is stored as text");
  assert.doesNotMatch(flat, /Built in the 2026 project|Beta Test Foods|hunter2/, "no internal notes, other clients or account references");
  const sel = await admin.get(`/api/admin/care/export?filter=selected&ids=${ids.b}`);
  assert.equal(readXlsx(sel.bytes).sheets["Client Directory"].length, 2);
  assert.equal((await admin.get("/api/admin/care/export?filter=selected")).status, 400);
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE action = 'care.clients_exported'"))[0].n >= 2, true);
  for (const p of ["/api/admin/care/export", "/admin/care", "/admin/renewals", `/admin/care/requests`]) {
    const r = await agent("203.0.113.20").get(p);
    assert.ok(r.status === 404 || [303, 307].includes(r.status), `${p} signed out: ${r.status}`);
  }

  // Analytics keep expected, invoiced and collected money apart, from the records.
  await page.goto(`${BASE}/admin/care`);
  const an = await page.textContent("main");
  for (const s of ["Expected (next 12 months)", "Invoiced", "Collected", "Not guaranteed"]) assert.ok(an.includes(s), `analytics shows ${s}`);
  const [{ paid }] = await sql("SELECT sum(p.amount_minor)::text AS paid FROM payments p JOIN care_terms t ON t.invoice_id = p.invoice_id WHERE p.status = 'CONFIRMED'");
  assert.ok(an.includes(`₹${(Number(paid) / 100).toLocaleString("en-IN")}`), "collected equals the confirmed AMC payments");

  // Notifications can be dismissed without completing anything.
  await page.goto(`${BASE}/admin/notifications`);
  await page.locator("li:has-text('Website not answering') >> button:has-text('Dismiss')").first().click();
  await page.waitForTimeout(500);
  await page.goto(`${BASE}/admin/notifications?view=dismissed`);
  assert.ok((await page.textContent("main")).includes("Website not answering"));
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("every client step works by a link, for a contact with no account, and a link reaches only its own record", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  // A contact who never had a portal account.
  const ravi = "linkcontactravi000000001";
  await sql("INSERT INTO client_contacts (id, client_id, name, email, email_key, phone, designation, status, updated_at) VALUES ($1, $2, 'Ravi Link', 'ravi@alpha.example.test', 'ravi@alpha.example.test', '91234 56780', 'Director', 'INVITED', now())", [ravi, ids.a]);
  const anon = await visitorContext();
  const visitor = await anon.newPage();
  const verrors = [];
  visitor.on("pageerror", (e) => verrors.push(e.message));
  confirmDialogs(visitor);
  const tokenOf = (url) => url.split("/l/")[1];
  const hash = (t) => createHash("sha256").update(t).digest("hex");
  async function sendLink(what, contactId = ravi) {
    await page.goto(`${BASE}/admin/clients/${ids.a}?send=${what}#links`);
    assert.equal(await page.inputValue("#ln-what"), what, "the record is preselected from its own page");
    await page.selectOption("#ln-contact", contactId);
    await page.click("button:has-text('Create link')");
    const url = (await page.locator("code", { hasText: "/l/" }).first().textContent()).trim();
    return url;
  }

  // 1. A quotation, accepted by link.
  await page.goto(`${BASE}/admin/offers/new?kind=QUOTATION&clientId=${ids.a}`);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/offers\/[^/?]+\?tab=edit&created=1/);
  const offerId = new URL(page.url()).pathname.split("/").pop();
  await page.selectOption("#add-package", { label: "Starter website · ₹25,000" });
  await page.fill("#schedule", "Advance | 50\nOn launch | 50");
  await page.click("button:has-text('Save draft')");
  await page.waitForSelector("text=Draft saved.");
  await page.goto(`${BASE}/admin/offers/${offerId}`);
  await page.click("button:has-text('Send quotation')");
  await page.waitForSelector("text=Sent.");
  await page.click("a:has-text('Send to the client by link')");
  await page.waitForURL(/send=OFFER/);
  const offerUrl = await sendLink(`OFFER:${offerId}`);
  const offerToken = tokenOf(offerUrl);
  // A file link can never be used for a quotation, and Nobody yet is not offered for one.
  assert.equal(await page.locator("#ln-contact option[value='']").count(), 0, "someone named must answer a quotation");

  await visitor.goto(offerUrl);
  assert.ok(await shown(visitor, "text=Starter website"));
  await visitor.click("button:text-is('Accept')");
  assert.equal(await visitor.inputValue("#fullName"), "Ravi Link", "the link knows who it was sent to");
  await visitor.check("input[name=consent]");
  await visitor.click("button:has-text('Accept quotation')");
  await visitor.waitForSelector("text=Your acceptance is recorded");
  const [acc] = await sql("SELECT o.status, v.responded_by_id, v.response FROM offers o JOIN offer_versions v ON v.id = o.accepted_version_id WHERE o.id = $1", [offerId]);
  assert.equal(acc.status, "ACCEPTED");
  assert.equal(acc.responded_by_id, null, "no account was needed");
  assert.equal(acc.response.fullName, "Ravi Link");
  const [ol] = await sql("SELECT completed_at, open_count FROM client_links WHERE token_hash = $1", [hash(offerToken)]);
  assert.ok(ol.completed_at, "the link is done once the quotation is answered");
  await visitor.reload();
  assert.ok(await shown(visitor, "text=Accepted by"));
  assert.equal(await visitor.locator("button:text-is('Accept')").count(), 0);

  // A link opens only its own record's files: the brand guide of the same client is refused.
  const vanon = agent("203.0.113.41");
  assert.equal((await vanon.get(`/api/links/${offerToken}/files/linktestfile0000000000001`)).status, 404);
  const [{ file_id: offerPdf }] = await sql("SELECT dv.file_id FROM offer_versions v JOIN document_versions dv ON dv.id = v.document_version_id WHERE v.offer_id = $1", [offerId]);
  if (offerPdf) assert.notEqual((await vanon.get(`/api/links/${offerToken}/files/${offerPdf}`)).status, 404, "its own PDF opens");

  // 2. An agreement, signed by link with the emailed code. Only signers may get its link.
  ids.ldoc = await sharedWelcomeDoc(page, ids.a);
  await page.click("a:has-text('Request signatures')");
  await page.waitForURL(/\/admin\/signatures\/new/);
  for (const box of await page.locator("input[name=contactIds]").all()) await box.uncheck();
  await page.check(`input[name=contactIds][value=${ravi}]`);
  await page.click("button:has-text('Send for signature')");
  await page.waitForURL(/\/admin\/signatures\/[^/?]+\?sent=1/);
  const srId = new URL(page.url()).pathname.split("/").pop();
  await page.goto(`${BASE}/admin/clients/${ids.a}?send=SIGNATURE:${srId}#links`);
  assert.deepEqual(await page.locator("#ln-contact option").evaluateAll((os) => os.map((o) => o.value)), [ravi], "only the signer is offered");
  const signUrl = await sendLink(`SIGNATURE:${srId}`);
  await visitor.goto(signUrl);
  assert.ok(await shown(visitor, "text=How we work together"));
  await visitor.click("label:has-text('Formal')");
  await visitor.check("label:has-text('I agree to sign') input[type=checkbox]");
  const codeSince = new Date();
  await visitor.click("button:has-text('Continue to sign')");
  await visitor.waitForSelector("#code");
  const codeMail = await waitForMail("ravi@alpha.example.test", codeSince, (m) => /is your signing code$/.test(m.subject));
  await visitor.fill("#code", codeMail.subject.slice(0, 6));
  await visitor.click("button:has-text('Sign client welcome')");
  await visitor.waitForSelector("h2:has-text('You have signed')");
  const [sig] = await sql("SELECT s.status, s.user_id, r.legal_name, r.verified_email FROM signatories s JOIN signature_records r ON r.signatory_id = s.id WHERE s.request_id = $1 AND s.contact_id = $2", [srId, ravi]);
  assert.deepEqual([sig.status, sig.user_id, sig.legal_name, sig.verified_email], ["SIGNED", null, "Ravi Link", "ravi@alpha.example.test"]);
  assert.ok((await sql("SELECT completed_at FROM client_links WHERE token_hash = $1", [hash(tokenOf(signUrl))]))[0].completed_at);

  // 3. The advance invoice, paid by bank transfer reported through its link.
  await page.goto(`${BASE}/admin/invoices/new?offerId=${offerId}`);
  await page.click("label:has-text('Advance (50%)')");
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/\/admin\/invoices\/[^/?]+\?created=1/);
  const invId = new URL(page.url()).pathname.split("/").pop();
  await page.click("button:has-text('Issue invoice')");
  await page.waitForSelector("text=Issued as");
  const invUrl = await sendLink(`INVOICE:${invId}`);
  await visitor.goto(invUrl);
  assert.ok(await shown(visitor, "text=Already paid?"));
  await visitor.fill("#mp-amount", "1000");
  await visitor.fill("#mp-ref", "UTR9988776655");
  await visitor.setInputFiles("#mp-proof", proofFile());
  await visitor.click("button:has-text('Tell us about this payment')");
  await visitor.waitForSelector("text=We will check our bank records");
  const [pay] = await sql("SELECT status, amount_minor::text AS amount, source FROM payments WHERE invoice_id = $1", [invId]);
  assert.deepEqual([pay.status, pay.amount, pay.source], ["SUBMITTED", "100000", "CLIENT"], "reported, never counted as paid by itself");
  const [il] = await sql("SELECT completed_at FROM client_links WHERE token_hash = $1", [hash(tokenOf(invUrl))]);
  assert.equal(il.completed_at, null, "an invoice link stays open until the invoice is paid");

  // 4. Onboarding, filled in by Beta's contact, who has no account at all.
  const [{ id: betaContact }] = await sql("SELECT id FROM client_contacts WHERE client_id = $1 AND status <> 'DISABLED' ORDER BY created_at LIMIT 1", [ids.b]);
  await sql("INSERT INTO onboarding_forms (id, client_id, service, updated_at) VALUES ('linkformbeta0000000000001', $1, 'general', now()) ON CONFLICT (client_id, service) DO UPDATE SET status = 'PENDING'", [ids.b]);
  const [{ id: formId }] = await sql("SELECT id FROM onboarding_forms WHERE client_id = $1 AND service = 'general'", [ids.b]);
  await page.goto(`${BASE}/admin/clients/${ids.b}?send=ONBOARDING:${formId}#links`);
  await page.selectOption("#ln-contact", betaContact);
  await page.click("button:has-text('Create link')");
  const formUrl = (await page.locator("code", { hasText: "/l/" }).first().textContent()).trim();
  await visitor.goto(formUrl);
  await visitor.fill("#ob-about", "We run a cafe.");
  await visitor.click("button:has-text('Save and finish later')");
  await visitor.waitForSelector("text=Saved.");
  await visitor.reload();
  assert.equal(await visitor.inputValue("#ob-about"), "We run a cafe.", "a draft is kept");
  await visitor.fill("#ob-audience", "Students nearby.");
  await visitor.fill("#ob-goals", "More orders.");
  await fillBusiness(visitor);
  await signForm(visitor, "Bala Beta");
  await visitor.click("button:has-text('Send in')");
  await visitor.waitForSelector("text=Your answers are with us");
  const [form] = await sql("SELECT status, submitted_by_name, submitted_by_id FROM onboarding_forms WHERE id = $1", [formId]);
  assert.equal(form.status, "SUBMITTED");
  assert.ok(form.submitted_by_name, "recorded with the name of the person the link was sent to");

  // A used link cannot act again, and a link for one client never shows another's record.
  await visitor.goto(offerUrl);
  assert.ok(await shown(visitor, "text=Accepted by"));
  await sql("UPDATE offers SET client_id = $1 WHERE id = $2", [ids.b, offerId]);
  assert.match((await vanon.get(`/l/${offerToken}`)).text, /This is no longer available/);
  await sql("UPDATE offers SET client_id = $1 WHERE id = $2", [ids.a, offerId]);

  // The admin sees each link and its state.
  await page.goto(`${BASE}/admin/clients/${ids.a}#links`);
  for (const label of ["Quotation:", "Agreement to sign:", "Invoice:"]) assert.ok(await shown(page, `#links li:has-text('${label}')`), `${label} listed`);
  assert.deepEqual(errors, []);
  assert.deepEqual(verrors, [], "no errors on the client's link pages");
  await anon.close();
  await ctx.close();
});

test("a new client is welcomed by WhatsApp and email, and requests from WhatsApp are recorded and tracked", async () => {
  const { ctx, page, errors } = await adminPage();
  confirmDialogs(page);
  // Welcome: the onboarding link, a WhatsApp message ready to send, and the email.
  const since = new Date();
  await page.goto(`${BASE}/admin/clients/new`);
  await page.fill("#contactName", "Gita Gamma");
  await page.fill("#contactEmail", "gita@gamma.example.test");
  await page.fill("#companyName", "Gamma Welcome Works");
  await page.fill("#contactWhatsapp", "98765 43210");
  await page.click("text=Websites");
  await page.click("button:has-text('Register client')");
  await page.waitForURL(/\/admin\/clients\/[^/?]+\?created=1/);
  const gamma = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=Next, send the welcome message below."));
  await page.click("button:has-text('Prepare welcome message')");
  await page.waitForSelector("text=Welcome ready, and emailed.");
  const url = (await page.locator("#welcome code").textContent()).trim();
  assert.match(url, /\/l\/[A-Za-z0-9_-]{43}$/);
  const [gc] = await sql("SELECT whatsapp FROM client_contacts WHERE client_id = $1", [gamma]);
  assert.equal(gc.whatsapp, "98765 43210", "the WhatsApp number typed on the new client form is kept");
  const href = decodeURIComponent(await page.locator("a:has-text('Open welcome in WhatsApp')").getAttribute("href"));
  assert.match(href, /^https:\/\/wa\.me\/919876543210\?text=Hello Gita, welcome to Works Beyond/);
  assert.ok(href.includes(url), "the WhatsApp message carries the onboarding link");
  const [cl] = await sql("SELECT welcomed_at FROM clients WHERE id = $1", [gamma]);
  assert.ok(cl.welcomed_at);
  const [ln] = await sql("SELECT purpose, emailed_at, whatsapp_opened_at FROM client_links WHERE client_id = $1 ORDER BY created_at DESC LIMIT 1", [gamma]);
  assert.equal(ln.purpose, "ONBOARDING");
  assert.ok(ln.emailed_at);
  assert.equal(ln.whatsapp_opened_at, null, "never marked as sent on WhatsApp just because it was prepared");
  await tick();
  const mail = await waitForMail("gita@gamma.example.test", since, (m) => /Welcome to Works Beyond/.test(m.subject));
  assert.ok(mail.text.includes(url), "the email carries the same link");
  const anon = await visitorContext();
  const v = await anon.newPage();
  await v.goto(url);
  assert.ok(await shown(v, "button:has-text('Send in')"), "the welcome link opens the onboarding form");
  await anon.close();
  await page.reload();
  assert.ok(await shown(page, "text=Welcome prepared on"));

  // A support question that came in on WhatsApp.
  const [beta] = await sql("SELECT id, name FROM client_contacts WHERE client_id = $1 AND status <> 'DISABLED' ORDER BY is_primary DESC LIMIT 1", [ids.b]);
  await page.goto(`${BASE}/admin/support`);
  if (!(await page.locator("#wa-subject").isVisible())) await page.click("summary:has-text('Record a request from WhatsApp')");
  await page.selectOption("#wa-contactId", beta.id);
  await page.selectOption("#wa-category", "ISSUE");
  await page.fill("#wa-subject", "Contact form not sending");
  await page.fill("#wa-body", "Hi, our contact form shows an error since yesterday.");
  await page.click("button:has-text('Record request')");
  await page.waitForURL(/\/admin\/support\/[^/?]+\?recorded=1/);
  assert.ok(await shown(page, "text=recorded from WhatsApp"));
  const supportId = new URL(page.url()).pathname.split("/").pop();
  const [sr] = await sql("SELECT r.client_id, m.via, m.author_role, m.author_name FROM support_requests r JOIN support_messages m ON m.request_id = r.id WHERE r.id = $1", [supportId]);
  assert.equal(sr.client_id, ids.b, "the client comes from the contact");
  assert.deepEqual([sr.via, sr.author_role, sr.author_name], ["WHATSAPP", "CLIENT", beta.name]);
  await page.fill("#rp-body", "Thanks, we are looking at it.");
  await page.selectOption("#rp-status", "WAITING_ON_CLIENT");
  await page.click("button:has-text('Send reply')");
  await page.waitForSelector("text=Reply sent.");
  await page.click("summary:has-text('The client replied on WhatsApp')");
  await page.fill("#wr-body", "It works again now, thank you.");
  await page.click("button:has-text('Record reply')");
  await page.waitForSelector("text=Recorded. The request is open again.");
  const [st] = await sql("SELECT status FROM support_requests WHERE id = $1", [supportId]);
  assert.equal(st.status, "OPEN");
  const [audit] = await sql("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1 AND action IN ('support.recorded', 'support.reply_recorded')", [supportId]);
  assert.equal(audit.n, 2, "recording is the owner's audited action");

  // A website update asked for on WhatsApp goes through the normal review.
  await page.goto(`${BASE}/admin/care/requests`);
  if (!(await page.locator("#wu-title").isVisible())) await page.click("summary:has-text('Record a request from WhatsApp')");
  await page.selectOption("#wu-contactId", beta.id);
  await page.fill("#wu-title", "New phone number in footer");
  await page.fill("#wu-description", "Please change the footer phone number to the new office line.");
  await page.click("button:has-text('Record request')");
  await page.waitForURL(/\/admin\/care\/requests\/[^/?]+\?done=recorded/);
  const urId = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await shown(page, "text=on WhatsApp"));
  const [ur] = await sql("SELECT client_id, status, via, submitted_by_id, submitted_by_name FROM update_requests WHERE id = $1", [urId]);
  assert.deepEqual([ur.client_id, ur.status, ur.via, ur.submitted_by_id, ur.submitted_by_name], [ids.b, "SUBMITTED", "WHATSAPP", null, beta.name]);
  // A contact from another client cannot be paired with this client's website.
  const [alphaSite] = await sql("SELECT id FROM digital_assets WHERE client_id = $1 AND archived_at IS NULL LIMIT 1", [ids.a]);
  if (alphaSite) {
    await page.goto(`${BASE}/admin/care/requests`);
    if (!(await page.locator("#wu-title").isVisible())) await page.click("summary:has-text('Record a request from WhatsApp')");
    await page.selectOption("#wu-contactId", beta.id);
    await page.selectOption("#wu-assetId", alphaSite.id);
    await page.fill("#wu-title", "Mismatched website");
    await page.fill("#wu-description", "This should be refused because the site is not theirs.");
    await page.click("button:has-text('Record request')");
    assert.ok(await shown(page, "text=Not this client's website."));
  }
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the visitor's address comes from the host, never from a header the browser invents", async () => {
  const lastIp = async () => (await sql("SELECT ip FROM audit_logs WHERE action = 'system.activity_exported' ORDER BY at DESC LIMIT 1"))[0].ip;
  // The app's own header is replaced on every request: a browser that sends it is ignored.
  assert.equal((await admin.get("/api/admin/activity", { "x-wb-client-ip": "198.51.100.8" })).status, 200);
  assert.equal(await lastIp(), "203.0.113.1");
  // The admin panel shares the website's app but not its shell: no website header, footer or tags, and
  // its own strict headers.
  const page = await agent().get("/admin/sign-in");
  assert.match(page.headers.get("content-security-policy") ?? "", /'nonce-[^']+' 'strict-dynamic'/);
  assert.equal(page.headers.get("x-robots-tag"), "noindex, nofollow");
  assert.doesNotMatch(page.text, /googletagmanager|Start a project|wb-intro/);
  assert.equal((await agent().get("/portal-assets/brand/favicon.svg")).status, 200);
});

test("turning off a contact stops every link already sent to them", async () => {
  const { ctx, page, errors } = await adminPage();
  page.on("dialog", (d) => d.accept());
  const asha = await contactId("asha@alpha.example.test");
  const open = await adminLink(page, ids.a, "FILE:linktestfile0000000000001", asha);
  assert.equal((await agent("203.0.113.30").get(`/api/links/${open.split("/l/")[1]}/file`)).status, 200);
  await page.goto(`${BASE}/admin/clients/${ids.a}`, { waitUntil: "networkidle" });
  await page.locator(`li:has-text("asha@alpha.example.test") button:text-is("Turn off")`).first().click();
  await page.waitForSelector("text=Links already sent to this contact stop working.");
  assert.equal((await sql("SELECT status FROM client_contacts WHERE id = $1", [asha]))[0].status, "DISABLED");
  assert.equal((await agent("203.0.113.30").get(`/api/links/${open.split("/l/")[1]}/file`)).status, 404, "the file link stops working");
  assert.match((await agent("203.0.113.30").get(linkPath(open))).text, /This link was replaced/);
  assert.equal((await sql("SELECT count(*)::int AS n FROM client_links WHERE contact_id = $1 AND revoked_at IS NULL AND completed_at IS NULL", [asha]))[0].n, 0, "no open link is left");
  // Turned off contacts get no more emails or links.
  const since = new Date();
  await page.goto(`${BASE}/admin/clients/${ids.a}?send=FILE:linktestfile0000000000001#links`);
  assert.equal(await page.locator(`#ln-contact option[value='${asha}']`).count(), 0, "a turned off contact cannot be sent a link");
  await page.goto(`${BASE}/admin/clients/${ids.a}`, { waitUntil: "networkidle" });
  await page.locator(`li:has-text("asha@alpha.example.test") button:text-is("Turn on")`).first().click();
  await page.waitForSelector("text=Turned on.");
  assert.equal((await mailsFor("asha@alpha.example.test", since)).length, 0);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("the audit log records actions and cannot be edited or deleted", async () => {
  const c = db(); await c.connect();
  try {
    const { rows } = await c.query("SELECT action FROM audit_logs WHERE client_id = $1 ORDER BY at", [ids.a]);
    const actions = rows.map((r) => r.action);
    for (const a of ["client.created", "client.contact.disabled", "client.contact.enabled", "client.link.created"]) assert.ok(actions.includes(a), `missing ${a}`);
    await assert.rejects(c.query("UPDATE audit_logs SET action = 'x'"), /append-only/);
    await assert.rejects(c.query("DELETE FROM audit_logs"), /append-only/);
  } finally {
    await c.end();
  }
});

test("numbering stays unique under concurrent requests", async () => {
  const p = pool(10);
  try {
    const results = await Promise.all(Array.from({ length: 50 }, () => p.query(
      "INSERT INTO counters (key, value) VALUES ('test-seq', 1) ON CONFLICT (key) DO UPDATE SET value = counters.value + 1 RETURNING value")));
    const values = results.map((r) => r.rows[0].value).sort((a, b) => a - b);
    assert.deepEqual(values, Array.from({ length: 50 }, (_, i) => i + 1));
  } finally {
    await p.end();
  }
});

test("queued emails were all delivered", async () => {
  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT status, count(*)::int AS n, max(last_error) AS err FROM email_messages GROUP BY status");
  // Meeting reminders scheduled for later are expected to be waiting.
  const { rows: jobs } = await c.query("SELECT type, status, count(*)::int AS n FROM jobs WHERE status <> 'SUCCEEDED' AND dismissed_at IS NULL AND NOT (type IN ('meeting.reminder', 'signature.remind', 'project.feedback_reminder') AND run_at > now()) GROUP BY type, status");
  await c.end();
  assert.deepEqual(rows.map((r) => r.status), ["SENT"], JSON.stringify(rows));
  assert.deepEqual(jobs, []);
});

// Visual review: SCREENSHOTS=1 npm test saves key screens to test-results/ (desktop and phone).
test("client feedback sent by WhatsApp is recorded on a completed project, and only there", async () => {
  const [done] = await sql("SELECT id FROM projects WHERE status = 'COMPLETED' ORDER BY created_at LIMIT 1");
  assert.ok(done, "a completed project exists from the earlier tests");
  await sql("DELETE FROM project_feedback WHERE project_id = $1", [done.id]);
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/projects/${done.id}#feedback`);
  await page.click("#feedback button:has-text('Record feedback')");
  assert.ok(await shown(page, "#feedback .field-error:has-text('Choose a rating')"), "a rating is required");
  await page.locator("#feedback label.chip-check", { hasText: "4 of 5" }).click();
  await page.fill("#fb-comment", "Lovely work, very responsive team.");
  await page.click("#feedback button:has-text('Record feedback')");
  assert.ok(await shown(page, "#feedback blockquote:has-text('Lovely work')"), "the feedback shows on the project");
  const [fb] = await sql("SELECT rating, comment, may_quote, created_by_name FROM project_feedback WHERE project_id = $1", [done.id]);
  assert.equal(fb.rating, 4);
  assert.equal(fb.may_quote, false, "not quotable unless the client agreed");
  assert.ok(fb.created_by_name.length > 0, "who sent it is kept");
  assert.equal((await sql("SELECT count(*)::int AS n FROM audit_logs WHERE entity_id = $1 AND action = 'project.feedback.recorded'", [done.id]))[0].n, 1);
  // A project still in progress has no feedback form.
  const [open] = await sql("SELECT id FROM projects WHERE status <> 'COMPLETED' ORDER BY created_at LIMIT 1");
  if (open) {
    await page.goto(`${BASE}/admin/projects/${open.id}`);
    assert.equal(await page.locator("#feedback").count(), 0, "no feedback form before completion");
  }
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

test("screenshots of key screens", { skip: !process.env.SCREENSHOTS }, async () => {
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { cookie: admin.cookieHeader() } });
    const page = await ctx.newPage();
    for (const [name, url] of [["admin-overview", "/admin"], ["admin-clients", "/admin/clients"], ["admin-client", `/admin/clients/${ids.b}`], ["admin-new", "/admin/clients/new"], ["admin-services", "/admin/services"], ["admin-projects", "/admin/projects"], ["admin-project", `/admin/projects/${ids.pa}`], ["admin-meetings", "/admin/meetings?view=past"], ["admin-meeting", `/admin/meetings/${ids.ma}`], ["admin-documents", "/admin/documents"], ["admin-document", `/admin/documents/${ids.da}`], ["admin-templates", "/admin/templates"], ["admin-meeting-new", `/admin/meetings/new?clientId=${ids.a}`], ["admin-offers", "/admin/offers"], ["admin-offer", `/admin/offers/${ids.qa}`], ["admin-offer-edit", `/admin/offers/${ids.qa2}?tab=edit`], ["admin-proposal", `/admin/offers/${ids.pr}`], ["admin-settings", "/admin/settings"], ["admin-signatures", "/admin/signatures"], ["admin-signature", `/admin/signatures/${ids.sr}`], ["admin-signature-upload", `/admin/signatures/${ids.sr2}`], ["admin-signature-new", `/admin/signatures/new?documentId=${ids.dl}`], ["admin-invoices", "/admin/invoices"], ["admin-invoice", `/admin/invoices/${ids.inv1}`], ["admin-invoice-edit", `/admin/invoices/${ids.invDraft}`], ["admin-invoice-new", `/admin/invoices/new?offerId=${ids.qa}`], ["admin-invoice-cancelled", `/admin/invoices/${ids.invB}`], ["admin-deliverables", "/admin/deliverables"], ["admin-deliverable", `/admin/deliverables/${ids.del}`], ["admin-change", `/admin/changes/${ids.cr}`], ["admin-support", "/admin/support?view=all"], ["admin-support-request", `/admin/support/${ids.sup}`], ["admin-retainers", "/admin/retainers?view=all"], ["admin-retainer", `/admin/retainers/${ids.rt}`], ["admin-retainer-new", `/admin/retainers/new?clientId=${ids.a}`], ["admin-client-a", `/admin/clients/${ids.a}`], ["admin-onboarding", `/admin/clients/${ids.a}/onboarding/${ids.obWeb}`], ["admin-project-auto", `/admin/projects/${ids.pAuto}`], ["admin-system", "/admin/system"], ["admin-activity", "/admin/activity"], ["admin-care", "/admin/care"], ["admin-care-amc", "/admin/care/amc"], ["admin-care-requests", "/admin/care/requests"], ["admin-care-maintenance", "/admin/care/maintenance"], ["admin-care-reports", "/admin/care/reports"], ["admin-care-services", "/admin/care/services"], ["admin-renewals", "/admin/renewals"], ["admin-notifications", "/admin/notifications"], ["admin-security", "/admin/security"], ["admin-invoices-new", "/admin/invoices/new"], ["admin-templates-new", "/admin/templates/new"]]) {
      await page.goto(BASE + url);
      await page.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) console.log("overflow culprits", name, await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(-4).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)} → ${Math.round(e.getBoundingClientRect().right)}`)));
      assert.ok(overflow <= 0, `${tag} ${name} overflows by ${overflow}px`);
    }
    await ctx.close();
    const anon = await browser.newContext({ viewport: { width: w, height: h } });
    const p2 = await anon.newPage();
    for (const [name, url] of [["admin-sign-in", "/admin/sign-in"], ["link-invalid", `/l/${"x".repeat(43)}`]]) {
      await p2.goto(BASE + url);
      await p2.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
    }
    await anon.close();
  }
  // The Phase 7 PDFs: a change request and a client's approval record.
  for (const type of ["SCOPE_CHANGE_REQUEST", "DELIVERABLE_APPROVAL"]) {
    const [v] = await sql("SELECT v.id FROM document_versions v JOIN documents d ON d.id = v.document_id WHERE d.type = $1 ORDER BY v.created_at DESC LIMIT 1", [type]);
    for (let i = 0; i < 60; i++) { const [r] = await sql("SELECT pdf_status FROM document_versions WHERE id = $1", [v.id]); if (r.pdf_status === "READY") break; await tick(); await new Promise((r2) => setTimeout(r2, 500)); }
    const res = await fetch(`${BASE}/api/documents/${v.id}/pdf`, { headers: { cookie: admin.cookieHeader() } });
    assert.equal(res.status, 200);
    const fs = await import("node:fs/promises");
    await fs.writeFile(`test-results/${type.toLowerCase()}.pdf`, Buffer.from(await res.arrayBuffer()));
  }
});
