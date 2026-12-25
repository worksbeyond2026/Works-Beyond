// End to end tests of Phases 1 to 5 against the real built app and a real PostgreSQL test database.
// Covers: security headers, route guards, sign-up lockout, admin password + TOTP, rate limits,
// client registration in the browser, invitations, client email OTP, tenant isolation,
// access revocation, audit immutability and concurrent numbering.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chromium } from "playwright-core";
import { PDFDocument } from "pdf-lib";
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

  // The client sees it, with the calendar file; Beta's meeting stays invisible to them.
  assert.match((await clientA.get("/portal/meetings")).text, /Discovery call/);
  const mine = await clientA.get(`/portal/meetings/${ids.ma}`);
  assert.equal(mine.status, 200);
  assert.match(mine.text, /Join the call/);
  const cal = await clientA.get(`/api/meetings/${ids.ma}/ics`);
  assert.equal(cal.status, 200);
  assert.match(cal.headers.get("content-type"), /text\/calendar/);

  await page.goto(`${BASE}/admin/meetings/new?clientId=${ids.b}`);
  await page.fill("#title", "Beta kickoff");
  await page.fill("#date", istDate(5));
  await page.click("label:has-text('Phone call')");
  await page.click("button:has-text('Schedule and send invitations')");
  await page.waitForURL(/scheduled=1/);
  ids.mb = new URL(page.url()).pathname.split("/").pop();
  assert.equal((await clientA.get(`/portal/meetings/${ids.mb}`)).status, 404);
  assert.equal((await clientA.get(`/api/meetings/${ids.mb}/ics`)).status, 404);
  assert.doesNotMatch((await clientA.get("/portal/meetings")).text, /Beta kickoff/);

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

test("meeting notes become a summary PDF the client sees only after review", async () => {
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
  assert.ok(await page.isVisible("text=Share brand assets"));

  await page.click("button:has-text('Create meeting summary')");
  await page.waitForURL(/\/admin\/documents\/[^/?]+$/);
  ids.da = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await page.isVisible("text=Five page website"));
  assert.ok(await page.isVisible("text=Share brand assets"));
  assert.equal(await page.locator("text=Secret margin note").count(), 0, "internal notes never reach documents");
  await pdfReady(page);

  // Not shared yet: the client cannot see or download it.
  const [v1] = await sql("SELECT id, page_count, body FROM document_versions WHERE document_id = $1 AND version = 1", [ids.da]);
  assert.doesNotMatch(v1.body, /Secret margin/);
  assert.doesNotMatch((await clientA.get("/portal/documents")).text, /Meeting summary/);
  assert.equal((await clientA.get(`/api/documents/${v1.id}/pdf`)).status, 404);

  const since = new Date();
  await page.click("button:has-text('Share with the client')");
  await page.waitForSelector("text=Shared with the client.");
  await waitForMail("asha@alpha.example.test", since, (m) => /Meeting summary: Discovery call/.test(m.subject));
  assert.match((await clientA.get("/portal/documents")).text, /Meeting summary: Discovery call/);

  const res = await fetch(`${BASE}/api/documents/${v1.id}/pdf`, { headers: { cookie: clientA.cookieHeader(), "x-forwarded-for": "203.0.113.20" } });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get("content-type"), "application/pdf");
  const bytes = new Uint8Array(await res.arrayBuffer());
  assert.equal(Buffer.from(bytes.slice(0, 5)).toString(), "%PDF-");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), res.headers.get("x-content-sha256"), "served bytes match the stored fingerprint");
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
  assert.equal((await clientA.get(`/api/documents/${v2.id}/pdf`)).status, 404, "unshared version is hidden");
  assert.equal((await clientA.get(`/api/documents/${v1.id}/pdf`)).status, 200);
  assert.equal((await admin.get(`/api/documents/${v2.id}/pdf`)).status, 200);

  // The client's meeting page shows the outcome and action items, never internal notes.
  const view = await clientA.get(`/portal/meetings/${ids.ma}`);
  assert.match(view.text, /Share brand assets/);
  assert.doesNotMatch(view.text, /Secret margin/);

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
  assert.ok(await page.isVisible("text=<script>alert(1)</script>"));

  // Make a document from version 1, then change the template: the document keeps version 1 wording.
  await page.goto(`${BASE}/admin/documents/new?clientId=${ids.a}`);
  await page.selectOption("#templateId", tplId);
  await page.click("button:has-text('Create draft')");
  await page.waitForURL(/created=1/);
  ids.dl = new URL(page.url()).pathname.split("/").pop();
  assert.ok(await page.isVisible("text=Some details were not on record"));
  await pdfReady(page, 60_000);

  await page.goto(`${BASE}/admin/templates/${tplId}?tab=edit`);
  await page.fill("#body", body.replace("Long test", "Long test, revised"));
  await page.fill("#changeNote", "Retitled");
  await page.click("button:has-text('Save as new version')");
  await page.waitForURL(/saved=1/);
  assert.ok(await page.isVisible("text=used by 1 document"));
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

  // Archived documents disappear from the client's list; Beta's documents never reach Alpha.
  assert.doesNotMatch((await clientA.get("/portal/documents")).text, /Beta Test Foods|Long test/);
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
});

