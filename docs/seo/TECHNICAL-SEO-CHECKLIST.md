# Technical SEO checklist

Status as of 24 December 2026, checked against the local production build. "Auto" means the check runs in `npm test` on every push.

## Crawling and indexing
- [x] `robots.txt` allows the site, blocks `/api/`, lists the sitemap (auto)
- [x] AI search agents named explicitly; training crawlers switchable with `AI_TRAINING_CRAWLERS` (auto)
- [x] `sitemap.xml` built from the content modules; every URL returns 200 (auto)
- [x] No `noindex` on public pages (auto); `/api/*` and `*.vercel.app` send `X-Robots-Tag: noindex` (auto)
- [x] Unknown slugs return a real 404 (auto)
- [x] One canonical host: bare domain 308 to www (auto); `http` 308 to `https` (Vercel)
- [x] Trailing slash 308 to no slash (Next default)
- [x] Self-referencing canonical on every page (auto)
- [ ] Sitemap submitted in Google Search Console and Bing Webmaster Tools (**owner**)
- [ ] Vercel domain setting: `worksbeyond.com` redirects to `www.worksbeyond.com` (**owner**, optional backup to the code rule)

## On-page
- [x] Unique, non-empty title and description on every page (auto)
- [x] Titles at most 70 characters including the brand, except article headlines (auto)
- [x] Exactly one H1 per page (auto)
- [x] Every image has `alt` (auto)
- [x] No dash or hyphen characters in visible copy (owner rule, auto)
- [x] `lang="en"`, viewport, theme colour, favicons, manifest
- [x] Breadcrumbs visible and in markup on inner pages

## Structured data
- [x] JSON-LD parses on every page (auto)
- [x] Organization + WebSite on every page, linked by `@id` (auto)
- [x] Service pages: Service with provider set to the Organization (auto)
- [x] Case studies: CreativeWork with creator set to the Organization (auto)
- [x] Page types: AboutPage, ContactPage, CollectionPage + ItemList
- [x] No ratings, reviews or street address (auto)
- [ ] Validate in Google's Rich Results Test and the Schema.org validator after deploy (**manual**, links in `PRODUCTION-SEO-CHECKLIST.md`)

## Social and sharing
- [x] Open Graph and X tags on every page (auto)
- [x] Page-specific share images for services and articles (auto)
- [x] Case studies use their site screenshot

## Performance (Lighthouse, local production build)
- [x] Mobile LCP about 1.1 s, CLS 0, Lighthouse SEO 100
- [x] Animations are compositor-only (transform and opacity)
- [x] Fonts self-hosted via `next/font`; images in WebP with sized variants
- [ ] Field data (Core Web Vitals in Search Console) once traffic exists (**owner**, needs 28 days of data)

## Security headers that also affect trust
- [x] HSTS, CSP, X-Content-Type-Options, X-Frame-Options, Referrer-Policy, Permissions-Policy
- [x] No framework header (`poweredByHeader: false`)

## AI retrieval
- [x] Server-rendered HTML; core content readable without JavaScript
- [x] `/llms.txt` generated from content (auto)
- [x] FAQ blocks on home and service pages, with FAQPage markup
