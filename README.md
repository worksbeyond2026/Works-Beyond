# Works Beyond website

The studio's own site: a cinematic, scroll-driven Next.js build around one idea from the logo:
**fourteen dots in a grid, and one orange dot that went beyond it.** That dot leads the eye through every page.

- **Stack:** Next.js 16.5 (App Router, Turbopack, every page prerendered as static HTML), React 19, TypeScript, Tailwind CSS v4,
  Three.js via React Three Fiber + drei, GSAP 3.15 + ScrollTrigger, Lenis smooth scroll, Zod.
- **Pages (34 prerendered routes):** Home, Studio (`/about`), Services + 8 service pages, Work + 3 case studies,
  Process, Insights + 3 articles, Contact (with a working enquiry API), Privacy, Terms and a branded 404.

---

## 1. Run it

Requires Node.js 20.9+ (tested on Node 24).

```bash
npm install
cp .env.example .env.local     # then fill in what you have
npm run dev                    # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server with hot reload |
| `npm run build` | Production build (type-checks and prerenders every page) |
| `npm start` | Serve the production build |
| `npm run lint` | ESLint (Next.js + React Hooks rules) |
| `npm run typecheck` | Type-check only |
| `npm test` | Regression tests against the production build (run `npm run build` first). Email is always disabled in tests. |
| `npm run test:portal` | The client portal's end to end suite (needs PostgreSQL; see `docs/portal/DEVELOPMENT.md`) |
| `npm run verify` | Lint + type-check + build + tests: what CI runs on every push |

## 2. Environment variables

All are optional. The real domain, email and phone are already built in as defaults in `src/config/site.ts`
(`https://www.worksbeyond.com`, `hello@worksbeyond.com`, `+91 90146 21810`, which is also WhatsApp); the variables only override them.
**Anything else left blank is hidden** on the site and left out of structured data.
Nothing is ever made up in its place. See `.env.example` for the annotated list.

| Variable | Where it shows |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | Canonical URLs, sitemap, robots, Open Graph, JSON-LD. **Set this before launch.** |
| `NEXT_PUBLIC_CONTACT_EMAIL` / `NEXT_PUBLIC_CONTACT_PHONE` | Footer, contact page, Organization schema |
| `NEXT_PUBLIC_WHATSAPP_NUMBER` | WhatsApp buttons (digits with country code, e.g. `9190…`) |
| `NEXT_PUBLIC_INSTAGRAM_URL`, `_LINKEDIN_URL`, `_YOUTUBE_URL`, `_X_URL` | Footer, contact page, `sameAs` in schema |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` | Preferred enquiry delivery (e.g. Brevo SMTP relay). The logos are embedded in the email, so they show without hosting. |
| `BREVO_API_KEY`, `MAIL_FROM`, `SUPPORT_NOTIFICATION_EMAIL` | Enquiry delivery by email through [Brevo](https://brevo.com) (used first when set). The visitor's address is set as Reply-To. |
| `RESEND_API_KEY`, `ENQUIRY_TO_EMAIL`, `ENQUIRY_FROM_EMAIL` | Alternative: delivery through [Resend](https://resend.com) |
| `ENQUIRY_WEBHOOK_URL` | Alternative: enquiry POSTed as JSON to Zapier / Make / n8n / a CRM |
| `NEXT_PUBLIC_GA_ID` | Optional Google Analytics 4 measurement ID (`G-…`). Loads **only after** the visitor allows Analytics in the cookie banner; adds the Google hosts to the CSP only when set. Events: `generate_lead` (enquiry sent), `contact_click` (phone / email / WhatsApp), `cta_click` (links to /contact). |
| `GOOGLE_SITE_VERIFICATION` | Optional Search Console HTML-tag verification code (the `content` value only). |

Server-only keys (Resend, webhook) must **not** start with `NEXT_PUBLIC_`.

## 3. Deploy

**Vercel (recommended):** import the GitHub repository (the Next.js app is the repository root, so leave *Root Directory* as is).
Add the variables above under *Settings → Environment Variables*, then deploy. No other configuration is needed.
Security headers, the 404 proxy and caching rules ship in the code (`next.config.ts`, `src/proxy.ts`).

**Any Node host:** `npm ci && npm run build && npm start` (honours `PORT`). Put it behind HTTPS.

Before going live:
1. Point `www.worksbeyond.com` at the host, and redirect the bare `worksbeyond.com` to `www`.
2. Configure Brevo (or Resend, or a webhook) in the host's environment variables (`.env.local` is not deployed). With none configured in production, the form returns
   a clear error instead of silently dropping enquiries.
3. Send one real test enquiry from the live site.
4. Submit `https://<domain>/sitemap.xml` in Google Search Console, and create or claim the Google Business Profile.

## 4. How it's built

