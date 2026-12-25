# Works Beyond Portal: development guide

The portal is part of the website's Next.js app: pages in `src/app/(portal)` (its own root layout, separate from the website's `src/app/(site)`), code in `src/portal`, the database schema in `prisma/`, tests in `tests/portal`. It is served on `www.worksbeyond.com` (no subdomain, one deployment; see DEPLOYMENT.md). Run every command below from the `website` folder.
It never shares code, cookies or a database with the public website.

## Stack

| Part | Choice | Why |
| --- | --- | --- |
| App | Next.js 16.5 (App Router, server actions), React 19, TypeScript strict | Same as the website |
| Database | PostgreSQL with Prisma 7.10 (`@prisma/adapter-pg`) | Better Auth 1.7 supports Prisma up to 7 |
| Auth | Better Auth 1.7: password plus TOTP for admins, email one time codes for clients | Free, self hosted, no per user fees |
| Email | Brevo API, any SMTP, or local files (development only) | Brevo is already used by the website |
| Validation | Zod 4 on the server for every input | One rule set for actions and services |
| Tests | `node:test` plus `playwright-core` driving the installed Chrome | No browser download, no paid service |

Forms use React server actions with `useActionState` instead of React Hook Form, to keep dependencies down.

## First time setup (Windows)

1. Install PostgreSQL 16 or newer. The examples use a private cluster in `portal/.pgdata` on port 5433:

   ```powershell
   initdb -D .pgdata -U portal --auth=trust -E UTF8 --locale=C
   pg_ctl -D .pgdata -o "-p 5433 -c listen_addresses=localhost" -l .pgdata/server.log start
   psql -h localhost -p 5433 -U portal -d postgres -c "create database wb_portal" -c "create database wb_portal_test"
   ```

   Trust authentication is only acceptable because the cluster listens on localhost. Never use it on a server.

