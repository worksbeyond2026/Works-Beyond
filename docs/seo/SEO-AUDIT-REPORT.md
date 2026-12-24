# SEO audit report: worksbeyond.com

Audit date: 24 December 2026. Baseline: live production at https://www.worksbeyond.com (commit `2486172`), crawled from its own sitemap with a headless Chrome crawler, plus header and redirect probes with curl, Lighthouse (mobile and desktop) and a manual review of the source.

## Method and limits

- Every URL in `sitemap.xml` (28) was fetched and parsed for status, title, description, canonical, robots, H1 count, JSON-LD types, Open Graph image, word count and internal links.
- Hosts and redirects were probed directly (bare domain, `http://`, trailing slash, case, `*.vercel.app`).
- **No keyword volumes, difficulty scores, rankings or traffic numbers appear in this report.** No paid SEO tool or Search Console data was available. Everything below comes from the site itself or from public search result pages viewed on the audit date.
- The brief suggested installing seven third-party "skills" packages through `npx skills`. **They were not installed or run.** Installing them would run unreviewed outside code on the owner's machine, with access to the repository and `.env.local` (which holds email credentials). The practices those packages describe (technical audit, schema, GEO/AEO, local SEO, content planning) were applied directly instead, and every change is visible in the diff.

## Readiness score

The score is a weighted checklist, not an external metric. Each area was scored 0 to 10 against the checks in `TECHNICAL-SEO-CHECKLIST.md`.

| Area (weight) | Before | After | Notes |
|---|---|---|---|
| Crawlability and indexing (20%) | 7 | 10 | Duplicate bare-domain host and indexable vercel.app hosts fixed |
| On-page metadata (15%) | 7 | 9 | Home title had no service terms; contact title repeated the brand |
| Structured data (15%) | 6 | 9 | Disconnected nodes, old navy logo, no case study or page types |
| Performance and UX (15%) | 9 | 9 | LCP 1.1 s mobile, CLS 0, Lighthouse SEO 100 |
| Content depth (15%) | 5 | 5 | Case studies about 245 words; only 3 articles. Needs owner input |
| Local and entity signals (10%) | 4 | 5 | No Google Business Profile, no directory profiles, name collides with other "Beyond" brands |
| AI search readiness (5%) | 4 | 8 | No llms.txt, no explicit crawler policy |
| Measurement (5%) | 5 | 8 | Contact clicks merged into one event, no lead source capture |
| **Weighted total** | **6.3 / 10** | **8.2 / 10** | Remaining gap is content and off-site work, which needs the owner |

## What was already good

- All 28 sitemap URLs return 200, with exactly one H1 each, a self-referencing canonical, no `noindex` and no duplicate titles or descriptions.
- Unknown slugs under `/services`, `/work` and `/insights` return a real 404 (via `src/proxy.ts`), not a soft 404.
- `http://` to `https://` and trailing-slash URLs redirect with a 308; HSTS is sent; `/api/` is disallowed and also sends `X-Robots-Tag: noindex`.
- Pages are server-rendered HTML. Content is readable without JavaScript, which matters for crawlers and AI retrieval agents that don't run scripts.
- Lighthouse: SEO 100, Accessibility 100, Best Practices 100; mobile LCP about 1.1 s, CLS 0.
- Organization, WebSite, BreadcrumbList, Service, FAQPage and Article markup already existed.
- Analytics is consent-gated and the enquiry form never sends personal data to analytics.

## Issues found

| # | Priority | Issue | Evidence | Status |
|---|---|---|---|---|
| 1 | P1 | `https://worksbeyond.com/` served the full site (200) next to `https://www.worksbeyond.com/` | curl, 24 Dec | Fixed in code: 308 to www |
| 2 | P2 | `works-beyond.vercel.app` and `worksbeyondwebsite.vercel.app` served indexable copies | curl, 200, no robots header | Fixed: `X-Robots-Tag: noindex, nofollow` on `*.vercel.app` |
| 3 | P2 | Home title "Creative & technology studio in Hyderabad" named no service people search for | crawl | Fixed |
| 4 | P2 | Contact title "Start a project with Works Beyond \| Works Beyond" repeated the brand | crawl | Fixed |
| 5 | P3 | Several service titles ran past about 60 characters before the brand suffix | crawl | Fixed |
| 6 | P2 | JSON-LD nodes were not linked: services had no `@id`, nothing pointed from the Organization to its services | source | Fixed |
| 7 | P2 | Organization `logo` was an SVG of the retired navy logo; `image` was the old navy social tile | crawl | Fixed: 512 px PNG of the current mark |
| 8 | P3 | Case studies had no CreativeWork markup; About and Contact had no page type | crawl | Fixed |
| 9 | P3 | Service and article pages shared the generic site share card | crawl | Fixed: page-specific cards |
| 10 | P3 | No `/llms.txt`; robots.txt had no explicit AI crawler policy | 404 / robots.txt | Fixed (training-bot policy left to the owner) |
| 11 | P3 | Bing verification not supported | source | Fixed: `BING_SITE_VERIFICATION` |
| 12 | P3 | All contact clicks were one event; no form attempt event; no lead source | source | Fixed |
| 13 | P2 | Case studies are thin (about 245 words) with no problem, approach or result detail | crawl | **Owner input needed**: real project facts |
| 14 | P2 | Only 3 articles; no content for many service questions people ask | crawl | Plan in `90-DAY-CONTENT-PLAN.md` |
| 15 | P1 | No Google Business Profile, Search Console or Bing Webmaster setup confirmed | owner | **Owner action**: `GOOGLE-BING-SETUP-GUIDE.md` |
| 16 | P2 | "Works Beyond" has no exact-match search presence yet; unrelated agencies use similar names (Beyond, The Beyond Collective, Works.) | public search, 24 Dec | Entity plan in `GEO-AEO-STRATEGY.md` and `BACKLINK-STRATEGY.md` |
| 17 | P3 | Long article titles (up to about 80 characters) will be cut in results | crawl | Accepted: the full headline is the honest title; the start of each one carries the topic |

## Things deliberately not done

- **No city or district landing pages.** Templated "web design in [area]" pages are common among competitors, but they are thin duplicates that Google's spam policies target. The site serves Hyderabad, Telangana, Andhra Pradesh, India and worldwide from real service pages.
- **No ratings, reviews, street address, founding date, team size or awards in markup.** None has been supplied as verified fact.
- **No new service pages** for SaaS, CRM/ERP, UGC ads, packaging, paid ads or SEO as a service. The brief lists them, but the site and brand kit list eight services. Adding pages for services the studio may not actually sell would be unsupported claims. Listed for the owner to confirm.
