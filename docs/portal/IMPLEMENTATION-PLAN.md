# Works Beyond Client Portal: architecture and phased plan

Status: Phases 1 to 8 complete and tested locally on branch `feature/client-portal`: foundation, services and projects, meetings and documents, proposals and quotations, electronic signatures, invoices and payments (Razorpay test mode only), file storage and delivery, and hardening (onboarding, dashboard, automation, operations, backups). Nothing is deployed and live payments are off. Next: deployment to staging with the owner, following docs/DEPLOYMENT.md. See docs/DEVELOPMENT.md for setup, tests and the security model.

## 1. What exists today (review findings)

| Area | Finding | Consequence for the portal |
|---|---|---|
| Website | Next.js 16.5.3 (App Router, Turbopack, every page prerendered at build time), React 19.3, Tailwind v4, mostly static pages, one API route (`/api/enquiry`) | The marketing site must stay static and fast; the portal is dynamic and authenticated, so it has its own root layout and front door inside the same app |
| Data | No database, no auth, no file storage | Everything in the portal is new: no existing records to migrate or overwrite |
| Email | nodemailer through Brevo SMTP (or the Brevo API), branded HTML templates in `src/lib/email` | Reuse the same Brevo account and the same visual language |
| Security | Strict CSP, consent-gated analytics, rate-limited enquiry endpoint, real 404s via `src/proxy.ts` | The portal gets its own stricter CSP (no analytics at all) and its own cookies |
| Hosting | Vercel project "works-beyond" | Vercel Hobby is non-commercial only (see section 6) |
| Local tools | Node 24, PostgreSQL 18 installed, no Docker | Development and tests run against a real local PostgreSQL |

## 2. Key architecture decisions

1. **Part of the website's app, one deployment** (the owner's decision, 25 Dec 2026: no subdomain, no second project). Pages in `src/app/(portal)` with their own root layout; the website's pages are in `src/app/(site)`.
   - The website stays static, cached and fast; every portal page renders per request (`dynamic = "force-dynamic"` in its root layout) and is `no-store`. `cacheComponents` is off for the whole app: the website reads no request data, so its pages stay prerendered, and the portal keeps real HTTP redirects and a nonce on every script.
   - Separate CSP (a per request nonce), headers and front door (`src/portal/proxy-portal.ts`, called from `src/proxy.ts`); portal pages never load the website's shell or Google Tag Manager. Because both share one origin, Tag Manager may hold only trusted tags.
   - Without the portal's settings (`DATABASE_URL`, `BETTER_AUTH_SECRET`) its addresses are a 404, so the website deploys on its own.
   - The same design tokens (white, black, orange "Soft Studio", Urbanist) so it feels like one brand.
2. **Modular monolith.** `src/server/<domain>/` holds each business domain (clients, projects, meetings, documents, signatures, billing, payments, files, notifications, automation). Each domain has `schema.ts` (Zod), `service.ts` (business rules), and talks to Prisma only through its service. Route handlers and server actions stay thin: authenticate, authorize, validate, call a service. This keeps a later move to NestJS mechanical.
3. **Prisma 7.10 with PostgreSQL** (Neon in production). Prisma 8 is newer, but Better Auth 1.7 supports Prisma up to 7, so 7.10 is the stable choice.
4. **Better Auth 1.7**: admin email + password with mandatory TOTP two-factor; clients sign in passwordless with email OTP after accepting a single-use, expiring invitation. Public sign-up is disabled for everyone.
5. **Authorization in one place**: `src/server/auth/policy.ts`. Every service function receives an `Actor` (`ADMIN` or `CLIENT` + clientId resolved from the session, never from the request). Client queries are always scoped by the actor's own clientId. Deny by default.
6. **Money in integer minor units** (paise) stored as PostgreSQL `BIGINT`, never floats, and every total computed on the server. A 32 bit integer would cap at about ₹2.1 crore, so `BIGINT` is used.
7. **Database outbox + job table** for automation: business changes and their follow-up jobs are written in the same transaction; a worker leases jobs with `FOR UPDATE SKIP LOCKED`, retries with backoff, and dead-letters after the limit. The worker runs after each request (Next.js `after()`) and on a scheduled tick.
8. **PDFs**: HTML/CSS templates rendered by headless Chromium (`playwright-core` + `@sparticuz/chromium` on serverless, local Chrome in development), with request interception that blocks every network request except bundled assets (SSRF guard), then `pdf-lib` for signature stamping and the audit page. Finalized PDFs are stored once with a SHA-256 hash and never regenerated on download.
9. **Files**: Cloudflare R2 (S3 API) private bucket, short-lived presigned URLs, every access authorized against ownership. In development a local filesystem driver with the same interface.
10. **Payments**: manual (UPI/bank/cash/cheque with admin verification) always available; Razorpay test mode first, live only after your approval.
11. **Signatures**: typed (bundled OFL handwritten fonts), drawn (`signature_pad`) or uploaded (PNG/JPEG only, re-encoded). Evidence: document hash before and after, consent text version, OTP verification, server timestamp. Described honestly as electronic signatures, not certificate-backed digital signatures or Aadhaar eSign.