2. Copy `.env.example` to `.env` and fill it in. For local work set `APP_ENV=local`, `PORTAL_URL=http://localhost:3000`
   and `MAIL_TRANSPORT=file`. Generate secrets with
   `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.
3. `npm install`, then `npm run db:deploy` (applies migrations) and `npm run db:seed` (creates the first admin from
   `ADMIN_EMAIL`, `ADMIN_NAME`, `ADMIN_INITIAL_PASSWORD`; it refuses if an admin already exists).
4. `npm run dev` and open http://localhost:3000/admin/sign-in. The first sign in asks you to set up two factor.

With `MAIL_TRANSPORT=file`, every email (invitations, sign in codes) is written to `.storage/mail/*.json`.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` / `npm run build` / `npm start` | Port 3000 (website and portal) |
| `npm run db:migrate` | Create a new migration during development |
| `npm run db:deploy` | Apply migrations (safe, never drops data) |
| `npm run db:seed` | Create the first admin |
| `npm run test:portal` | Portal end to end suite (build first); `npm test` runs the website's tests |
| `SCREENSHOTS=1 npm run test:portal` | Also saves key screens to `test-results/` |

## Tests

`npm run test:portal` needs a production build (`npm run build`) and `.env.test`, a copy of `.env` with `APP_ENV=test`,
`PORTAL_URL=http://127.0.0.1:3201` and a `DATABASE_URL` whose database name contains `wb_portal_test`.

Each run creates a brand new database `wb_portal_test_run_<timestamp>` next to it, applies the migrations with
`migrate deploy`, seeds an admin, starts the built app on port 3201, runs the suite in Chrome and over HTTP, and then
drops only that run database. Existing databases are never reset or truncated.

Covered today: security headers and nonce CSP, route guards and forged cookies, sign up lockout, admin password plus
TOTP (including that a password alone gives no session), sign in rate limits, no email codes for admins, client
registration in the browser (reference numbers, duplicate email, similar name confirmation, values kept after an
error), invitation emails, invitation links not being used up by viewing, single use invitations, client email code
sign in, wrong code limits, tenant isolation (client A cannot see client B or reach any admin page), turning off
access ending sessions at once, audit log immutability, concurrent numbering, and the email queue delivering
everything.

Phase 2 adds: the seeded service catalogue (no invented prices), package prices stored in paise with bad amounts
refused, project creation with WB-P references and date checks, drafts hidden from clients, the status rules, the
"all milestones done" check before completion, internal updates never reaching the client, shared updates emailing
and notifying the client, and a client getting "not found" for another client's project even with its exact id.

Phase 3 adds: meeting invitations with a real calendar file (UTC times, attendees, join link), reschedules updating
the same calendar event (same UID, higher SEQUENCE), cancellations, the 24 hour reminder job, meetings of another
client returning "not found", meeting notes becoming a summary document that excludes internal notes, documents
hidden until shared, PDF downloads whose bytes match the stored SHA-256, later versions staying internal until
shared, immutable document versions, template versions and file bytes, template edits not changing documents
already made, hostile markup (`<script>`, remote images) staying plain text, and short, incomplete and long
(150 row, multipage, A4) PDFs. With `SCREENSHOTS=1` the PDFs are also saved to `test-results/` for review.

## Phase 2 notes

* **Services** are seeded by migration with the eight services published on worksbeyond.com (same slugs). Packages
  and prices are entered by the admin; empty price means "price on request".
* **Projects** start as DRAFT (hidden from the client). Allowed moves live in `src/server/projects/rules.ts`.
  Status changes lock the project row (`SELECT ... FOR UPDATE`) so two changes cannot race past the rules.
  Prerequisites are checked in `checkPrerequisites()`; later phases add accepted proposals and paid advances there.
* **Progress** is milestones done divided by milestones. A project with no milestones shows "No milestones yet",
  never a made up percentage.
* **Updates** are either shared with the client (in-app notification plus email to every active contact) or internal.
* **Notifications** poll `/api/notifications/unread` every 60 seconds while the tab is visible. No websockets.
* **Inline styles are blocked** by the Content-Security-Policy. Use classes, or SVG attributes for dynamic sizes.

## Phase 3 notes

* **Meetings** store times in UTC with the meeting's IANA time zone for display (`src/server/meetings/time.ts`).
  Invitations are iCalendar files (`ics.ts`): Gmail, Outlook and Apple Mail show them as events. The link is pasted
  by the admin (Google Meet, Zoom, Teams), so no paid calendar integration is needed. A Google Calendar API
  integration can be added later without changing the data model (each meeting already has a stable `ics_uid`).
* **Meeting notes** are structured (summary, requirements, deliverables, decisions, timeline, next steps) plus action
  items with owner and due date, so transcription or AI extraction can fill them later. Internal notes are separate
  and never reach the client or a document.
* **Documents** come from templates. Template text is a small Markdown subset with `{{variables}}`
  (`src/server/documents/markup.ts`); every character is escaped, so no HTML ever reaches previews or PDFs.
  Template versions and document versions are immutable (database triggers). Editing creates a new version.
  A document is invisible to the client until shared; the client then sees exactly the shared version.
* **PDFs** are rendered once per version by a job (`document.render`) with headless Chromium (`src/server/pdf`):
  one reused browser, an isolated context per render with JavaScript off, every network request blocked (fonts and
  logo are inlined), at most two renders at once and a time limit. The PDF is stored with its SHA-256, and every
  download is served from storage (never regenerated) after an integrity check. Locally the installed Chrome is
  used; on serverless hosts `@sparticuz/chromium` provides a compatible build.
* **File storage** uses the `db` driver for now (bytes in `file_blobs`, 10 MB limit per file): private and free.
  Phase 7 adds Cloudflare R2 for large uploads behind the same functions.
* **Agreement templates** (service agreement, NDA, SLA, maintenance, retainer, statement of work) are not seeded.
  The template editor flags them until an admin marks the wording as legally reviewed; editing clears that mark.
* **Time zone:** Prisma stores UTC without a zone. A migration sets the database default to UTC, and the job worker
  compares with `now() AT TIME ZONE 'UTC'` explicitly, so jobs run on time whatever the server's zone.

## Phase 4 notes

* **One model, two kinds.** Proposals (`WB-PR-`) carry narrative sections plus pricing; quotations (`WB-Q-`) carry
  pricing and terms. Both live in `offers`, with lines in `offer_items` and editing on a private draft.
* **Money is exact.** `src/server/offers/pricing.ts` uses BigInt paise, basis points and thousandths of a unit, rounds
  half up once per step, and gives the last instalment the remainder so the schedule always sums to the total. The
  editor shows a browser estimate, but the browser never submits totals: the server recalculates on save and on send.
* **Tax is opt in.** No GST is added until Settings records a GSTIN, the state and a rate (check these with your
  accountant). Clients in the same state get CGST + SGST, others IGST.
* **Sending freezes a version.** Each send stores a snapshot, its SHA-256, the totals and a PDF (made by the Phase 3
  engine), and replaces any open earlier version. A database trigger makes sent content, totals, validity and
  answers immutable. Accepting needs the exact version number and content hash the client is looking at, so a
  stale tab cannot accept an older price.
* **Acceptance evidence**: typed full name, role, consent text, contact, IP, user agent, time and content hash. This is
  an online acceptance record, not a certificate based digital signature (that is Phase 5's scope, and those limits
  stay).
* **After acceptance** the offer is locked. Changes go through Duplicate, which makes a linked draft
  ("Change to WB-Q-..."). "Turn into project scope" runs once: it creates or updates the project with the accepted
  services and budget. Invoices (Phase 6) will read the accepted version, so nothing is copied twice.
* **Expiry**: `/api/jobs/tick` expires versions past their date (India time); acceptance checks the date as well.

## Security model

* **Authorization is on the server, every time.** Pages call `requireAdmin()` or `requireClient()`; services call
  `assertAdmin()` or scope queries to the actor's own `clientId`. A client ID from the browser is never trusted.
  Layouts are not relied on, because Next.js does not rerun them on every navigation.
* **Sessions are checked against the database on each request**, so disabling a contact, archiving a client or a
  suspended account takes effect immediately.
* **Admins**: password (12+ characters, scrypt) plus TOTP, mandatory. Backup codes are shown once.
* **Clients**: no passwords. Invitation links are 256 bit random tokens stored only as SHA-256 hashes, valid 7 days,
  single use, and used only by pressing the button (so email scanners opening the link cannot use it).
  Sign in codes are 6 digits, hashed at rest, 10 minutes, 3 attempts.
* **No account enumeration**: unknown emails get the same responses as real ones.
* **Rate limits** are stored in PostgreSQL so they hold across serverless instances. They key on the client IP from
  `x-forwarded-for`, which is only trustworthy behind a proxy that sets it (Vercel does). On any other host, configure
  the proxy to overwrite that header.
* **Headers**: per request nonce CSP with `strict-dynamic`, HSTS, frame denial, `no-store` caching, `noindex`.
* **Audit log** is append only, enforced by a database trigger that blocks UPDATE, DELETE and TRUNCATE.
* **Durable work** (emails now; PDFs, reminders and webhooks later) goes through the `jobs` table, created in the same
  transaction as the change that caused it. Workers lease jobs with `FOR UPDATE SKIP LOCKED`, retry with backoff and
  mark a job DEAD after its last attempt. `after()` only speeds things up; `/api/jobs/tick` (Bearer `CRON_SECRET`)
  is the guaranteed path and must be called by a scheduler every few minutes in production.
* **Environment**: validated at start up; errors list variable names, never values. `APP_ENV=production` is required
  on the live host. File email is refused unless `APP_ENV` is local or test and the URL is localhost.

## Production checklist (not done yet: needs the owner's approval)

Follow `docs/DEPLOYMENT.md` step by step, and set up backups from `docs/BACKUP-AND-RECOVERY.md` before the first
real client is invited. Revisit the hosting decision before live payments.

## Phase 5 notes

* **What it is, and is not.** Our own electronic signature: typed, drawn or uploaded, with an evidence record. It is
  not a certificate based digital signature or Aadhaar eSign, and the consent wording says so. A licensed provider can
  be added later as another `SignatureMethod` without changing requests or signatories.
* **Flow.** An issued document whose latest version is shared and rendered can be sent for signature from its admin
  page (`/admin/signatures/new?documentId=`). The SHA-256 of that exact PDF is fixed on the request. Client contacts
  sign at `/portal/signatures/{id}`; Works Beyond can countersign from the admin request page. Each signer passes an
  email code (on by default), with 5 tries and a 10 minute expiry, and the code is consumed once.
* **Dates.** `signed_at` is always the database clock (a trigger overwrites any value given). The optional effective
  date is the client's choice and is stored and shown separately.
* **Locking.** Triggers in `20261225090000_signatures_rules` make signature records append only, freeze request
  fields, allow the signed PDF to be written once, and refuse new document versions while a request is pending or
  complete. A declined or cancelled request unlocks the document for a fresh round.
* **Signed PDF.** When the last signer signs, the `signature.finalize` job checks the original hash, stamps every
  original page with the reference and verify link, appends a certificate (signatures, evidence, consent, activity)
  and stores it. Retry from the admin request page if it fails. `signature.remind` emails pending signers after 3 days.
* **Verification.** `/verify/{code}` shows only status, dates, document type, signer count and fingerprints. Anyone can
  check a copy locally in the browser against the fingerprint; no names or contents are shown.
* **Fonts.** The four handwriting styles are OFL licensed and bundled in `public/fonts/signature` (licences beside
  them). The PDF embeds the same files with no fallback, so typed signatures look identical on screen and on paper.
* **Uploads.** PNG or JPEG only. The browser removes the paper background, trims and re-encodes to a PNG of at most
  700 KB; the server accepts only that PNG and checks its structure and size. SVG is never accepted.

## Phase 6 notes

* **Numbers.** Drafts have no number. Issuing takes the next `WB/<financial year>/NNNN` from a locked counter, so the
  series has no gaps; credit notes use `CN/<year>/NNNN`, receipts `WB-R-NNNN`. Cancelled invoices keep their number.
* **Frozen once issued.** Database triggers refuse any change to an issued invoice's content, totals or lines, any
  delete of issued invoices, payments, receipts, credit notes, refunds and webhook events, and any reversal of a
  final status. Corrections are credit notes, cancellations (only while nothing is paid or credited) or refunds.
* **One source for amounts.** The issued snapshot feeds the portal view and the PDF; totals are stored in paise.
  "Unpaid", "Overdue" and "Part paid" are worked out from the due date and balance, never stored.
* **Tax.** GST is added only when the registration, state and rate are recorded in Settings. The heading reads
  "Tax invoice" only then. Credit notes split their tax in proportion to the invoice.
* **Manual payments.** Clients report UPI, bank, cheque or cash payments with a reference and a proof file
  (PNG, JPEG or PDF, checked by content, under 1.5 MB). Nothing counts until the owner confirms it; references are
  normalised and unique across live payments. The owner can also record money already received.
* **Razorpay (test mode only).** Orders are created on the server for an amount the server decides. A payment
  counts only after the server re-reads it from Razorpay and finds it captured for the exact order amount and
  currency; authorised payments are captured by the server. The checkout signature and the webhook HMAC (over the
  raw body, constant time) are both verified. Each webhook event id is stored once, so retries and replays do
  nothing twice, and the job tick reconciles orders a closed browser or missed webhook left behind. Mismatches are
  flagged to the owner, never counted. Refunds count only when Razorpay reports them processed.
* **Live payments stay off** until the owner sets `RAZORPAY_LIVE_APPROVED=yes` with live keys and ticks "Let
  clients pay online" in Settings. Webhook URL: `/api/webhooks/razorpay` (events listed in `.env.example`).
* **Tests** use `tests/razorpay-mock.mjs`, a local stand in for the Razorpay API and checkout, with fake test values
  in `.env.test`. The app honours `RAZORPAY_API_BASE` and `RAZORPAY_CHECKOUT_URL` only for localhost with a test key.
* **Reminders and repeats.** The tick emails a reminder 3 days before the due date and weekly while overdue, and
  drafts next month's copy of repeating invoices for the owner to check and issue. Nothing is issued automatically.

## Phase 7 notes

* **File storage.** Without R2 settings, files live in PostgreSQL (`file_blobs`) and are limited to 4 MB each, because
  serverless hosts cap request bodies. With the four `R2_*` variables set (see `.env.example`), files go to a private
  Cloudflare R2 bucket: deliverables up to 500 MB, support files 25 MB. Presigned links are signed by hand
  (`src/server/storage/sigv4.ts`, checked against the published AWS example), so there is no AWS SDK dependency.
  The bucket's keys never reach the browser: uploads get a 15 minute PUT link for one random object key, and
  downloads a 60 second GET link issued only after `/api/files/[id]` authorizes the signed in user.
* **Upload checks.** A file is reserved (`UPLOADING`), received, then checked before anyone else can open it:
  the size must match what was announced, the type is detected from the first bytes (magic bytes), the extension
  must match the content, programs and scripts are refused, and the SHA-256 is recorded. Refused files are deleted.
  Large R2 files are checked by a `file.verify` job. A database trigger freezes a file's size, fingerprint and status
  once it is `READY` or `REJECTED`. Unfinished, refused and never attached uploads are removed by the job tick.
  Per client quota: `STORAGE_CLIENT_QUOTA_MB` (default 5120).
* **Known limit: no malware scanning.** There is no free virus scanner that runs on serverless hosting. The mitigations
  are the type allowlist, executable refusal, content and extension matching, downloads served as attachments with
  `nosniff` and a sandboxing CSP, and private storage. Add a scanning service before accepting files from the public.
* **Deliverables.** Each deliverable has numbered versions (`WB-DL-NNNN`). A sent version is frozen by triggers (note,
  link and files), and gets a content fingerprint. Clients approve one exact version: the form carries the version id
  and fingerprint, and the server refuses it if a newer version was sent meanwhile. Approval can complete a milestone,
  files a "Deliverable approval" PDF in the client's documents and notifies the owner. Asking for changes needs a
  note and increases the revision count; past the included revisions the owner is prompted to send a change request.
  Clients are reminded 3 days after a version is sent, then every 4 days, at most 3 times.
* **Change requests** (`WB-CR-NNNN`) carry a price and a timeline change, are frozen when sent and filed as a PDF. Only
  when the client approves (with a confirmation) do the project's budget and due date change. The owner then drafts
  one invoice from it; revision requests never become paid work by themselves.
* **Support** (`WB-S-NNNN`) is a plain conversation: messages and attachments are append only, statuses are Open,
  Waiting on client, Resolved and Closed. A client's reply reopens a resolved request.
* **Retainers** (`WB-RT-NNNN`) bill by period. A period row is unique per retainer and start date, so a tick that runs
  twice, or two ticks at once, draft one invoice. Invoices are drafted for the owner to check and issue; nothing is
  charged automatically. Pausing skips the periods missed; cancelled and ended retainers cannot restart. The tick sends
  renewal notices 14 days before the end date and ends retainers whose last period is over.

## Phase 8 notes

* **Onboarding.** Each client gets one requirement form per requested service plus "About your business"
  (`src/server/onboarding/forms.ts`; change questions there and bump `version`). Forms are created when the client
  is registered and when services are added later; the owner can also ask for any other service's form. The
  client saves drafts (shared by everyone on their team, with a version check against overwrites), attaches brand
  files (checked like every upload, 50 MB each) and sends each form in. When the last one is in, the client is
  marked onboarded and the owner is told in app and by email. The owner reviews each form or sends it back with a
  note. Answers are validated against the question set (unknown keys dropped, choices must be real options) and
  anything that looks like a password or key is refused with a pointer to invite hello@worksbeyond.com instead.
  Forms cannot be deleted (trigger).
* **Overview dashboard.** Real aggregates only (`src/server/dashboard/service.ts`): outstanding and overdue money,
  payments received, projects, approvals, quotes, signatures, onboarding, the next two weeks, unread notifications
  and recent activity, filtered by period and client. Money sums run in SQL; nothing is totalled in the browser.
  Pages render per request, so figures change on the next load.
* **Client home** shows "What needs you": signatures, unpaid invoices (not ones with a payment waiting for our
  check), proposals, deliverables, scope changes, support replies and onboarding, urgent first, from the client's
  own records only. The journey steps reflect where they really are.
* **Automatic start.** A project in planning can start by itself when the rules the owner ticks are met: an
  agreement for the project signed by everyone, and/or the advance invoice for the project paid in full. The check
  is a job (`project.evaluate`) queued in the same transaction as the payment or signature, so it cannot be lost,
  and it is idempotent. The client gets a "project has started" email.
* **Completion and feedback.** Completing a project emails the client and asks for feedback, with one reminder
  after 5 days if none came. Feedback (rating 1 to 5, comment) is append only; quoting it publicly needs its own
  tick, which defaults to no. Nothing is published automatically.
* **Operations.** Admin, System shows configuration (names and states, never values), the job queue, failed and
  stopped jobs (retry or dismiss, both audited) and emails that failed or whose outcome is unknown (stuck while
  sending: resending warns about a possible duplicate). Admin, Activity log filters and pages the audit log and
  exports Excel (formula characters neutralised, at most 5000 rows, the export itself logged). Each client page has
  Export Excel (a workbook of everything held about that client, internal notes excluded, logged). The client care
  work replaced the earlier CSV and JSON exports: Excel is the only export format.
* **Logs and health.** `src/server/log.ts` writes one JSON line per operational event and redacts emails, codes,
  keys and bearer tokens. Every page response carries `x-request-id`, which is also stored on audit rows.
  `/api/health?ready=1` with the cron bearer reports whether mail, storage and the scheduler are configured and
  whether the queue is keeping up.
* **Fixed in passing.** Recording a payment that settles an invoice now shows its confirmation (the form used to
  disappear with the message). Status changes start background work at once instead of waiting for the tick.
* **Backups.** `npm run db:backup` and `npm run db:restore-check -- <file>`; see `docs/BACKUP-AND-RECOVERY.md`.
* **Known limits.** No malware scanning of uploads (as in Phase 7). Dependency and static scans are `npm audit` and
  ESLint only; an authorised dynamic scan (for example OWASP ZAP) should run against staging before launch.

## Client care notes (websites, domains, AMC, maintenance)

Plan and data model: `docs/CLIENT-CARE-PLAN.md`. Server code is in `src/server/care/`, admin pages under
`/admin/care`, `/admin/renewals` and `/admin/settings/care`, the client's page at `/portal/care`.

* **Websites and services.** Each client's websites (`digital_assets`) and renewable services (`care_services`:
  domain, hosting, SSL, business email, software). Ordinary fields refuse anything that looks like a password,
  transfer code, recovery code or key, and point to delegated access instead. Domains are stored as plain names.
  "Look up expiry" reads public registration data (RDAP) and only suggests the date; nothing is saved from it.
* **Website checks.** Every few hours (configurable) the tick checks at most two due websites, within a 20 second
  budget. Only http and https on the standard ports, only public addresses: names are resolved first and the
  request connects to the vetted address, so DNS rebinding cannot reach a private network, and every redirect is
  vetted again. An address we refuse is recorded as refused, never as an outage. A failed round is retried once;
  only two failed rounds in a row mark a site unavailable and alert the owner once, and recovery alerts once.
* **AMC.** The default is ₹3,000 a year and 4 complimentary minor updates (Settings, Client care), and each
  client's agreement can differ. Terms are frozen versions: changing the defaults or offering new terms never
  changes a paid year, an issued invoice or an accepted version (database triggers enforce it). A year starts
  only when its invoice is paid and, if required, the client accepted the terms in the portal. Years run 12
  calendar months (29 February ends on 28 February) and cannot overlap (an exclusion constraint).
* **Allowance.** An append only ledger per year: granted, reserved when a request is accepted as minor, used on
  completion, returned on cancel or decline, corrected only with a reason. Reservations lock the year row, so
  two decisions at once cannot spend the same update. A new year starts a new grant; unused updates end.
* **Update requests.** The client asks in the portal (files allowed); the owner reviews, asks questions, decides
  minor, included or major (a draft quotation), works, sends it for the client's review, and the client approves
  or asks for changes. Completed requests are written to the maintenance history. Stale requests nudge daily.
* **Renewals.** One renewal per service expiry date and per AMC year. Reminders at 30, 15, 7, 3, 1 and 0 days
  (configurable), each recorded once in `renewal_reminders`, so repeated ticks never duplicate them. Automatic
  client emails are off unless the owner sets their offsets. Paying a renewal invoice marks it paid only: an
  external domain or hosting renewal is complete when the owner confirms the provider's new date and the source.
  Nothing is ever renewed or paid automatically.
* **Messages.** Emails from editable templates, previewed, sent through the email queue with their delivery
  status. WhatsApp opens a click to chat link and is recorded as opened; it shows as sent only after the owner
  confirms it.
* **Maintenance and reports.** Work is recorded only after it was done (a confirmation tick, no future dates),
  with optional evidence, and cannot be edited or deleted (withdraw with a reason instead). Care reports are
  built from those records and the real check results, list what was not checked, and are published as PDFs in
  the client's documents. Monthly drafts are prepared for the owner to review; nothing is sent by itself.
* **Exports and analytics.** Excel only: Admin, Website care, Export (filters, selected clients, date range; one
  sheet per record type, matching client references, numbers and dates typed, formula characters neutralised,
  internal notes left out, logged) and the per client workbook. Analytics keep expected, invoiced and collected
  money apart and count from the records.
* **Tests.** The local Razorpay stand in also serves a client website (`/site`) and RDAP (`/rdap`); `.env.test`
  sets `MONITOR_ALLOW_HOSTS=127.0.0.1:3299` and `RDAP_BASE_URL`, so the tests never touch the internet.
