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

/* ─── Phase 2: services and projects ─────────────────────────────────────── */

async function adminPage() {
  const ctx = await browser.newContext({ extraHTTPHeaders: { cookie: admin.cookieHeader() } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return { ctx, page, errors };
}

test("the service catalogue has the eight website services and takes real prices", async () => {
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/services`);
  for (const name of ["Brand identity", "Websites", "Digital marketing"]) assert.ok(await page.isVisible(`text=${name}`));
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
  assert.ok(await page.isVisible("text=₹25,000"));
  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT price_minor::text AS p, inclusions FROM service_packages");
  await c.end();
  assert.equal(rows[0].p, "2500000", "stored in paise");
  assert.deepEqual(rows[0].inclusions, ["Up to 5 pages", "Contact form"]);
  assert.deepEqual(errors, []);
  await ctx.close();
});

test("projects follow their rules, and clients see only their own visible work", async () => {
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
  assert.ok(await page.isVisible("text=Project WB-P-0001 created as a draft"));

  for (const title of ["Design approved", "Site launched"]) {
    await page.fill("#ms-title", title);
    await page.click("button:has-text('Add')");
    await page.waitForSelector(`li:has-text("${title}")`);
  }

  // A draft is invisible to the client.
  assert.equal((await clientA.get(`/portal/projects/${ids.pa}`)).status, 404);
  assert.doesNotMatch((await clientA.get("/portal/projects")).text, /Alpha website/);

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

  // Updates: internal stays internal; shared ones reach the client by email and in app.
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

  const view = await clientA.get(`/portal/projects/${ids.pa}`);
  assert.equal(view.status, 200);
  assert.match(view.text, /Homepage design ready/);
  assert.doesNotMatch(view.text, /Internal pricing note|Margin is tight/);
  assert.match((await clientA.get("/portal/notifications")).text, /Homepage design ready/);
  assert.equal((await clientA.get("/api/notifications/unread")).json.unread, 1);

  // Finish the milestones, then completion is allowed.
  for (let i = 0; i < 2; i++) {
    await page.locator("button:has-text('Mark done')").first().click();
    await page.waitForFunction((n) => document.querySelectorAll("button").length && [...document.querySelectorAll("button")].filter((b) => b.textContent === "Mark done").length === n, 1 - i);
  }
  await page.reload();
  await moveTo("Completed");
  await page.waitForSelector("text=Status updated.");

  // A project for Beta is invisible to Alpha's contact, even with the exact id.
  await page.goto(`${BASE}/admin/projects/new?clientId=${ids.b}`);
  await page.fill("#name", "Beta app");
  await page.click("button:has-text('Create project')");
  await page.waitForURL(/created=1/);
  ids.pb = new URL(page.url()).pathname.split("/").pop();
  await page.selectOption("#pstatus", { label: "Planning" });
  await page.click("button:has-text('Update status')");
  await page.waitForSelector("text=Status updated.");
  assert.equal((await clientA.get(`/portal/projects/${ids.pb}`)).status, 404);
  assert.doesNotMatch((await clientA.get("/portal/projects")).text, /Beta app/);

  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();

  const c = db(); await c.connect();
  const { rows } = await c.query("SELECT action FROM audit_logs WHERE entity_id = $1", [ids.pa]);
  await c.end();
  const actions = rows.map((r) => r.action);
  for (const a of ["project.created", "project.milestone.added", "project.status.changed", "project.update.posted", "project.milestone.status"]) assert.ok(actions.includes(a), `missing ${a}`);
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
    for (const [name, url] of [["admin-overview", "/admin"], ["admin-clients", "/admin/clients"], ["admin-client", `/admin/clients/${ids.b}`], ["admin-new", "/admin/clients/new"], ["admin-services", "/admin/services"], ["admin-projects", "/admin/projects"], ["admin-project", `/admin/projects/${ids.pa}`]]) {
      await page.goto(BASE + url);
      await page.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 0) console.log("overflow culprits", name, await page.evaluate(() => [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > window.innerWidth + 1).slice(-4).map((e) => `${e.tagName}.${String(e.className).slice(0, 60)} → ${Math.round(e.getBoundingClientRect().right)}`)));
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
  // Client portal screens, as Alpha's contact (access is turned back on for this).
  const c = db(); await c.connect();
  await c.query("UPDATE client_contacts SET status = 'ACTIVE' WHERE email_key = 'asha@alpha.example.test'");
  await c.query("UPDATE users SET status = 'ACTIVE' WHERE email = 'asha@alpha.example.test'");
  await c.end();
  const asha = agent("203.0.113.40");
  const since = new Date();
  await asha.post("/api/auth/email-otp/send-verification-otp", { email: "asha@alpha.example.test", type: "sign-in" });
  const code = (await waitForMail("asha@alpha.example.test", since, (m) => /code/i.test(m.subject))).text.match(/\b\d{6}\b/)[0];
  assert.equal((await asha.post("/api/auth/sign-in/email-otp", { email: "asha@alpha.example.test", otp: code })).status, 200);
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { cookie: asha.cookieHeader() } });
    const page = await ctx.newPage();
    for (const [name, url] of [["portal-home", "/portal"], ["portal-project", `/portal/projects/${ids.pa}`]]) {
      await page.goto(BASE + url);
      await page.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${tag} ${name} overflows by ${overflow}px`);
    }
    await ctx.close();
  }
});
