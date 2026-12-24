# Production SEO checklist (run after each deploy that touches SEO)

## Before deploy (local)
- [ ] `npx tsc --noEmit`, `npx eslint .`, `npm run build`, `npm test` all pass (CI runs these too)
- [ ] The owner has approved the push to `main` (push to `main` deploys production)

## Right after deploy (about 5 minutes)
Replace nothing; run these as they are:

```powershell
curl.exe -sI https://worksbeyond.com/work
```
Expect `308` and `location: https://www.worksbeyond.com/work`.

```powershell
curl.exe -sI https://works-beyond.vercel.app/
```
Expect `x-robots-tag: noindex, nofollow`.

```powershell
curl.exe -sI https://www.worksbeyond.com/
```
Expect `200` and **no** `x-robots-tag`.

- [ ] https://www.worksbeyond.com/robots.txt shows the three crawler groups and the sitemap
- [ ] https://www.worksbeyond.com/sitemap.xml lists 28 URLs
- [ ] https://www.worksbeyond.com/llms.txt loads as text
- [ ] https://www.worksbeyond.com/services/websites/opengraph-image shows the share card
- [ ] View source on any page: one `og:image`, canonical on `https://www.worksbeyond.com/...`

## Validation (manual)
- [ ] Google Rich Results Test (search.google.com/test/rich-results) on `/`, `/services/websites`, `/insights/is-your-business-on-google`: Breadcrumb and FAQ valid, no errors
- [ ] Schema Markup Validator (validator.schema.org) on `/work/tiny-treats`: Organization, WebSite, WebPage, CreativeWork, no errors
- [ ] Share a service URL on WhatsApp: the card shows the service name
- [ ] Search Console URL Inspection on the home page: "URL is on Google" or request indexing

## Within a week
- [ ] Search Console Pages report: no new "Duplicate without user-selected canonical" for the bare domain
- [ ] No vercel.app URLs in search results (search `site:vercel.app works beyond`)
