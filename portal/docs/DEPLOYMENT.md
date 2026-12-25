# Works Beyond Portal: deployment guide

Nothing here has been done yet. Each step needs the owner's go ahead, and live payments need a separate,
explicit approval. Free tier limits change: check each provider's current pricing page before relying on a number.

## 1. Environments

| | Local | Staging | Production |
|---|---|---|---|
| `APP_ENV` | `local` | `staging` | `production` |
| URL | `http://localhost:3200` | the portal project's own `https://<name>.vercel.app` | `https://www.worksbeyond.com` (served by the website, no subdomain) |
| Database | local PostgreSQL | its own Neon branch or project | Neon main branch |
| Email | file (`.storage/mail`) | Brevo, to your own test addresses only | Brevo |
| Files | in the database (4 MB each) | its own R2 bucket | its own R2 bucket |
| Razorpay | the local mock | test keys | test keys, then live keys only after approval |

Never share a database, bucket, `BETTER_AUTH_SECRET` or `CRON_SECRET` between staging and production.

## 2. Accounts and what to create

1. **Neon**: a project in the Singapore or Mumbai region (closest to clients in India). Use the **pooled** connection
   string for `DATABASE_URL`, with `sslmode=require`. Create a separate role for the app if Neon offers it; the app
   needs read and write on its own tables only.
2. **Cloudflare R2**: one **private** bucket per environment. An API token with "Object Read & Write" for that bucket
   only. Set CORS on the bucket (example in `.env.example`) with the portal origin.
3. **Brevo**: the existing account. Under Senders, Domains and Dedicated IPs, authenticate `worksbeyond.com` and add
   the DKIM and DMARC records Brevo shows at GoDaddy DNS. Mail from an unauthenticated domain lands in spam.
4. **Razorpay** (optional): test keys first. Live keys only after you approve live payments (section 7).
5. **Hosting**: a second Vercel project from the same GitHub repository with **Root Directory** `portal`
   (see the hosting decision in `IMPLEMENTATION-PLAN.md` section 6).

## 3. Environment variables

Copy every variable from `.env.example` into the host's settings for that environment. Required in production:
`APP_ENV=production`, `PORTAL_URL`, `DATABASE_URL`, `BETTER_AUTH_SECRET` (new, 32+ random characters),
`BREVO_API_KEY` or SMTP settings, `MAIL_FROM`, `ADMIN_NOTIFICATION_EMAIL`, `CRON_SECRET` (new, 32+ random
characters), and the four `R2_*` values. Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`.

No variable starts with `NEXT_PUBLIC_`: nothing secret is sent to the browser. The app refuses to start if a required
value is missing and reports only the variable names.

Optional for client care: `RDAP_BASE_URL` (defaults to https://rdap.org). Never set `MONITOR_ALLOW_HOSTS` outside
local development and tests; the app ignores it there anyway.

## 4. First deployment

1. Set the variables (section 3).
2. Apply the database migrations from your computer, pointing at the new database:
   `DATABASE_URL=<neon url> npx prisma migrate deploy`. Never run `migrate dev` or `migrate reset` against
   staging or production.
3. Deploy. The build runs `prisma generate` through `postinstall`.
4. Create the owner account once: set `ADMIN_EMAIL`, `ADMIN_NAME` and a strong temporary `ADMIN_INITIAL_PASSWORD`,
   run `npm run db:seed` against that database, sign in, set up two factor, then change the password and remove
   `ADMIN_INITIAL_PASSWORD` from the host.
5. In the portal: Settings (business profile, GSTIN if registered, payment details), Services and prices.
6. No DNS change. Only after section 8 passes, in the website's Vercel project set `PORTAL_ORIGIN` to the portal
   project's `https://<name>.vercel.app` address and `PORTAL_PROXY_SECRET` to the same value as the portal's, then
   redeploy the website. It then forwards `/sign-in`, `/portal`, `/admin`, `/invite`, `/verify`, `/portal-assets` and
   the portal's `/api` routes (see the website's `src/lib/portal-proxy.ts`) and shows "Client login". Set the
   portal's `PORTAL_URL` to `https://www.worksbeyond.com`. Visits to the bare portal address in production are
   sent to the public address. Because both share one origin, Google Tag Manager may hold only trusted tags, and
   that account needs two factor sign in.

## 5. Scheduled tick

Reminders, retainer billing, payment reconciliation, file clean up and retries run from
`GET /api/jobs/tick` with the header `Authorization: Bearer <CRON_SECRET>`. Call it every 5 minutes.
Vercel's Hobby plan limits how often its own cron can run, so use a free external scheduler (for example
cron-job.org, or a scheduled GitHub Actions workflow) that sends that header. Without it, background work only
runs when someone uses the portal, and the System page warns that the queue is waiting.

## 6. Webhooks

Razorpay dashboard, Webhooks: URL `https://www.worksbeyond.com/api/webhooks/razorpay`, a new secret copied into
`RAZORPAY_WEBHOOK_SECRET`, and the events listed in `.env.example`. The endpoint checks the signature, ignores
repeats and confirms every payment with Razorpay's API before counting it.

## 7. Turning on live payments (owner approval required)

Only after: the hosting plan allows commercial use, staging has passed a full test payment and refund in test mode,
and the business details in Settings are correct. Then set live keys, a live webhook with its own secret, and
`RAZORPAY_LIVE_APPROVED=yes`, and tick "Let clients pay online" in Settings. Manual payments always stay available.

## 8. Checks after each deployment

* `GET /api/health` returns `{"status":"ok"}` (use it for uptime monitoring, for example a free UptimeRobot monitor).
* `GET /api/health?ready=1` with the cron bearer returns `"status":"ready"`; anything else lists what needs attention.
* Admin, System page: every configuration line is green, no stopped jobs, the queue is keeping up.
* Send yourself a test invitation; it arrives from `hello@worksbeyond.com` and not in spam.
* Upload a small file as the owner and as a test client; download it again.
* Generate one PDF (a meeting summary or an invoice preview) and open it.
* Response headers include `Content-Security-Policy`, `Strict-Transport-Security` and `Cache-Control: private, no-store`.

## 9. Rolling back

* **Code**: redeploy the previous deployment from the host's dashboard (instant on Vercel).
* **Database**: migrations only add; none drops data. If a new migration must be undone, write a new migration that
  reverses it, test it on a staging copy, then apply it. Never edit an applied migration.
* **Data**: see `BACKUP-AND-RECOVERY.md`.