```
src/
  app/                    routes (one folder per page), sitemap.ts, robots.ts, manifest.ts, opengraph-image.tsx
    api/enquiry/route.ts  enquiry endpoint: validation, rate limit, honeypot, delivery
  config/site.ts          name, tagline, nav, contact + socials (from env)
  content/                services.ts · work.ts · insights.ts · process.ts   ← edit copy here
  components/
    brand/                Logo, LogoMark (the 15-dot symbol as data)
    three/HeroScene.tsx   the WebGL hero (R3F): dot lattice + pearl mark + orange dot
    home/                 Hero, Manifesto (pinned), ServicesReel (horizontal), ProcessPath, WorkPreview
    motion/               SmoothScroll (Lenis), PageTransition (curtain + TLink), SplitReveal, Cursor
    media/Turntable.tsx   scroll-scrubbed image-sequence "turntables" for the 3D objects
    layout/               Header, Footer (+ DotField canvas), PageHeader, LegalPage
    contact/EnquiryForm   3-step accessible form
  lib/                    gsap.ts (plugin registration), seo.ts (metadata + JSON-LD builders), enquiry.ts (shared Zod schema)
public/
  brand/                  logo SVGs and social image from the brand kit
  media/objects/<name>/   01.webp…NN.webp turntable frames + still.webp (+ still-720.webp)
  hdri/                   studio_small_09_1k.hdr (Poly Haven, CC0)
```

**Motion system.** GSAP's ticker drives Lenis, so the page has one animation loop. ScrollTrigger handles
the pinned manifesto (scattered "vendor" dots assemble into the logo), the horizontal services reel and the
process path. Page changes play a navy curtain in which the logo dots assemble. Everything respects
`prefers-reduced-motion`: smooth scroll, pinning and the 3D scene switch off and each section shows its final state.

**3D and performance.** The hero first paints a lightweight SVG mark. The ~1 MB Three.js bundle loads on the
visitor's first interaction, or 3.5 s after load. It is skipped entirely with reduced motion, Save-Data
or no WebGL. Phones and low-core devices get a compact scene: lower DPR, no HDRI, fewer particles. Rendering
pauses whenever the hero is off-screen. Turntable frames lazy-load 800 px before they're needed.

**SEO.**
- Per-page titles, descriptions, canonicals and Open Graph data, plus a generated OG image.
- JSON-LD: `Organization` + `ProfessionalService` (city-level address, `areaServed` Hyderabad / Telangana /
  Andhra Pradesh / India), `WebSite`, `BreadcrumbList`, `Service`, `FAQPage`, `Article` and `CreativeWork`.
- Sitemap and robots. One page per service, with no duplicate city pages or invented street address.

**Enquiry emails.** Each enquiry sends two branded emails (`src/lib/email/templates.ts`):
- **Team alert** to `SUPPORT_NOTIFICATION_EMAIL`. It carries every detail, a reference number (e.g. `WB-261223-K7Q2`),
  and one-tap Reply / Call / WhatsApp buttons. Replying goes to the customer.
- **Customer confirmation.** It covers their request summary, the reference, the next steps, your services and
  contact links. Replying goes to `hello@worksbeyond.com`. If this email fails, the enquiry is still accepted
  and the failure is logged.

You can preview both designs in development at `/api/enquiry/preview?type=team` and `?type=customer`.
That route returns 404 in production. Both layouts are fluid up to 600 px; on phones the columns stack and the
buttons go full width. With SMTP the logo PNGs are embedded inline (`src/lib/email/inline-images.ts`,
generated from `public/brand/email/`). With the HTTP APIs they load from the deployed site.

**Enquiry security.** The same Zod schema validates on client and server. Other protections:
- 5 requests per 10 min per IP, plus an origin check.
- A hidden honeypot field, and a minimum fill time.
- Output escaping in the email, and no secrets in the browser.

The in-memory rate limiter resets per server instance. On serverless hosting at scale, swap it for
Upstash / Vercel KV.

### Editing content
- **Add a case study:** add an entry to `src/content/work.ts`, put images in `public/media/objects/<name>/`.
  The page, sitemap entry and schema are generated.
- **Add an article:** add an entry to `src/content/insights.ts` (blocks: `p`, `h2`, `ul`, `quote`).
- **Edit a service:** `src/content/services.ts` holds copy, capabilities, deliverables, approach, FAQs and SEO title.
- After changing content dates, update `UPDATED` in `src/app/sitemap.ts`.

## 5. Business details still needed

The site deliberately ships **without** anything that wasn't supplied. Before launch, please provide:

- [x] Domain: www.worksbeyond.com
- [x] Public email (hello@worksbeyond.com) and phone (+91 90146 21810)
- [x] WhatsApp: same number (wa.me/919014621810)
- [x] Email delivery: Brevo is wired in, and a test enquiry was received on 23 Dec 2026 (test keys in `.env.local`).
      Before launch: turn off Brevo's *Authorised IPs* restriction for Vercel/serverless, verify `hello@worksbeyond.com`
      as the sender and authenticate worksbeyond.com (SPF/DKIM) in Brevo. Then set new keys in the host's env settings.
