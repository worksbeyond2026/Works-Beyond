# Production readiness report — Works Beyond website

**Date:** 24 Dec 2026 · **Branch audited:** `audit/production-readiness` (checkpoint commit `a46b50f` = state before the audit)
**Stack:** Next.js 16.5.3 (App Router, Cache Components, Turbopack), React 19.3, Tailwind v4, GSAP + Lenis, Zod 4, Nodemailer 11.

## Executive summary

The site is a statically prerendered marketing site with one server endpoint, the project enquiry API. It has no database, accounts, payments or uploads. The audit found no dependency vulnerabilities and no leaked secrets.

It did find these real problems, all of which are now fixed and covered by regression tests:

- missing security headers;
- an enquiry API that could crash or hang;
- a broken honeypot;
- soft-404s on unknown URLs;
- missing social share images;
- WCAG contrast failures;
- oversized images.

The mobile Lighthouse Performance score rose from 67–94 to 92–97. Accessibility, Best Practices and SEO now score 100 on every measured page.

**Status: GO for deployment.** Some business set-up steps sit outside the code and must be done for launch (see *Remaining risks / external blockers*). The most important is rotating the Brevo test credentials and verifying the sending domain.

## Architecture assessment

| Area | Assessment |
| --- | --- |
| Rendering | Every page is prerendered at build time (`○`/`◐` in the build output). The only dynamic routes are `/api/enquiry` and the Proxy. Content lives in typed modules under `src/content/` and is the single source for pages, the sitemap, JSON-LD and the 404 Proxy. |
| Client/server split | Server Components by default. Client components are limited to interactive pieces: header, carousel, form, motion wrappers and cookie panel. `SmoothScroll`/`TransitionProvider` wrap `children` without turning server content into client code. |
| Config | All business facts are in `src/config/site.ts`, with env overrides. Values that are missing are hidden rather than invented. |
| Email | Provider-agnostic sender (`src/lib/email/send.ts`): SMTP, then the Brevo API, then the Resend API, with a webhook fallback in the route. All user values are HTML-escaped in templates (`esc()` in `templates.ts`). |
| Database / migrations | None. There is no persistent store, so there are no migrations, backups or RLS to review. Enquiries live only in the delivered email or webhook. |
| Tests | There were none. The repo now has a `node:test` suite (no new dependencies) that runs the real production build. |
| Technical debt | Small: two effects-heavy pages (home, service detail) carry most of the JS work, and `content/services.ts` keeps an unused `object.frames` field (documented). |

## Issues found and fixed

