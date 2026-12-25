// End to end tests of Phase 1 against the real built app and a real PostgreSQL test database.
// Covers: security headers, route guards, sign-up lockout, admin password + TOTP, rate limits,
// client registration in the browser, invitations, client email OTP, tenant isolation,
// access revocation, audit immutability and concurrent numbering.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { ADMIN, BASE, agent, db, pool, createRunDatabase, dropRunDatabase, startServer, totp, waitForMail, mailsFor } from "./helpers.mjs";

const CHROME = process.env.CHROME_PATH ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const startedAt = new Date();
let server;
let browser;
let totpSecret;
const admin = agent("203.0.113.1");
const ids = {};

before(async () => {
  await createRunDatabase();
  server = await startServer();
  browser = await chromium.launch({ executablePath: CHROME, headless: true });
});
after(async () => {
  await browser?.close();
  if (server) { const fs = await import("node:fs/promises"); await fs.mkdir("test-results", { recursive: true }); await fs.writeFile("test-results/server.log", server.log()); }
  server?.stop();
  await new Promise((r) => setTimeout(r, 500));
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

test("pages send strict security headers with a fresh nonce", async () => {
  const a = await agent().get("/sign-in");
  const b = await agent().get("/sign-in");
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
  assert.match((await anon.get("/portal")).location, /\/sign-in$/);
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

test("email codes are never sent to admins", async () => {
  const since = new Date();
  const r = await agent("203.0.113.3").post("/api/auth/email-otp/send-verification-otp", { email: ADMIN.email, type: "sign-in" });
  assert.equal(r.status, 200, "same response as for a client");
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
  assert.ok(await page.isVisible("text=Client registered as WB-C-0001"));

  await register("Beta Test Foods", "Bala Beta", "bala@beta.example.test");
  await page.waitForURL(/created=1/);
  ids.b = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await page.isVisible("text=WB-C-0002"));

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
  assert.ok(await page.isVisible("text=WB-C-0003"));

  // Search and the directory.
  await page.goto(`${BASE}/admin/clients?q=beta`);
  assert.ok((await page.locator("text=Beta Test Foods >> visible=true").count()) > 0);
  assert.equal(await page.locator("text=Alpha Test Studio").count(), 0);

  assert.deepEqual(errors, [], "no browser or CSP errors");
  } catch (e) { await shot("register-failure"); console.log("URL at failure:", page.url(), "errors:", errors); throw e; }
  await ctx.close();
});

let inviteUrl;
test("the invitation email arrives and opening it does not use it up", async () => {
  const mail = await waitForMail("asha@alpha.example.test", startedAt, (m) => /portal/i.test(m.subject));
  inviteUrl = mail.text.match(/https?:\/\/\S+\/invite\/[A-Za-z0-9_-]+/)[0];
  assert.ok(mail.html.includes("Alpha Test Studio"));
  const anon = agent();
  assert.match((await anon.get(new URL(inviteUrl).pathname)).text, /Activate my portal/);
  assert.match((await anon.get(new URL(inviteUrl).pathname)).text, /Activate my portal/, "still valid after two views");
  assert.match((await anon.get("/invite/" + "x".repeat(43))).text, /not valid/);
});

test("the client activates the portal and signs in with an email code", async () => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto(inviteUrl);
  await page.click("button:has-text('Activate my portal')");
  await page.waitForURL(/\/sign-in\?activated=1/);
  assert.equal(await page.inputValue("#email"), "asha@alpha.example.test");

  const since = new Date();
  await page.click("button:has-text('Email me a sign in code')");
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => /code/i.test(m.subject));
  const code = mail.text.match(/\b\d{6}\b/)[0];
  await page.fill("#code", code);
  await page.click("button:has-text('Sign in')");
  await page.waitForURL(`${BASE}/portal`);
  assert.ok(await page.isVisible("text=Welcome, Asha."));
  assert.ok(await page.isVisible("text=Alpha Test Studio"));
  await ctx.close();

  // Used invitation.
  assert.match((await agent().get(new URL(inviteUrl).pathname)).text, /Already activated/);
  // Admin was notified in app and by email.
  await waitForMail(process.env.ADMIN_NOTIFICATION_EMAIL, startedAt, (m) => /activated/i.test(m.subject));
  assert.match((await admin.get("/admin/notifications")).text, /Asha Alpha activated the portal/);
});

