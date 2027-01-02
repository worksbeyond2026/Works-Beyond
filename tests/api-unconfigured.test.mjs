/** With no email or webhook configured, the enquiry is checked and the form hands it to WhatsApp. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, freshIp } from "./_server.mjs";

let app;
before(async () => {
  app = await startApp({ ENQUIRY_WEBHOOK_URL: "" });
});
after(async () => app?.stop());

test("valid enquiry with nothing configured is accepted but marked as not delivered", async () => {
  const res = await fetch(app.base + "/api/enquiry", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": freshIp() },
    body: JSON.stringify({
      services: ["branding"],
      message: "Automated regression test. Nothing is configured, so WhatsApp carries this one.",
      name: "Test Runner",
      email: "test@example.com",
      consent: true,
      contactPref: "WhatsApp",
      package: "website-business",
      website: "",
      startedAt: Date.now() - 60_000,
    }),
  });
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true, delivered: false });
});

test("an unknown package is refused", async () => {
  const res = await fetch(app.base + "/api/enquiry", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": freshIp() },
    body: JSON.stringify({ services: ["branding"], message: "Automated regression test with a made up package.", name: "Test Runner", email: "test@example.com", consent: true, package: "free-website", startedAt: Date.now() - 60_000 }),
  });
  assert.equal(res.status, 422);
  assert.ok((await res.json()).fieldErrors?.package);
});