/* ─── Phase 4: proposals and quotations ──────────────────────────────────── */

async function clientPage() {
  const ctx = await browser.newContext({ extraHTTPHeaders: { cookie: clientA.cookieHeader() } });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  return { ctx, page, errors };
}
const confirmDialogs = (page) => page.on("dialog", (d) => d.accept());
const rejects = async (q, params, re) => { await assert.rejects(sql(q, params), re); };

test("GST is only charged after the registration is recorded in settings", async () => {
  const { ctx, page, errors } = await adminPage();
  await page.goto(`${BASE}/admin/settings`);
  assert.ok(await page.isVisible("text=No tax is added to documents"));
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
  assert.equal((await clientA.get(`/portal/offers/${ids.qa}`)).status, 404, "a draft is invisible to the client");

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
  await page.waitForSelector("text=Sent. The client has been emailed.");
  const mail = await waitForMail("asha@alpha.example.test", since, (m) => m.subject.includes(reference));
  assert.match(mail.subject, /^Quotation: /);
  let [v1] = await sql("SELECT status, one_time_total_minor::text AS total, content_hash, snapshot FROM offer_versions WHERE offer_id = $1 AND version = 1", [ids.qa]);
  assert.equal(v1.total, "3103400", "total stored in paise, computed on the server");
  const tax = v1.snapshot.oneTime.tax.reduce((a, t) => a + Number(t.amountMinor), 0);
  assert.equal(tax, 473400);
  assert.ok(!JSON.stringify(v1.snapshot).includes("Margin note"), "internal notes never enter what is sent");

  // What was sent cannot be changed, even directly in the database.
  await rejects("UPDATE offer_versions SET snapshot = '{}' WHERE offer_id = $1", [ids.qa], /immutable/);
  await rejects("UPDATE offer_versions SET one_time_total_minor = 1 WHERE offer_id = $1", [ids.qa], /immutable/);
  await rejects("DELETE FROM offer_versions WHERE offer_id = $1", [ids.qa], /cannot be deleted/);

  // The client opens it (marking it viewed) and keeps that tab open.
  const c = await clientPage();
  await c.page.goto(`${BASE}/portal/offers/${ids.qa}`);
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
  await page.waitForSelector("text=Sent. The client has been emailed.");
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
  assert.ok(await c.page.isVisible("text=Accepted by Asha Alpha"));
  await rejects("UPDATE offer_versions SET status = 'REJECTED' WHERE offer_id = $1 AND version = 2", [ids.qa], /cannot change status/);
  await rejects("UPDATE offers SET status = 'DRAFT' WHERE id = $1", [ids.qa], /cannot change status/);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();

  // The PDFs: one per version, the client may download only the current one.
  await page.goto(`${BASE}/admin/offers/${ids.qa}`);
  assert.equal(await page.locator("a:has-text('Edit')").count(), 0, "an accepted quotation cannot be edited");
  await pdfReady(page, 60_000, 2);
  const dv = await sql("SELECT version, document_version_id AS id FROM offer_versions WHERE offer_id = $1 ORDER BY version", [ids.qa]);
  const pdf = await fetch(`${BASE}/api/documents/${dv[1].id}/pdf`, { headers: { cookie: clientA.cookieHeader(), "x-forwarded-for": "203.0.113.20" } });
  assert.equal(pdf.status, 200);
  assert.match(pdf.headers.get("content-disposition"), new RegExp(`${reference}-v2\\.pdf`));
  const bytes = Buffer.from(await pdf.arrayBuffer());
  assert.equal(bytes.subarray(0, 5).toString(), "%PDF-");
  assert.equal(pdf.headers.get("x-content-sha256"), createHash("sha256").update(bytes).digest("hex"));
  const doc = await PDFDocument.load(bytes);
  assert.match(doc.getTitle() ?? "", /Quotation for Alpha Test Studio/);
  assert.equal((await clientA.get(`/api/documents/${dv[0].id}/pdf`)).status, 404, "a replaced version is not served to the client");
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
  assert.equal((await clientA.get(`/portal/offers/${ids.qa2}`)).status, 404);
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
  await page.click("button:has-text('Send proposal')");
  await page.waitForSelector("text=Sent. The client has been emailed.");

  const c = await clientPage();
  await c.page.goto(`${BASE}/portal/offers/${ids.pr}`);
  for (const s of ["Website redesign proposal", "Project overview", "A faster, clearer website", "Five inner pages", "<script>alert(1)</script>"]) assert.ok(await c.page.isVisible(`text=${s}`), `client sees ${s}`);
  assert.equal(await c.page.locator("main script").count(), 0, "hostile text is shown, never run");
  await c.page.fill("#fb", "Could you add a blog section?");
  await c.page.click("button:has-text('Send to Works Beyond')");
  await c.page.waitForSelector("text=Sent. We will reply here");
  assert.match((await admin.get("/admin/notifications")).text, /Alpha Test Studio commented on WB-PR-/);
  await page.reload();
  assert.ok(await page.isVisible("text=Could you add a blog section?"));
  await page.fill("#reply", "Yes, we will add it in the next version.");
  await page.click("button:has-text('Post reply')");
  await page.waitForSelector("text=Reply posted.");
  await c.page.reload();
  assert.ok(await c.page.isVisible("text=Yes, we will add it in the next version."));

  // Past its validity date it expires on the next tick and can no longer be accepted.
  await sql("ALTER TABLE offer_versions DISABLE TRIGGER offer_versions_guard");
  await sql("UPDATE offer_versions SET valid_until = current_date - 1 WHERE offer_id = $1", [ids.pr]);
  await sql("ALTER TABLE offer_versions ENABLE TRIGGER offer_versions_guard");
  const t = (await tick()).json;
  assert.ok(t.expiredOffers >= 1);
  const [ex] = await sql("SELECT o.status, v.status AS vstatus FROM offers o JOIN offer_versions v ON v.offer_id = o.id WHERE o.id = $1", [ids.pr]);
  assert.deepEqual([ex.status, ex.vstatus], ["EXPIRED", "EXPIRED"]);
  await c.page.reload();
  assert.ok(await c.page.isVisible("text=passed its validity date"));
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
  await page.click("button:has-text('Send quotation')");
  await page.waitForSelector("text=No one at this client has activated the portal yet");
  for (const id of [ids.qb]) {
    assert.equal((await clientA.get(`/portal/offers/${id}`)).status, 404);
  }
  const list = (await clientA.get("/portal/offers")).text;
  assert.doesNotMatch(list, /Beta menu app/);
  assert.match(list, /Website redesign proposal/);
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
  assert.match(ask.text, /portal\/signatures\//);
  const [req] = await sql("SELECT r.reference, r.document_sha256, f.sha256, r.verification_code FROM signature_requests r JOIN document_versions v ON v.id = r.document_version_id JOIN stored_files f ON f.id = v.file_id WHERE r.id = $1", [ids.sr]);
  assert.equal(req.document_sha256, req.sha256, "the exact PDF is fixed when sent");

  // While out for signature, the document cannot change.
  await rejects("INSERT INTO document_versions (id, document_id, version, body, data) VALUES ('x1', $1, 9, 'changed', '{}')", [ids.sdoc], /out for signature or signed/);
  await page.goto(`${BASE}/admin/documents/${ids.sdoc}`);
  assert.ok(await page.isVisible("text=Locked while out for signature or signed."));

  // The client signs by drawing, after a wrong code and the right one.
  const c = await clientPage();
  await c.page.goto(`${BASE}/portal/signatures`);
  assert.ok(await c.page.isVisible("text=Sign now"));
  await c.page.goto(`${BASE}/portal/signatures/${ids.sr}`);
  assert.ok(await c.page.isVisible("text=How we work together"), "the full document is shown for review");
  await c.page.fill("#legalName", "आशा अल्फा");
  assert.ok(await c.page.isVisible("text=Typed signatures support Latin letters only"));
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
  assert.ok(await c.page.isVisible("text=You have signed"));
  assert.equal(await c.page.locator("button:has-text('Continue to sign')").count(), 0, "no second signature");

  // Works Beyond countersigns with a typed signature, in the admin panel.
  await page.goto(`${BASE}/admin/signatures/${ids.sr}`);
  assert.ok(await page.isVisible("text=Countersign for Works Beyond"));
  assert.equal(await page.locator("#effectiveDate").count(), 0, "the effective date is the client's to choose");
  await page.click("label:has-text('Formal')");
  await page.check("label:has-text('I agree to sign') input[type=checkbox]");
  await page.click("button:has-text('Continue to sign')");
  await page.click("button:has-text('Sign client welcome')");
  await page.waitForSelector("text=Countersign for Works Beyond", { state: "detached" });
  await signedPdfReady(ids.sr);
  await page.reload();
  assert.ok(await page.isVisible("text=Download signed PDF"));
  assert.equal(await page.locator("text=2 of 2 signed").count(), 1);

  // The sealed PDF: original pages stamped, plus the certificate, with a matching fingerprint.
  const res = await fetch(`${BASE}/api/signatures/${ids.sr}/pdf`, { headers: { cookie: clientA.cookieHeader(), "x-forwarded-for": "203.0.113.20" } });
  assert.equal(res.status, 200);
  const bytes = Buffer.from(await res.arrayBuffer());
  const [done] = await sql("SELECT signed_sha256, status FROM signature_requests WHERE id = $1", [ids.sr]);
  assert.equal(done.status, "COMPLETED");
  assert.equal(createHash("sha256").update(bytes).digest("hex"), done.signed_sha256);
  const signed = await PDFDocument.load(bytes);
  assert.ok(signed.getPageCount() >= 2, "original page plus the certificate");
  assert.match(signed.getTitle() ?? "", /\(signed\)$/);
  if (process.env.SCREENSHOTS) { const fs = await import("node:fs/promises"); await fs.writeFile("test-results/signed.pdf", bytes); }
  await waitForMail("asha@alpha.example.test", since, (m) => /^Signed: /.test(m.subject));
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
    await page.click("button:has-text('Send for signature')");
    await page.waitForURL(/sent=1/);
    return new URL(page.url()).pathname.split("/").pop();
  };
  const first = await request();
  const c = await clientPage();
  await c.page.goto(`${BASE}/portal/signatures/${first}`);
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
  await c.page.goto(`${BASE}/portal/signatures/${ids.sr2}`);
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
  // The evidence view shows the stored image only to the people involved.
  await page.goto(`${BASE}/admin/signatures/${ids.sr2}`);
  const src = await page.getAttribute("img[alt='Signature of Asha Alpha']", "src");
  assert.equal((await agent().get(src)).status, 401);
  assert.equal((await clientA.get(src)).status, 200);
  assert.deepEqual(c.errors, []);
  await c.ctx.close();
  assert.deepEqual(errors, [], "no browser or CSP errors");
  await ctx.close();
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
  // Meeting reminders scheduled for later are expected to be waiting.
  const { rows: jobs } = await c.query("SELECT type, status, count(*)::int AS n FROM jobs WHERE status <> 'SUCCEEDED' AND NOT (type IN ('meeting.reminder', 'signature.remind') AND run_at > now()) GROUP BY type, status");
  await c.end();
  assert.deepEqual(rows.map((r) => r.status), ["SENT"], JSON.stringify(rows));
  assert.deepEqual(jobs, []);
});

