/**
 * SEO regression checks added with the SEO mission (24 December 2026): canonical host, crawler
 * policy, llms.txt, page share images, the connected entity graph, title lengths and the owner's
 * "no dash symbols in visible copy" rule. Runs against the production build.
 */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import { request } from "node:http";
import { startApp } from "./_server.mjs";

/** fetch() drops a custom Host header, so host-based rules are exercised with a raw request. */
const getAs = (host, path) =>
  new Promise((resolve, reject) => {
    const u = new URL(app.base + path);
    const req = request({ hostname: u.hostname, port: u.port, path, headers: { host } }, (res) => { res.resume(); resolve(res); });
    req.on("error", reject);
    req.end();
  });

let app;
const pages = new Map(); // path -> html

before(async () => {
  app = await startApp({ ENQUIRY_WEBHOOK_URL: "" });
  const sitemap = await (await fetch(app.base + "/sitemap.xml")).text();
  for (const m of sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const p = new URL(m[1]).pathname;
    pages.set(p, await (await fetch(app.base + p)).text());
  }
});
after(async () => app?.stop());

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">");
const jsonLd = (html) => [...html.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)].flatMap((m) => { const j = JSON.parse(m[1]); return j["@graph"] || [j]; });
/** Visible text: strip scripts, styles, tags and attribute values; URLs are not copy. */
const visibleText = (html) => decode(html.replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, " ").replace(/<[^>]+>/g, " ")).replace(/https?:\/\/\S+/g, " ");

describe("canonical host and crawler access", () => {
  test("the bare domain redirects permanently to www", async () => {
    const r = await getAs("worksbeyond.com", "/work?x=1");
    assert.equal(r.statusCode, 308);
    assert.equal(r.headers.location, "https://www.worksbeyond.com/work?x=1");
  });

  test("*.vercel.app hosts are kept out of search; the real domain is not", async () => {
    const v = await getAs("works-beyond.vercel.app", "/");
    assert.match(v.headers["x-robots-tag"] || "", /noindex/);
    const w = await getAs("www.worksbeyond.com", "/");
    assert.equal(w.headers["x-robots-tag"], undefined);
  });

  test("robots.txt names the AI search agents and keeps /api private", async () => {
    const txt = await (await fetch(app.base + "/robots.txt")).text();
    for (const ua of ["OAI-SearchBot", "PerplexityBot", "Claude-SearchBot", "Bingbot"]) assert.match(txt, new RegExp(`User-Agent: ${ua}`));
    assert.match(txt, /Disallow: \/api\//);
    assert.doesNotMatch(txt, /User-Agent: \*\s+Disallow: \/\s/);
  });

  test("llms.txt lists every service, project and article with absolute links", async () => {
    const r = await fetch(app.base + "/llms.txt");
    assert.equal(r.status, 200);
    assert.match(r.headers.get("content-type") || "", /text\/plain/);
    const txt = await r.text();
    assert.match(txt, /^# Works Beyond/);
    for (const p of pages.keys()) {
      if (/^\/(services|work|insights)\/[^/]+$/.test(p)) assert.ok(txt.includes(`https://www.worksbeyond.com${p}`), `${p} missing from llms.txt`);
    }
  });
});

describe("share images", () => {
  test("service and article pages have their own generated share image", async () => {
    for (const [p, html] of pages) {
      if (!/^\/(services|insights)\/[^/]+$/.test(p)) continue;
      const og = html.match(/<meta property="og:image" content="([^"]+)"/)?.[1];
      assert.ok(og && og.includes(`${p}/opengraph-image`), `${p} uses ${og}`);
      const r = await fetch(app.base + new URL(og).pathname);
      assert.equal(r.status, 200, `${og} → ${r.status}`);
      assert.equal(r.headers.get("content-type"), "image/png");
    }
  });
});

describe("structured data graph", () => {
  test("every page carries the Organization and WebSite nodes", () => {
    for (const [p, html] of pages) {
      const types = jsonLd(html).map((n) => [].concat(n["@type"]).join("+"));
      assert.ok(types.some((t) => t.includes("Organization")), `${p}: no Organization`);
      assert.ok(types.includes("WebSite"), `${p}: no WebSite`);
    }
  });

  test("service pages expose a Service offered by the Organization; case studies a CreativeWork by it", () => {
    for (const [p, html] of pages) {
      const nodes = jsonLd(html);
      if (/^\/services\/[^/]+$/.test(p)) {
        const s = nodes.find((n) => n["@type"] === "Service");
        assert.ok(s, `${p}: no Service`);
        assert.equal(s["@id"], `https://www.worksbeyond.com${p}#service`);
        assert.equal(s.provider["@id"], "https://www.worksbeyond.com/#organization");
      }
      if (/^\/work\/[^/]+$/.test(p)) {
        const w = nodes.find((n) => n["@type"] === "CreativeWork");
        assert.ok(w, `${p}: no CreativeWork`);
        assert.equal(w.creator["@id"], "https://www.worksbeyond.com/#organization");
      }
    }
  });

  test("the Organization's offer catalogue points at real service pages", () => {
    const org = jsonLd(pages.get("/")).find((n) => [].concat(n["@type"]).includes("Organization"));
    const ids = org.hasOfferCatalog.itemListElement.map((o) => o.itemOffered["@id"]);
    assert.ok(ids.length >= 8);
    for (const id of ids) assert.ok(pages.has(new URL(id).pathname), `${id} has no page`);
  });

  test("no review, rating or invented address markup", () => {
    for (const [p, html] of pages) {
      assert.doesNotMatch(html, /"(aggregateRating|review|streetAddress|postalCode)"/, `${p} has unsupported markup`);
    }
  });
});

describe("on-page copy", () => {
  test("titles stay readable in results (at most 70 characters, brand included)", () => {
    for (const [p, html] of pages) {
      const t = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] || "");
      // articles keep their full headline as the title; everything else must fit
      if (!p.startsWith("/insights/")) assert.ok(t.length <= 70, `${p}: "${t}" is ${t.length} chars`);
    }
  });

  test("owner rule: no hyphen or dash symbols in visible copy, titles or descriptions", () => {
    for (const [p, html] of pages) {
      const text = visibleText(html.replace(/<head>[\s\S]*?<\/head>/, ""));
      const head = decode([html.match(/<title>([^<]*)<\/title>/)?.[1], html.match(/<meta name="description" content="([^"]*)"/)?.[1]].join(" "));
      const hit = (text + " " + head).match(/\S*[\u2010-\u2015-]\S*/);
      // e-mail addresses and file names are not copy
      assert.ok(!hit || /@|\.(com|in|webp|png)$/.test(hit[0]), `${p}: "${hit?.[0]}"`);
    }
  });
});
