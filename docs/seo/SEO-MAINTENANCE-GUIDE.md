# SEO maintenance guide

## Adding content (the site does the SEO wiring)

| To add | Edit | Gets automatically |
|---|---|---|
| An article | `src/content/insights.ts` (set `service` to the related service slug) | Page, sitemap entry, llms.txt line, share image, Article markup linked to the service |
| A case study | `src/content/work.ts`, plus a screenshot in `public/media/clients/` | Page, sitemap, llms.txt, CreativeWork markup, link from each service it used |
| A service | `src/content/services.ts` | Page, sitemap, llms.txt, share image, Service markup, Organization offer catalogue, enquiry form option |

Writing rules:
- Title at most about 55 characters (the brand suffix is added). Description 120 to 160 characters.
- No dash or hyphen characters in copy. The test suite will fail if one slips in.
- Only verified facts: no invented numbers, clients, quotes, ratings or awards.

## Changing contact or social details
- Phone, email, WhatsApp: environment variables (see `.env.example`), with defaults in `src/config/site.ts`.
- Social profiles: `NEXT_PUBLIC_INSTAGRAM_URL`, `NEXT_PUBLIC_LINKEDIN_URL`, `NEXT_PUBLIC_X_URL`, `NEXT_PUBLIC_YOUTUBE_URL`. A configured profile appears in the footer and contact page, in `sameAs` markup and in llms.txt. **X is hidden until its URL is set.**
- After changing them, update the same details on Google Business Profile and directories (NAP consistency).

## Routine

| When | Task |
|---|---|
| Weekly (first 2 months) | Search Console: indexing errors and new queries |
| Monthly | AI visibility benchmark (`GEO-AEO-STRATEGY.md`); backlinks sheet; rewrite titles of pages with impressions but low click-through |
| Quarterly | Re-run the crawl and Lighthouse; refresh `COMPETITOR-ANALYSIS.md`; review the crawler list in `src/app/robots.ts` (new AI agents appear often) |
| Yearly | Re-check every article for outdated prices or advice; update `dateModified` by editing the article date only when the content really changed |

## Guard rails in code
- `tests/site.test.mjs` and `tests/seo.test.mjs` run on every push (GitHub Actions). If a change breaks a canonical, title, schema link, redirect or the dash rule, CI fails before it can be merged.
- Don't add `noindex` to public pages, ratings markup, or per-city pages without revisiting `LOCAL-SEO-STRATEGY.md`.
