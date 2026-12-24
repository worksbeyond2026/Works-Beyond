/**
 * Crawl of the production build: every sitemap URL, its SEO essentials, structured data,
 * internal links, real 404s and security headers.
 */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { startApp } from "./_server.mjs";

let app;
const pages = new Map(); // path -> { status, html, headers }

before(async () => {
  app = await startApp({ ENQUIRY_WEBHOOK_URL: "" });
  const sitemap = await (await fetch(app.base + "/sitemap.xml")).text();
  const paths = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => new URL(m[1]).pathname);
  for (const p of paths) {
    const r = await fetch(app.base + p);
    pages.set(p, { status: r.status, html: await r.text(), headers: r.headers });
  }
});
after(async () => app?.stop());

const meta = (html, re) => html.match(re)?.[1];

describe("sitemap & crawl", () => {
  test("sitemap lists the expected public pages", () => {
    assert.ok(pages.size >= 20, `only ${pages.size} URLs in the sitemap`);
    for (const p of ["/", "/services", "/work", "/process", "/about", "/insights", "/contact", "/privacy", "/terms"]) assert.ok(pages.has(p), `${p} missing from sitemap`);
  });

  test("every sitemap URL returns 200", () => {
    for (const [p, { status }] of pages) assert.equal(status, 200, p);
  });

  test("no sitemap page is noindex", () => {
    for (const [p, { html }] of pages) assert.doesNotMatch(html, /<meta name="robots" content="[^"]*noindex/, p);
  });

  test("titles and descriptions exist and are unique", () => {
    const titles = new Map();
    const descs = new Map();
    for (const [p, { html }] of pages) {
      const t = meta(html, /<title>([^<]+)<\/title>/);
      const d = meta(html, /<meta name="description" content="([^"]+)"/);
      assert.ok(t, `${p}: no <title>`);
      assert.ok(d && d.length >= 50, `${p}: description missing or too short`);
      assert.ok(!titles.has(t), `${p}: title duplicates ${titles.get(t)}`);
      assert.ok(!descs.has(d), `${p}: description duplicates ${descs.get(d)}`);
      titles.set(t, p);
      descs.set(d, p);
    }
  });

  test("each page has a self-referencing canonical", () => {
    for (const [p, { html }] of pages) {
      const c = meta(html, /<link rel="canonical" href="([^"]+)"/);
      assert.ok(c, `${p}: no canonical`);
      assert.equal(new URL(c).pathname.replace(/\/$/, "") || "/", p.replace(/\/$/, "") || "/", `${p}: canonical points to ${c}`);
    }
  });

  test("each page has exactly one <h1>", () => {
    for (const [p, { html }] of pages) assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, p);
  });

  test("regression: every page has a social share image (Open Graph + X)", () => {
    for (const [p, { html }] of pages) {
      assert.match(html, /<meta property="og:image" content="[^"]+"/, `${p}: no og:image`);
      assert.match(html, /<meta name="twitter:image" content="[^"]+"/, `${p}: no twitter:image`);
    }
  });

  test("every <img> has an alt attribute", () => {
    for (const [p, { html }] of pages) assert.equal((html.match(/<img(?![^>]*\salt=)[^>]*>/g) || []).length, 0, p);
  });

  test("JSON-LD blocks parse and carry a schema.org @context", () => {
    for (const [p, { html }] of pages) {
      const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
      assert.ok(blocks.length >= 1, `${p}: no structured data`);
      for (const [, json] of blocks) {
        const data = JSON.parse(json);
        assert.equal(data["@context"], "https://schema.org", p);
      }
    }
  });

  test("no broken internal links or assets", async () => {
    const refs = new Set();
    for (const { html } of pages.values()) {
      for (const m of html.matchAll(/\s(?:href|src)="(\/[^"#?]*)/g)) if (!m[1].startsWith("/_next/")) refs.add(m[1]);
    }
    const broken = [];
    for (const r of refs) {
      if (pages.has(r)) continue;
      const res = await fetch(app.base + r);
      if (res.status >= 400) broken.push(`${res.status} ${r}`);
    }
    assert.deepEqual(broken, []);
  });

  test("robots.txt allows the site, blocks /api and points at the sitemap", async () => {
    const txt = await (await fetch(app.base + "/robots.txt")).text();
    assert.match(txt, /Allow: \//);
    assert.match(txt, /Disallow: \/api\//);
    assert.match(txt, /Sitemap: https?:\/\/\S+\/sitemap\.xml/);
  });
});

describe("not found", () => {
  for (const p of ["/no-such-page", "/services/no-such-service", "/work/no-such-project", "/insights/no-such-note", "/services/websites/extra", "/services/%E0%A4%A"]) {
    test(`regression: ${p} answers a real 404 with noindex`, async () => {
      const r = await fetch(app.base + p);
      assert.equal(r.status, 404);
      assert.match(await r.text(), /<meta name="robots" content="noindex/);
    });
  }

  test("known slugs are unaffected by the 404 proxy", async () => {
    for (const p of ["/services/websites", "/work/thecohr", "/insights/is-your-business-on-google"]) assert.equal((await fetch(app.base + p)).status, 200, p);
  });
});

describe("security headers", () => {
  test("pages send the hardening headers and hide the framework", () => {
    const { headers } = pages.get("/");
    const csp = headers.get("content-security-policy") || "";
    for (const d of ["default-src 'self'", "object-src 'none'", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'"]) assert.ok(csp.includes(d), `CSP lacks ${d}`);
    assert.doesNotMatch(csp, /unsafe-eval/);
    assert.match(headers.get("strict-transport-security") || "", /max-age=\d{7,}/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
    assert.equal(headers.get("x-frame-options"), "DENY");
    assert.equal(headers.get("referrer-policy"), "strict-origin-when-cross-origin");
    assert.ok(headers.get("permissions-policy"));
    assert.equal(headers.get("x-powered-by"), null);
  });

  test("no secret-looking values leak into the HTML of any page", () => {
    for (const [p, { html }] of pages) {
      assert.doesNotMatch(html, /xkeysib-|xsmtpsib-|re_[A-Za-z0-9]{20,}|SMTP_PASS|BREVO_API_KEY/, p);
    }
  });
});
