# Google and Bing setup guide (owner actions)

All of these need the owner's own accounts, so the studio's business Google and Microsoft accounts should own them. Nothing here costs money.

## 1. Google Search Console
1. Go to search.google.com/search-console and click Add property.
2. **Recommended: Domain property** `worksbeyond.com`. Verify by adding the TXT record Google shows at **GoDaddy** (DNS, Add record, type TXT, name `@`). This covers www, the bare domain and http in one property.
3. Alternative: URL-prefix property `https://www.worksbeyond.com/` with the HTML tag method. Copy only the `content="..."` value into Vercel as `GOOGLE_SITE_VERIFICATION` (Project, Settings, Environment Variables, Production), then redeploy.
4. Sitemaps: submit `https://www.worksbeyond.com/sitemap.xml`.
5. URL Inspection: request indexing for `/`, `/services`, and the 8 service pages.
6. Check weekly for the first month: Pages (indexing), Performance (queries), Enhancements (breadcrumbs, FAQ).

## 2. Bing Webmaster Tools (also feeds Copilot and DuckDuckGo)
1. Go to bing.com/webmasters and sign in.
2. The fastest route is **Import from Google Search Console**, which copies the verified site and sitemap.
3. Otherwise, use the meta tag method: put the `msvalidate.01` content value into Vercel as `BING_SITE_VERIFICATION` and redeploy.
4. Submit the sitemap if it wasn't imported.
5. Optional: **IndexNow** lets the site notify Bing and Yandex when pages change. It's not needed at this size; Bing reads the sitemap. Add it later if content grows.

## 3. Google Analytics 4 (optional)
1. Create a GA4 property and web data stream for `https://www.worksbeyond.com`.
2. Put the Measurement ID (`G-...`) into Vercel as `NEXT_PUBLIC_GA_ID` and redeploy. It loads only after a visitor accepts analytics cookies.
3. Mark `generate_lead` as a **key event** (Admin, Events). Details in `CONVERSION-TRACKING-GUIDE.md`.
4. Link GA4 to Search Console (Admin, Product links).

## 4. Google Business Profile
See `LOCAL-SEO-STRATEGY.md` section 1.

## 5. Vercel settings still pending
- Environment variables for email on the **works-beyond** project: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (or `BREVO_API_KEY`), `MAIL_FROM`, `SUPPORT_NOTIFICATION_EMAIL`. Then redeploy. Without them the enquiry form can't deliver.
- Optional: `AI_TRAINING_CRAWLERS=block` if you choose to opt out of AI training crawlers.
- Optional: Domains, set `worksbeyond.com` to Redirect to `www.worksbeyond.com` (308). The code already does this; the Vercel setting is a second layer.
- Recommended: make the GitHub repository `worksbeyond2026/Works-Beyond` **private**.