const clientA = agent("203.0.113.20");
test("a client sees only their own company and cannot reach the admin panel", async () => {
  const since = new Date();
  await clientA.post("/api/auth/email-otp/send-verification-otp", { email: "asha@alpha.example.test", type: "sign-in" });
  const code = (await waitForMail("asha@alpha.example.test", since, (m) => /code/i.test(m.subject))).text.match(/\b\d{6}\b/)[0];
  assert.equal((await clientA.post("/api/auth/sign-in/email-otp", { email: "asha@alpha.example.test", otp: code })).status, 200);

  const home = await clientA.get("/portal/company");
  assert.equal(home.status, 200);
  assert.match(home.text, /Alpha Test Studio/);
  assert.doesNotMatch(home.text, /Beta Test Foods|bala@beta/);
  assert.doesNotMatch(home.text, /Internal notes/);

  for (const p of ["/admin", "/admin/clients", `/admin/clients/${ids.b}`, `/admin/clients/${ids.a}`]) {
    const r = await clientA.get(p);
    assert.ok([303, 307].includes(r.status) && /\/admin\/sign-in/.test(r.location ?? ""), `${p} gave ${r.status}`);
  }
  // A client session cannot create a password or a second factor for itself.
  assert.ok((await clientA.post("/api/auth/two-factor/enable", { password: "whatever-long" })).status >= 400);
});

test("uninvited or inactive contacts never get a code, and wrong codes are limited", async () => {
  const since = new Date();
  const r = await agent("203.0.113.30").post("/api/auth/email-otp/send-verification-otp", { email: "bala@beta.example.test", type: "sign-in" });
  assert.equal(r.status, 200);
  await new Promise((res) => setTimeout(res, 800));
  assert.equal((await mailsFor("bala@beta.example.test", since)).filter((m) => /code/i.test(m.subject)).length, 0);

  const guesser = agent("203.0.113.31");
  const since2 = new Date();
  await guesser.post("/api/auth/email-otp/send-verification-otp", { email: "asha@alpha.example.test", type: "sign-in" });
  const real = (await waitForMail("asha@alpha.example.test", since2, (m) => /code/i.test(m.subject))).text.match(/\b\d{6}\b/)[0];
  const wrong = real === "111111" ? "222222" : "111111";
  for (let i = 0; i < 3; i++) await guesser.post("/api/auth/sign-in/email-otp", { email: "asha@alpha.example.test", otp: wrong });
  const after3 = await guesser.post("/api/auth/sign-in/email-otp", { email: "asha@alpha.example.test", otp: real });
  assert.ok(after3.status >= 400, "the right code no longer works after 3 wrong attempts");
});

test("turning off a contact's access ends their sessions immediately", async () => {
  assert.equal((await clientA.get("/portal")).status, 200);
  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT id FROM client_contacts WHERE email_key = 'asha@alpha.example.test'");
  await c.end();

  const ctx = await browser.newContext({ extraHTTPHeaders: { cookie: admin.cookieHeader() } });
  const page = await ctx.newPage();
  page.on("dialog", (d) => d.accept());
  await page.goto(`${BASE}/admin/clients/${ids.a}`);
  await page.click("button:has-text('Turn access off')");
  await page.waitForSelector("text=Access turned off");
  await ctx.close();

  assert.ok(rows[0]);
  const r = await clientA.get("/portal");
  assert.ok([303, 307].includes(r.status), `portal gave ${r.status}`);
});

test("the audit log records actions and cannot be edited or deleted", async () => {
  const c = db(); await c.connect();
  try {
    const { rows } = await c.query("SELECT action FROM audit_logs WHERE client_id = $1 ORDER BY at", [ids.a]);
    const actions = rows.map((r) => r.action);
    for (const a of ["client.created", "client.invitation.sent", "client.invitation.accepted", "client.contact.disabled"]) assert.ok(actions.includes(a), `missing ${a}`);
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
  const { rows: jobs } = await c.query("SELECT status, count(*)::int AS n FROM jobs WHERE status <> 'SUCCEEDED' GROUP BY status");
  await c.end();
  assert.deepEqual(rows.map((r) => r.status), ["SENT"], JSON.stringify(rows));
  assert.deepEqual(jobs, []);
});

// Visual review: SCREENSHOTS=1 npm test saves key screens to test-results/ (desktop and phone).
test("screenshots of key screens", { skip: !process.env.SCREENSHOTS }, async () => {
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { cookie: admin.cookieHeader() } });
    const page = await ctx.newPage();
    for (const [name, url] of [["admin-overview", "/admin"], ["admin-clients", "/admin/clients"], ["admin-client", `/admin/clients/${ids.b}`], ["admin-new", "/admin/clients/new"]]) {
      await page.goto(BASE + url);
      await page.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${tag} ${name} overflows by ${overflow}px`);
    }
    await ctx.close();
    const anon = await browser.newContext({ viewport: { width: w, height: h } });
    const p2 = await anon.newPage();
    for (const [name, url] of [["sign-in", "/sign-in"], ["admin-sign-in", "/admin/sign-in"]]) {
      await p2.goto(BASE + url);
      await p2.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
    }
    await anon.close();
  }
  // Client portal home as Bala (Beta): activate and sign in through the API.
  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT id FROM client_contacts WHERE email_key = 'bala@beta.example.test'");
  await c.end();
  assert.ok(rows[0]);
});