// Visual review: SCREENSHOTS=1 npm test saves key screens to test-results/ (desktop and phone).
test("screenshots of key screens", { skip: !process.env.SCREENSHOTS }, async () => {
  for (const [w, h, tag] of [[1440, 900, "desktop"], [390, 844, "phone"]]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, extraHTTPHeaders: { cookie: admin.cookieHeader() } });
    const page = await ctx.newPage();
    for (const [name, url] of [["admin-overview", "/admin"], ["admin-clients", "/admin/clients"], ["admin-client", `/admin/clients/${ids.b}`], ["admin-new", "/admin/clients/new"], ["admin-services", "/admin/services"], ["admin-projects", "/admin/projects"], ["admin-project", `/admin/projects/${ids.pa}`], ["admin-meetings", "/admin/meetings?view=past"], ["admin-meeting", `/admin/meetings/${ids.ma}`], ["admin-documents", "/admin/documents"], ["admin-document", `/admin/documents/${ids.da}`], ["admin-templates", "/admin/templates"], ["admin-meeting-new", `/admin/meetings/new?clientId=${ids.a}`], ["admin-offers", "/admin/offers"], ["admin-offer", `/admin/offers/${ids.qa}`], ["admin-offer-edit", `/admin/offers/${ids.qa2}?tab=edit`], ["admin-proposal", `/admin/offers/${ids.pr}`], ["admin-settings", "/admin/settings"], ["admin-signatures", "/admin/signatures"], ["admin-signature", `/admin/signatures/${ids.sr}`], ["admin-signature-upload", `/admin/signatures/${ids.sr2}`], ["admin-signature-new", `/admin/signatures/new?documentId=${ids.dl}`]]) {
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
    for (const [name, url] of [["portal-home", "/portal"], ["portal-project", `/portal/projects/${ids.pa}`], ["portal-meetings", "/portal/meetings"], ["portal-meeting", `/portal/meetings/${ids.ma}`], ["portal-documents", "/portal/documents"], ["portal-offers", "/portal/offers"], ["portal-offer", `/portal/offers/${ids.qa}`], ["portal-proposal", `/portal/offers/${ids.pr}`], ["portal-signatures", "/portal/signatures"], ["portal-signature", `/portal/signatures/${ids.sr}`]]) {
      await page.goto(BASE + url);
      await page.screenshot({ path: `test-results/${tag}-${name}.png`, fullPage: true });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      assert.ok(overflow <= 0, `${tag} ${name} overflows by ${overflow}px`);
    }
    await ctx.close();
  }
});
