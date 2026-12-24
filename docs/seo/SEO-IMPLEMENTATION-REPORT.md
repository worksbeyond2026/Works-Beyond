# SEO implementation report

Date: 24 December 2026. All changes are committed locally on the working branch and **not deployed**. Deploying (pushing to `main`) needs the owner's approval.

## Changes

### Canonical host and indexing
- `next.config.ts`: the bare domain (`worksbeyond.com`) answers every path with a **308** to `https://www.worksbeyond.com` and keeps the path and query. The canonical origin comes from `NEXT_PUBLIC_SITE_URL`, so the rule follows the configured site URL.
- `next.config.ts`: any `*.vercel.app` host (production aliases and preview deployments) sends `X-Robots-Tag: noindex, nofollow`. The real domain sends no robots header.
- The owner can also set the redirect in Vercel (Domains: set `worksbeyond.com` to redirect to `www`). Both can run together.

### Crawler policy
- `src/app/robots.ts` now has three groups:
  1. `*`: allow everything except `/api/`.
  2. Search engines and AI **search / user-triggered** agents (Googlebot, Bingbot, OAI-SearchBot, ChatGPT-User, PerplexityBot, Perplexity-User, Claude-SearchBot, Claude-User, DuckAssistBot, Applebot): allowed. These fetch pages to show and link them in answers.
  3. AI **training** crawlers (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot, Bytespider, meta-externalagent): controlled by `AI_TRAINING_CRAWLERS` (`allow` by default, `block` to disallow). Blocking them doesn't affect Google Search, Bing or the search agents.
- **Owner decision pending:** keep training crawlers allowed (today's behaviour, no change) or set `AI_TRAINING_CRAWLERS=block` in Vercel.
- robots.txt is a request, not access control. The API validates every request itself.

### llms.txt
- New `src/app/llms.txt/route.ts` serves `/llms.txt`: a markdown summary of the studio, the 8 services, 8 client projects, 3 articles and contact details. It's generated from the same content modules as the pages, so it can't drift from the site.
- It's an emerging convention. It does **not** guarantee that any AI system will read it or recommend the studio.

### Metadata
- Home: "Works Beyond | Web Development, Branding & Marketing in Hyderabad".
- Contact: "Contact us: start your project | Works Beyond" (no brand repeat).
- Work index: "Website design portfolio: live client sites".
- Insights index shortened; service titles shortened to lead with the service and city (for example "AI automation & chatbot company in Hyderabad").
- Verification: `GOOGLE_SITE_VERIFICATION` (existing) and new `BING_SITE_VERIFICATION` (`msvalidate.01`), both from environment variables.
- No dash or hyphen characters in any title, description or visible copy (owner rule, enforced by a test).

### Share images
- `src/lib/share-card.tsx` renders one bold card style (mark, eyebrow, large title, wordmark). The title sits in the centre square so WhatsApp's square crop keeps it.
- `src/app/services/[slug]/opengraph-image.tsx` and `src/app/insights/[slug]/opengraph-image.tsx` are prerendered at build time, one per page. Long article titles use their lead phrase.
- The font file is `src/assets/fonts/urbanist-600.woff` (Urbanist, SIL Open Font License, the site's own typeface).

### Structured data (`src/lib/seo.ts`)
- One connected graph with stable IDs:
  - `/#organization`: Organization + ProfessionalService. Includes `knowsLanguage` en/te, a contactPoint (English, Telugu), and `sameAs` from configured social profiles (Instagram, LinkedIn).
  - The Organization also carries a `hasOfferCatalog` that points at each `/services/<slug>#service`.
  - Its logo is now the 512 px PNG of the current mark; the retired navy SVG logo and image are gone.
  - `/#website`: WebSite, published by the Organization.
  - `/services/<slug>#service`: Service with `provider` set to the Organization, the capabilities catalogue, and `subjectOf` set to the case studies that used it.
  - `/work/<slug>#work`: CreativeWork with `creator` set to the Organization, `about` set to the client organisation (name and live URL only), and `mentions` set to the services used.
  - Page nodes: WebPage, AboutPage, ContactPage, and CollectionPage + ItemList for `/work`, `/services` and `/insights`.
  - Article now links `about` to its service, `isPartOf` to the site, and uses its own share image.
- Deliberately absent: ratings, reviews, street address, opening hours, employees, founding date, awards (nothing verified to publish). A test fails if any of these are added.

### Conversion tracking (no personal data)
- `src/components/layout/Analytics.tsx` sends `phone_click`, `email_click`, `whatsapp_click`, `cta_click` and `service_enquiry` (a "Start a project" link from a service page, with the service slug).
- `src/components/contact/EnquiryForm.tsx` sends `form_submit` on attempt and `generate_lead` on success (services, contact preference, whether a budget was given, and the source channel).
- `src/lib/attribution.ts` records first-touch UTM tags, the referring domain and the landing page in **sessionStorage**, for the visit only. It's added to the enquiry so the team email shows "Lead source". It is never sent to analytics.
- `src/lib/enquiry.ts` validates the attribution object (length and control characters).
- The privacy policy now describes the session note.

### Tests
- New `tests/seo.test.mjs` (11 checks): bare-domain 308, vercel.app noindex, robots AI groups, llms.txt coverage, per-page share images (200, PNG), the Organization/WebSite graph on every page, Service and CreativeWork linkage, offer catalogue targets, no unsupported markup, title length, and no dash characters in copy.
- Existing `tests/site.test.mjs` already covers sitemap 200s, unique titles and descriptions, canonicals, one H1, alt text, JSON-LD parsing, broken internal links, robots and real 404s.
- CI (`.github/workflows/ci.yml`) runs all of them on every push and pull request.

## Verification (production build, local)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | pass |
| `npx eslint .` | pass |
| `npm run build` | pass (11 share images prerendered, `/llms.txt` static) |
| `npm test` | **49 / 49 pass** |
| Crawl of 28 sitemap URLs | all 200, 1 H1 each, no duplicate titles or descriptions, correct JSON-LD types |
| Visible dash scan (29 pages) | 0 |
| Horizontal overflow (28 pages at 320, 390, 1440 px) | 0 |
| Lighthouse mobile home | Perf 87, A11y 100, BP 100, SEO 100; LCP 1.1 s, CLS 0 |
| Lighthouse mobile `/services/ai-automation` | Perf 85, A11y 100, BP 100, SEO 100 |
| Lighthouse desktop home | Perf 97, A11y 100, BP 100, SEO 100 |

## Files changed
`.env.example`, `next.config.ts`, `src/proxy.ts`, `src/app/robots.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/about/page.tsx`, `src/app/contact/page.tsx`, `src/app/process/page.tsx`, `src/app/privacy/page.tsx`, `src/app/services/page.tsx`, `src/app/services/[slug]/page.tsx`, `src/app/work/page.tsx`, `src/app/work/[slug]/page.tsx`, `src/app/insights/page.tsx`, `src/app/insights/[slug]/page.tsx`, `src/content/services.ts`, `src/components/contact/EnquiryForm.tsx`, `src/components/layout/Analytics.tsx`, `src/lib/seo.ts`, `src/lib/enquiry.ts`, `src/lib/email/templates.ts`.

New: `src/app/llms.txt/route.ts`, `src/app/services/[slug]/opengraph-image.tsx`, `src/app/insights/[slug]/opengraph-image.tsx`, `src/lib/share-card.tsx`, `src/lib/attribution.ts`, `src/assets/fonts/urbanist-600.woff`, `tests/seo.test.mjs`, `docs/seo/*`.

No new npm dependencies.