## 3. Phases

Each phase ends working end to end with tests, and is committed on the feature branch.

| Phase | Scope |
|---|---|
| **1. Foundation** | Portal app scaffold with brand design system; Prisma schema for users, sessions, clients, contacts, invitations, settings, audit log, outbox/jobs, notifications, email log; Better Auth (admin password + 2FA, client invitation + email OTP); policy layer; admin client registration with reference numbers and duplicate detection; client portal shell; email queue through Brevo; health check; tests including cross-client access |
| **2. Services and projects** | Service catalogue and packages; projects with reference numbers and a state machine with configurable prerequisites; milestones; project updates; in-app notifications with polling |
| **3. Meetings and documents** | Meetings (schedule, reschedule, cancel, complete, ICS invites with meeting link fallback; Google Calendar optional); structured notes; document templates with versions and variables; PDF engine; meeting summary PDF |
| **4. Commercial** | Proposals and quotations with versions, line items, server totals, acceptance; immutable accepted versions; change requests |
| **5. Signatures** | Signature requests, signatories, typed/drawn/uploaded signing, OTP verification, evidence, final signed PDF, verification page |
| **6. Billing and payments** | Invoices (advance, milestone, final, recurring), atomic numbering, tax configuration, manual payment submissions and verification, Razorpay orders, checkout, webhooks, receipts, refunds |
| **7. Delivery** | R2 storage, deliverables with versions, approvals per version, revision tracking, support requests, retainers |
| **8. Hardening** | Dashboard metrics, onboarding forms per service, reminders, audit review screens, full lifecycle Playwright test, security tests, performance and accessibility checks, deployment, backup and recovery documents |
| **9. Client care** | Websites, domains and hosting per client; AMC agreements with frozen versions and yearly terms; complimentary update allowance; client update requests; renewal calendar and reminders; email and WhatsApp messages; maintenance history; care reports; website checks; Excel exports; care analytics (see `docs/CLIENT-CARE-PLAN.md`) |

## 4. Accounts needed (only when we deploy, not for development)

| Service | Why | Who creates it |
|---|---|---|
| Neon | Production PostgreSQL | You |
| Cloudflare R2 | Private file storage | You |
| Razorpay | Test keys first, live keys only after approval | You |
| Brevo | Already exists; same account | Done |
| Hosting | See section 6 | You decide |

## 5. Assumptions (reversible, documented)

- Currency INR by default; amounts in paise. GST is off until you configure your GSTIN and rates in Settings.
- One admin account (the owner). The data model allows more admins later without an employee portal.
- Client contact persons each get their own sign-in for the same client company; all see the same company records.
- Timezone Asia/Kolkata by default, stored in UTC.

## 6. Hosting decision (25 Dec 2026)

The owner decided to stay on Vercel's free Hobby plan for now, for both the website and the portal, and to revisit later.
Known risk, accepted by the owner: Vercel's fair use guidelines limit Hobby to non-commercial use, and Vercel may pause
projects that break them. Revisit before the portal takes live payments. Fallbacks that allow commercial use for free:
Netlify's free plan, or upgrading to Vercel Pro. The portal stays host neutral (plain Next.js, PostgreSQL, a cron
endpoint) so moving later is a configuration change, not a rewrite.
