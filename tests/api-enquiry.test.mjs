/** Enquiry API: validation, abuse controls, delivery and failure handling against the production build. */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { startApp, startWebhook, freshIp } from "./_server.mjs";

let app, hook;

before(async () => {
  hook = await startWebhook();
  app = await startApp({ ENQUIRY_WEBHOOK_URL: hook.url });
});
after(async () => {
  await app?.stop();
  await hook?.close();
});

const valid = (over = {}) => ({
  services: ["websites"],
  budget: "Not sure yet",
  timeline: "Just exploring",
  message: "Automated regression test enquiry — please ignore this message.",
  name: "Test Runner",
  email: "test@example.com",
  phone: "",
  company: "",
  contactPref: "Email",
  consent: true,
  website: "",
  startedAt: Date.now() - 60_000,
  ...over,
});

function post(body, { headers = {}, raw } = {}) {
  return fetch(app.base + "/api/enquiry", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": freshIp(), ...headers },
    body: raw ?? JSON.stringify(body),
  });
}

describe("delivery", () => {
  test("a valid enquiry is delivered once to the configured webhook", async () => {
    const before = hook.received.length;
    const res = await post(valid({ message: "Delivery check — automated regression test, ignore." }));
    assert.equal(res.status, 200);
    assert.deepEqual(await res.json(), { ok: true });
    assert.equal(hook.received.length, before + 1);
    const got = hook.received.at(-1);
    assert.equal(got.type, "enquiry");
    assert.match(got.ref, /\S/);
    assert.equal(got.email, "test@example.com");
    assert.ok(Array.isArray(got.services) && got.services.length === 1);
    // anti-spam internals and consent flag are not forwarded
    assert.equal(got.startedAt, undefined);
    assert.equal(got.website, undefined);
    assert.equal(got.consent, undefined);
  });

  test("a failing webhook surfaces as 502 instead of a silent success", async () => {
    hook.failOnce();
    const res = await post(valid());
    assert.equal(res.status, 502);
    const json = await res.json();
    assert.equal(json.ok, false);
    assert.match(json.error, /try again/i);
  });

  test("API responses are never cached and never indexed", async () => {
    const res = await post(valid({ website: "bot" }));
    assert.match(res.headers.get("cache-control") || "", /no-store/);
    assert.equal(res.headers.get("x-robots-tag"), "noindex");
  });
});

describe("validation", () => {
  test("missing and invalid fields return 422 with per-field messages", async () => {
    const res = await post({ services: [], message: "short", name: "", email: "nope", consent: false, startedAt: 1 });
    assert.equal(res.status, 422);
    const json = await res.json();
    for (const k of ["services", "message", "name", "email", "consent"]) assert.ok(json.fieldErrors?.[k], `expected an error for ${k}`);
  });

  test("unknown service slugs are rejected", async () => {
    const res = await post(valid({ services: ["hacking"] }));
    assert.equal(res.status, 422);
  });

  test("line breaks in single-line fields (email header injection) are rejected", async () => {
    const res = await post(valid({ name: "Eve\r\nBcc: victim@example.com" }));
    assert.equal(res.status, 422);
    assert.ok((await res.json()).fieldErrors?.name);
  });

  test("malformed JSON returns 400", async () => {
    const res = await post(null, { raw: "{not json" });
    assert.equal(res.status, 400);
  });

  test("non-JSON content types return 415", async () => {
    const res = await post(null, { raw: "name=x", headers: { "content-type": "application/x-www-form-urlencoded" } });
    assert.equal(res.status, 415);
  });

  test("oversized bodies return 413 before parsing", async () => {
    const res = await post(null, { raw: JSON.stringify(valid({ message: "x".repeat(40_000) })) });
    assert.equal(res.status, 413);
  });
});

describe("abuse controls", () => {
  test("cross-site Origin is refused with 403", async () => {
    const res = await post(valid(), { headers: { origin: "https://evil.example" } });
    assert.equal(res.status, 403);
  });

  test('regression: Origin "null" (sandboxed frame) is refused with 403, not a 500 crash', async () => {
    const res = await post(valid(), { headers: { origin: "null" } });
    assert.equal(res.status, 403);
  });

  test("same-origin browser requests are accepted", async () => {
    const res = await post(valid({ website: "x" }), { headers: { origin: app.base } });
    assert.equal(res.status, 200);
  });

  test("honeypot submissions get a decoy success and are not delivered", async () => {
    const before = hook.received.length;
    const res = await post(valid({ website: "https://spam.example" }));
    assert.equal(res.status, 200);
    assert.equal(hook.received.length, before);
  });

  test("submissions faster than a human could type are not delivered", async () => {
    const before = hook.received.length;
    const res = await post(valid({ startedAt: Date.now() }));
    assert.equal(res.status, 200);
    assert.equal(hook.received.length, before);
  });

  test("more than 5 enquiries per 10 minutes from one address get 429", async () => {
    const ip = "198.51.100.77";
    const codes = [];
    for (let i = 0; i < 6; i++) codes.push((await post(valid({ website: "x" }), { headers: { "x-forwarded-for": ip } })).status);
    assert.deepEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
    assert.equal(codes[5], 429);
  });

  test("GET on the endpoint returns 405", async () => {
    const res = await fetch(app.base + "/api/enquiry");
    assert.equal(res.status, 405);
  });

  test("the email preview route is unavailable in production", async () => {
    const res = await fetch(app.base + "/api/enquiry/preview?type=team");
    assert.equal(res.status, 404);
  });
});