- [ ] Instagram / LinkedIn / YouTube / X profile links
- [ ] (Optional) a public business address, only if you want one shown. Otherwise the city-level "Hyderabad" stays.
- [ ] Client projects you have permission to publish (brief, what we did, real outcome, images)
- [ ] Any genuine client testimonials (name + permission)
- [ ] Review of the legal pages (`/privacy`, `/terms`) by your adviser. They are sensible drafts, not legal advice.
- [ ] Confirmation of the 8 services as listed (UI/UX shown as its own service; motion graphics under Video;
      social media under Digital marketing)

## 6. QA report (23 Dec 2026)

> Superseded by the production-readiness audit of 24 Dec 2026: see [PRODUCTION_READINESS_REPORT.md](PRODUCTION_READINESS_REPORT.md).

**Checks:** `tsc --noEmit` reports 0 errors. ESLint reports 0 errors and 0 warnings. `next build` succeeds,
with 34/34 routes prerendered.

**Lighthouse 13.9.1.** Measured against the local production build (`next start`) on this machine.
Mobile uses Lighthouse's default simulated slow-4G + 4× CPU throttling.

| Page | Perf (mobile) | A11y | Best practices | SEO | LCP (mobile) | CLS | TBT (mobile) |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Home | 93 | 100 | 100 | 100 | 0.9 s | 0 | 320 ms |
| Work | 99 | 100 | 100 | 100 | 1.4 s | 0 | 130 ms |
| Case study (launch film) | 99 | 100 | 100 | 100 | 1.7 s | 0 | 90 ms |
| Service (AI automation) | 99 | 100 | 100 | 100 | 1.4 s | 0 | 150 ms |
| Process | 96 | 100 | 100 | 100 | 0.8 s | 0 | 220 ms |
| Article | 95 | 100 | 100 | 100* | 0.8 s | 0 | 260 ms |
| Studio (about) | 98 | 100 | 100 | 100 | 0.8 s | 0 | 160 ms |
| Insights | 98 | 100 | 100 | 100 | 0.8 s | 0 | 180 ms |
| Contact | 98 | 100 | 100 | 100 | 0.8 s | 0 | 170 ms |

Desktop preset: every page measured (home, about, work, process, insights, services/websites, contact)
scored 100 on Performance, with 98–100 on the other categories.

\* SEO was 92 on the first run because of a generic "Learn more" link label. The label now names the
service, and SEO scored 100 when the page was re-measured.

**Lab vs field.** These are lab scores from one machine. Real-world Core Web Vitals (including INP, which
Lighthouse can't measure) should be read from Search Console / Vercel Speed Insights after launch.
The hero defers its 3D scene, so the scene's main-thread cost lands after load, at first interaction.
It is not removed.

**Fixes made during QA:**
- The 3D hero is deferred: home mobile Performance went from 70 to 93, and TBT from 2.7 s to 0.3 s.
- The dimmed process steps were raised to AA contrast.
- Heading levels were corrected on `/process`.
- Work covers now use responsive `srcset`: mobile LCP went from 2.7 s to 1.4 s.
- The header picks its light/dark tone before first paint, so there is no flash on light pages.
- Service-page headlines resized so long names don't clip.
- After sending, the enquiry form scrolls to the confirmation and moves focus to it.
- All lint/type errors are cleared, including deterministic particle seeds instead of `Math.random` in render.

**Manually tested in the browser:**
- Viewports: 375×812 (mobile), 768×1024 (tablet) and about 1200 px desktop.
- Hero intro, the manifesto pin, the horizontal services reel and turntables.
- Process path, work-list hover lens, footer dot field, the page-transition curtain, and the mobile menu
  (open, focus, navigate).
- 404 page, served with a real 404 status.
- The full enquiry flow: per-step validation messages, consent required, a successful submit reaching the
  server, and the thank-you state.
- No horizontal overflow at any tested width. No console errors in production.

**Not yet tested:** real Safari/iOS and Firefox devices, screen-reader passes (VoiceOver/NVDA), and live email
delivery, which needs your Resend or webhook credentials.

## 7. Credits and licences

- Brand assets, logo and 3D object renders: Works Beyond brand kit (own work).
- HDRI `studio_small_09` by Sergej Majboroda, [Poly Haven](https://polyhaven.com/a/studio_small_09), CC0.
- Fonts: Anybody and Instrument Sans (SIL Open Font License), self-hosted via `next/font`.
- Libraries are all MIT-licensed. GSAP is free for commercial use under GreenSock's standard licence.

## 8. Build notes (skills used)

These design and engineering skills were loaded and read through the `skills` CLI:
- frontend-design
- gsap-core, gsap-react, gsap-scrolltrigger, gsap-performance and gsap-framer-scroll-animation
- ui-ux-pro-max: its design-system search was run. Its suggested palette and fonts were rejected in favour of the
  brand kit, and its storytelling structure and pre-delivery checklist were used.
- vercel-react-best-practices
- motion-doctrine

Two requested skills (`design-taste-frontend`, `gsap-scrolltrigger-storytelling`) were **blocked by the
skills.sh security audit**, one of them flagged for malware, and were not installed or bypassed.
`design-taste-frontend-v1` and a `gsap` skill in the hyperframes repo do not exist; the official GreenSock
skills were used instead.
