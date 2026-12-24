/** With no delivery channel configured, production must refuse (503) rather than drop an enquiry silently. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startApp, freshIp } from "./_server.mjs";

let app;
before(async () => {
  app = await startApp({ ENQUIRY_WEBHOOK_URL: "" });
});
after(async () => app?.stop());

test("valid enquiry with nothing configured returns 503 and points to direct contact", async () => {
  const res = await fetch(app.base + "/api/enquiry", {
    method: "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": freshIp() },
    body: JSON.stringify({
      services: ["branding"],
      message: "Automated regression test — nothing is configured, so this must not be accepted.",
      name: "Test Runner",
      email: "test@example.com",
      consent: true,
      contactPref: "Email",
      website: "",
      startedAt: Date.now() - 60_000,
    }),
  });
  assert.equal(res.status, 503);
  const json = await res.json();
  assert.equal(json.ok, false);
  assert.match(json.error, /reach us directly/i);
});