| # | Sev | Issue | Root cause | Fix | Evidence / verification |
| --- | --- | --- | --- | --- | --- |
| 1 | P1 | No security headers (no CSP, HSTS or framing protection); `X-Powered-By: Next.js` exposed | No `headers()` in config | `next.config.ts`: CSP (self-only, `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'`, `base-uri 'self'`), HSTS 2y, nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, COOP; `poweredByHeader: false`; `no-store` + `noindex` on `/api/*` | `site.test.mjs › security headers`; no CSP violations in browser console on `/`, `/services`, `/contact` |
| 2 | P1 | Enquiry API returned an unhandled **500** for `Origin: null` | `new URL("null")` throws outside try/catch | `crossSite()` helper with try/catch → 403 | Regression test "Origin null … 403, not a 500 crash" |
| 3 | P1 | Request body read without a size limit; no content-type check | `req.json()` on any body | 415 for non-JSON, 413 above 32 KB (header **and** actual length, so chunked bodies are covered too) | Tests "non-JSON … 415", "oversized … 413" |
| 4 | P1 | Outbound delivery could hang the request for minutes | No timeouts on webhook/Brevo/Resend `fetch`; nodemailer defaults to roughly 2-minute timeouts | `AbortSignal.timeout` (10 s webhook, 15 s APIs), SMTP connection/greeting/socket timeouts, webhook `redirect: "error"` | Code review; failure path test → 502 |
| 5 | P1 | **Honeypot never worked**: a filled honeypot got a 422 naming the `website` field, so bots learned which field was the trap, and the "decoy success" code was unreachable | Schema validated the honeypot as `max(0)` before the route's bot check | Schema accepts any value; the route answers with a decoy 200 and delivers nothing. The input was given a neutral id/label and password-manager opt-outs so autofill can't trip it for real visitors | Found by the new test suite; tests "honeypot … decoy success", "rate limit … 429" |
| 6 | P2 | Email header injection hardening | Name/company (used in Subject/Reply-To) accepted CR/LF | `NO_CONTROL` regex on single-line fields → 422 | Test "line breaks in single-line fields … rejected" |
| 7 | P2 | Rate limiter reset **every** client's counters once it tracked 5,000 IPs (an attacker could flush it) | `hits.clear()` | LRU-style eviction of the oldest entries only | Code review; rate-limit test |
| 8 | P1 (SEO) | Unknown `/services/*`, `/work/*` and `/insights/*` returned **HTTP 200** (soft 404) | With Cache Components, `notFound()` runs after the static shell has started streaming | `src/proxy.ts` checks slugs against the same content modules **before** rendering and returns a 404 with the normal not-found page. Malformed escapes and extra segments are handled | Before: `curl /services/nope → 200`. After → 404 + `noindex`; 6 regression tests |
| 9 | P1 (SEO) | 19 of 26 pages had **no `og:image` / `twitter:image`** | A page-level `openGraph` object replaces the inherited file-based image | `pageMetadata()` attaches `/opengraph-image` (1200×630) when a page has no image of its own | Crawl test "every page has a social share image" |
| 10 | P2 (SEO) | Root layout set `canonical: "/"`, inherited by any page without its own metadata | Layout-level `alternates` | Removed from the layout (home and every page set their own) | Crawl test "self-referencing canonical" |
| 11 | P3 (SEO) | Several titles were over 75 characters; home description 186 characters; terms description 55 characters | Copy length | Trimmed or expanded without losing keywords or adding claims | Crawl output |
| 12 | P1 (a11y) | WCAG 1.4.3 contrast failures: dimmed "Why" lines (1.8–2.4:1), FAQ numbers (2.0:1), white-on-orange "Latest" pill (3.5:1) | Decorative dimming applied to real text | Dimmed lines kept ≥3:1 (large text) and numbers/body ≥4.5:1; open FAQ number and pill now use `ember` (#c4380c) | Lighthouse a11y 96 → **100** on home, service, insights |
| 13 | P2 (CSP) | Zod v4 probes `new Function`, which the strict CSP reports (Best Practices 96 on /contact) | Zod JIT detection | `z.config({ jitless: true })` | /contact Best Practices 96 → **100** |
| 14 | P2 (perf) | 40–56 px icons downloaded 720 px renders (about 30 KB each); /work loaded 1440 px screenshots on phones | No thumbnail size; `sizes="100vw"` overestimated | Generated 240 px `still-240.webp` (5–11 KB) and wired `thumb`/`srcset`; tighter `sizes`; `fetchPriority="high"` on /work's first screenshot | Lighthouse image-delivery savings dropped from 250–405 KiB |
| 15 | P2 (deploy) | 9 MB of files in `public/` that no code references (turntable frame sequences, HDRI, two renders) | Leftover design sources | **Moved** (git rename, not deleted) to `design-assets/`, which is not served. `public/` went from 11 MB to 2 MB | Reference scan in this report |
| 16 | P3 | Enter pressed twice during sending; server field errors on an earlier step weren't shown | Form UX | Guard on `status === "sending"`; the form jumps to the step with the error | Code review |
| 17 | P3 | README said Vercel root dir `website` (wrong for this repo); no test/CI docs | Docs | README updated; `.github/workflows/ci.yml` added | — |

## Files modified, added, moved

- **Modified:**
  - `next.config.ts`
  - `src/app/api/enquiry/route.ts`
  - `src/lib/enquiry.ts`
  - `src/lib/email/send.ts`
  - `src/lib/seo.ts`
  - `src/app/layout.tsx`
  - `src/app/page.tsx`
  - `src/app/services/page.tsx`
  - `src/app/about/page.tsx`
  - `src/app/terms/page.tsx`
  - `src/app/insights/page.tsx`
  - `src/app/globals.css`
  - `src/content/services.ts`
  - `src/content/showcase.ts`
  - `src/components/contact/EnquiryForm.tsx`
  - `src/components/premium/ServiceIndex.tsx`
  - `src/components/work/WorkIndex.tsx`
  - `package.json` (scripts and `engines`)
  - `README.md`
- **Added:**
  - `src/proxy.ts`
  - `tests/_server.mjs`
  - `tests/api-enquiry.test.mjs`
  - `tests/api-unconfigured.test.mjs`
  - `tests/site.test.mjs`
  - `.github/workflows/ci.yml`
  - `public/media/objects/*/still-240.webp` (8 files)
  - this report
- **Moved (not deleted):**
  - `public/media/objects/*/NN.webp` → `design-assets/objects/*/frames/`
  - `public/media/objects/{brand,bulb}` → `design-assets/objects/*-render`
  - `public/hdri/*` → `design-assets/hdri/`
- **Kept on purpose:** the brand SVG variants in `public/brand/` (small, useful as public brand assets) and `components/ui/Globe.tsx` (used on the home page).

## Security audit results

| Check | Result |
| --- | --- |
| `npm audit` (all and `--omit=dev`) | **0 vulnerabilities** |
| Secret scan: actual `.env.local` values (Brevo key, SMTP user and password) searched in all 305 client, static and prerendered build files and all 97 files git commits | **0 matches**; `.env*` is git-ignored except `.env.example` (which holds no values) |
| XSS | JSON-LD escapes `<`; email templates escape every user value; no `dangerouslySetInnerHTML` with user data; CSP blocks external scripts |
| CSRF | Cross-site Origin → 403; JSON-only (forces a CORS preflight); no cookies or sessions to ride |
| SSRF / open redirect | The webhook URL is server configuration, not user input; `redirect: "error"`; no user-controlled redirects anywhere |
| Injection | No database. Header injection is blocked by the control-character validation (#6) |
| Auth / IDOR / sessions / RLS / uploads / payments | Not applicable: none exist |
| Abuse | Per-IP rate limit (5 per 10 min), honeypot, minimum fill time, 32 KB body cap |
| Error exposure | The API returns generic messages; provider errors go only to server logs (`console.error`, message only) |
| Dev-only surface | `/api/enquiry/preview` returns 404 in production (tested) |

**CSP note.** `script-src` includes `'unsafe-inline'`. Next's inline hydration data on *statically prerendered* pages can't carry a nonce. A nonce would force every page to render per request and lose static caching. Every external script source, plugin, frame and form target is still blocked.

## Performance (Lighthouse 13.9.1, production build, local)

All runs are against `next start` on localhost. Mobile uses Lighthouse's simulated Moto G-class device with slow 4G. Scores vary by a few points from run to run.

| Page | Before: perf · a11y · BP · SEO · TBT | After: perf · a11y · BP · SEO · TBT |
| --- | --- | --- |
| `/` mobile | 70 · 96 · 100 · 100 · 1,820 ms | **92 · 100 · 100 · 100 · 280 ms** |
| `/services` mobile | 67 · 100 · 100 · 100 · 4,230 ms | **96 · 100 · 100 · 100 · 220 ms** |
| `/services/websites` mobile | 84 · 96 · 100 · 100 · 600 ms | **97 · 100 · 100 · 100 · 160 ms** |
| `/work` mobile | 86 · 100 · 100 · 100 · 310 ms, LCP 3.2 s | **94 · 100 · 100 · 100 · 240 ms, LCP 1.9 s** |
| `/contact` mobile | 94 · 100 · 100 · 100 · 250 ms | **97 · 100 · 100 · 100 · 190 ms** (BP was 96 before fix #13) |
| `/process`, `/about`, `/insights`, article, case study (mobile, after) | — | 91–97 · 100 · 100 · 100 |
| Desktop (`/`, `/services`, `/work`, `/contact`, after) | — | **99–100 · 100 · 100 · 100**, LCP 0.3–0.6 s, TBT 0–30 ms |

CLS is **0** on every page. The large "before" TBT figures came partly from Lighthouse's simulation. A direct throttled trace of `/services` showed the real cost as about 0.5 s of React hydration rather than a 4 s task. So compare like with like (the before and after Lighthouse rows) rather than treating 4.2 s as field data.

**Not changed, by design:**
- Home JS is about 256 KB gzipped (React ~72 KB, GSAP+Lenis ~64 KB). It powers the motion design the brief asks for.
- The 40 KB Zod chunk is prefetched at low priority only for `/contact` links.
- `experimental.inlineCss` could save about 150 ms of render-blocking CSS, but it is experimental and makes every HTML page heavier, so it stays off.

## SEO audit results

- **26 sitemap URLs:**
  - all return 200 and none is noindex;
  - titles and descriptions are unique;
  - each has a self canonical and exactly one `<h1>`;
  - each has an `og:image` and a `twitter:image`;
  - every `<img>` has an `alt`.
- **Internal links:** 62 internal links and assets checked, **0 broken**, 0 orphan pages.
- **Structured data:** JSON-LD parses on every page:
  - Organization + ProfessionalService + WebSite (with city-level address only, as supplied);
  - BreadcrumbList;
  - Service with OfferCatalog;
  - FAQPage;
  - Article.
- **Claims:** no ratings, reviews or invented facts.
- **Robots and 404s:** `robots.txt` allows the site, blocks `/api/` and points at the sitemap. Unknown URLs return a real 404 with `noindex`.
- **Local SEO:** Hyderabad, Telangana and AP appear in copy and `areaServed`. There are no duplicate city pages and no fake address.

## Accessibility

Lighthouse/axe scored **100** on all 10 measured pages after the fixes. Already in place:
- skip link and `main` focus target;
- labelled form fields with `aria-invalid` / `aria-describedby`;
- live region for sending status;
- breadcrumb `aria-current`;
- reduced-motion fallbacks for every looping animation.

Automated checks don't cover everything. A manual screen-reader pass (NVDA or VoiceOver) and keyboard-only testing on real devices are still recommended.

## Test execution results

`npm test` runs **38 tests, 38 passing, 0 failing**. The suites (`node:test`) run against the real production build:

- **`api-enquiry.test.mjs`** covers:
  - delivery to a local webhook (one delivery; internals stripped);
  - webhook failure → 502;
  - `no-store`/`noindex` on API responses;
  - 422 field errors, unknown services, header-injection attempts;
  - 400, 415 and 413 responses;
  - cross-site Origin → 403, and `Origin: null` → 403;
  - same-origin requests accepted;
  - honeypot and too-fast submissions get a decoy success and nothing is delivered;
  - the 6th request in the window → 429;
  - GET → 405;
  - the preview route → 404 in production.
- **`api-unconfigured.test.mjs`:** with no delivery configured, a valid enquiry gets 503 and is not dropped silently.
- **`site.test.mjs`:** sitemap crawl and SEO essentials, JSON-LD, broken links, robots.txt, six 404 regression cases, security headers, and a secret-pattern check of the HTML.

**Safety:** the test servers blank every mail-provider variable. Next never lets `.env.local` override a variable that is already set, and the harness checks that guarantee before starting. **The tests cannot send real email.**

**Other gates:**
- `eslint src next.config.ts`: 0 problems.
- `tsc --noEmit`: 0 errors.
- `next build`: success (38 static pages, Proxy, 1 dynamic API route).

**Not run:**
- Cross-browser (Safari/Firefox) and real-device runs. Testing was in Chromium only, at 390, 820, 1024 and 1440 px earlier in the project.
- Load testing. It isn't meaningful for a static site on a CDN; the only dynamic endpoint is rate-limited.

## Deployment checklist

1. Import the GitHub repo into Vercel. The Next.js app is the repo root; the defaults detect Next 16.
2. Set the environment variables (Production and Preview):

   | Variable | Required | Notes |
   | --- | --- | --- |
   | `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` **or** `BREVO_API_KEY` | yes, for email | Use **new** keys, not the test keys in `.env.local` |
   | `MAIL_FROM` | yes | A sender verified in Brevo, ideally `Works Beyond <hello@worksbeyond.com>` |
   | `SUPPORT_NOTIFICATION_EMAIL` | yes | Where enquiries go (comma-separated) |
   | `ENQUIRY_WEBHOOK_URL` | optional | Alternative or extra channel |
   | `NEXT_PUBLIC_SITE_URL` | only for staging | Defaults to `https://www.worksbeyond.com`. Set it on Preview deployments so canonicals point at the preview host |
   | `NEXT_PUBLIC_*` social URLs | optional | Hidden until set |

3. In Brevo:
   - turn off the *Authorised IPs* restriction (serverless IPs change);
   - authenticate worksbeyond.com (SPF/DKIM);
   - verify the sender.
4. Point DNS for `www.worksbeyond.com` at Vercel and redirect the apex to `www`.
5. After deploy:
   - send one real enquiry from the live site and confirm both emails arrive;
   - check `https://www.worksbeyond.com/sitemap.xml`;
   - submit it in Google Search Console;
   - claim the Google Business Profile.

**Health check / monitoring.** Use any uptime monitor on `/robots.txt` (static, always 200). Vercel's runtime logs capture the structured `[enquiry <ref>]` error lines. No error-tracking SaaS was added, to avoid new dependencies and data processors; add Sentry or similar if wanted.

**Rollback.** Vercel keeps every deployment: *Deployments → previous → Promote to Production* (instant). Code-level rollback is `git revert <commit>`. The pre-audit state is commit `a46b50f`.

## Remaining risks, limitations and external blockers

- **Rotate the Brevo test credentials** shared during development and use new keys in the hosting dashboard. *(External, required.)*
- **Brevo domain authentication** and the Authorised-IPs setting. *(External, required for delivery from Vercel.)*
- **Rate-limit scope:** the limiter is per serverless instance (in memory). It slows abuse but is not a global cap. For stronger protection, enable Vercel's firewall rate limiting on `/api/enquiry`.
- **IP trust:** the limiter trusts the first `X-Forwarded-For` entry, which is correct on Vercel. On a self-hosted server without a trusted proxy that header can be spoofed.
- **Legal pages** (`/privacy`, `/terms`) are drafts and need review by an adviser.
- **Business details still owed** (README §5): social links and publishable client outcomes or testimonials. The site shows nothing that wasn't supplied.
- **Visual change from the contrast fix:** inactive "Why" lines are now dimmed less (72% instead of 28% opacity) so they stay readable. The orange fill on the active line is unchanged.

## Enhancement pass — 24 December 2026

A second pass against the 20-section enhancement brief. Each brief item was checked against the code first. Items already met by the first audit were left alone: security headers and CSP, rate limiting, honeypot, server-side validation, duplicate-submit guard, sitemap and robots, canonicals, real 404s, structured data, service preselection, active nav states and reduced motion. The brief also mentions Three.js and a custom cursor, but neither is in the codebase, so those items don't apply.

### Issues found and fixed

| Priority | Issue | Fix |
|---|---|---|
| Critical | **Sideways scroll and zoom-out on phones under 376 px** (Android Chrome). The home FAQ column could not shrink below the contact card's email. | Grids use `minmax(0,1fr)`; the contact card was tightened. `overflow-x: clip` on `html`, `#main` and the footer as a safety net. |
| Critical | **Customer confirmation lost on a transient SMTP error.** A live test got Brevo `454 Temporary authentication failure`. | SMTP sends retry 4xx and connection errors up to 3 times with backoff. 5xx and permanent errors still fail fast. |
| High | Contact page truncated the email address. | Wraps at "@" instead of cutting off. |
| High | Hero tag text overflowed its pill on Android (font boosting), and phones showed a shortened label. | Unprefixed `text-size-adjust: 100%`. The full "Creative & technology studio · Hyderabad" shows on one line at 320–2560 px. |
| High | Headings and focused elements could sit under the fixed navbar (WCAG 2.2 2.4.11). | `scroll-padding-top` on the root. |
| High | No consent-aware analytics or conversion tracking. | Optional GA4 (`NEXT_PUBLIC_GA_ID`). It loads only after Analytics consent; withdrawing consent stops all events. Tracks `generate_lead`, `contact_click` and `cta_click`, with no personal data. CSP widens only when the ID is set. Search Console verification via `GOOGLE_SITE_VERIFICATION`. |
| High | Service pages had no portfolio examples. | "Selected work" section, driven by `Project.services`. It shows on Websites only, because all six projects are website builds. |
| Medium | Case-study mobile LCP 2.6 s: the 1440 px screenshot loaded on phones. | Correct `sizes` and `fetchPriority="high"`. LCP is now 1.8–2.0 s. |
| Medium | Cookie banner covered 44% of a phone screen. | Compact phone layout covering 26%, with 44 px touch targets kept. |
| Medium | Case studies had no structure for challenge, solution, technologies or outcomes. | Optional `story` fields on `Project`. Each block renders only when filled in. |
| Medium | No testimonials architecture. | `content/testimonials.ts` (typed, `approved` flag, photo, video and captions) and a `Testimonials` section on home and /work. **Hidden while empty.** |
| Low | Articles had no visible author. | "By the Works Beyond team" byline, matching the existing Article schema. |
| Low | Alt text read "Home page of the The Co HR website". | Fixed. |
| Low | Privacy policy didn't describe local storage, analytics or providers. | Describes the consent and intro storage, Brevo, Vercel, and GA4 when it is configured. |

The same pass also redesigned the enquiry emails in the v3 style and added the first-visit brand intro (CSS only, once per browser, skipped for reduced motion).

### Files

- **Added:**
  - `src/lib/analytics.ts`
  - `src/components/layout/Analytics.tsx`
  - `src/components/layout/IntroLoader.tsx`
  - `src/components/premium/Testimonials.tsx`
  - `src/content/testimonials.ts`
  - `public/brand/email/mark-ink.png`
- **Changed:**
  - `next.config.ts` (CSP adds GA hosts only when configured)
  - `src/app/layout.tsx` (intro, Analytics, Search Console)
  - `globals.css` (overflow, scroll padding, text-size-adjust, hero tag, intro)
  - `page.tsx` (home), `contact`, `privacy`, `services/[slug]`, `work`, `work/[slug]`, `insights/[slug]`
  - `EnquiryForm.tsx` (lead event)
  - `CookieConsent.tsx` (compact on phones; waits for the intro)
  - `Blocks.tsx` (FAQ grid; `BrowserFrame` `sizes` and priority)
  - `Hero.tsx`, `SplitReveal.tsx`, `gsap.ts` (`introDelay`)
  - `content/work.ts`
  - `lib/email/*` (v3 templates, SMTP retry)
  - `README.md`, `.env.example`

### Measurements (Lighthouse 13.9.1, production build, local, mobile simulated)

| Page | Perf | A11y | Best practices | SEO | LCP | CLS |
|---|---|---|---|---|---|---|
| Home | 86–91 | 100 | 100 | 100 | 1.1–1.2 s | 0.001 |
| /services/websites | 95 | 100 | 100 | 100 | 1.7 s | 0.001 |
| /work | 96 | 100 | 100 | 100 | 1.9 s | 0.001 |
| /work/wealthy-step | 97 (was 94) | 100 | 100 | 100 | 1.8 s (was 2.6 s) | 0.001 |
| /contact | 97 | 100 | 100 | 100 | 0.9 s | 0.001 |

Desktop scores 100/100/100/100 on home, the Websites service page and a case study. The home page now shows the first-visit intro on every Lighthouse run, because Lighthouse always starts fresh. Its main-thread work traced the same with and without the intro (the long tasks are the existing carousel and globe start-up), so the 86–91 range is run-to-run variance.

### Responsive

All 26 sitemap pages were checked at **320, 375, 390, 430, 768, 1024, 1280, 1440, 1920 and 2560 px** in Chrome mobile emulation, including scroll-triggered sections. None scroll horizontally or zoom out, even with the safety clip switched off. Enquiry emails were checked at 375 px and desktop.

### Verified

- **Consent gate**, using a fake ID with all external requests intercepted, so nothing reached Google:
  - zero third-party requests before consent;
  - GA loads after "Accept all";
  - the phone link logs `contact_click`;
  - no console or CSP errors.
- **Email delivery:** a live Brevo test delivered both emails once the SMTP retry was in place.

### Content needed from the owner (nothing is invented)

- **Testimonials**, with written permission to publish (optional photo or video). Add them to `src/content/testimonials.ts` with `approved: true`.
- **Case-study facts** per client: challenge, objectives, solution, technologies, mobile screenshot, and only **client-approved** outcomes. Add them to each project's `story`.
- **Founder introduction and team or collaborator profiles** for /about: names, roles, photos, and consent to publish.
- **Non-website projects** (branding, video, apps, software, AI) to fill "Selected work" on those service pages.
- **Social profile URLs**, the **GA4 measurement ID** and the **Search Console verification code**.

### Not done or not verifiable here

- Real iOS Safari, Firefox and physical Android devices; all testing was Chrome and emulation.
- A screen-reader pass.
- Error monitoring: no service is configured. Vercel's built-in logs and runtime errors cover the basics; a Sentry-style tool would be a new dependency and needs your account.
- Choosing how often the intro plays (first visit, per session or every load) is the owner's decision.

## Final status: **GO**

The code is production-ready, with zero known critical or high issues, zero build, type or lint errors, zero broken internal links and 38/38 tests passing. Launch depends on the external email set-up above.
