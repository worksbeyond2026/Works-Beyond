# Works Beyond Portal: backup and recovery

Signed agreements, accepted proposals, invoices, receipts, payments and the audit log are business records.
They must survive a deleted database, a bad migration, a lost laptop or a provider outage.

## What holds what

| Data | Where | Covered by |
|---|---|---|
| All records, audit log, small files (database storage mode) | PostgreSQL | database backups |
| Signed PDFs, invoices, receipts, uploads (R2 mode) | Cloudflare R2 bucket | file copies (below) |
| Secrets | the host's environment settings | your password manager |
| Code | GitHub (`origin` and `backup` remotes) | git |

## Database backups

1. **Provider restore (Neon)**: Neon keeps a short restore history whose length depends on the plan. On the free
   plan it is short, so treat it as protection against recent mistakes only, not as a backup. Check the current
   window on Neon's pricing page.
2. **Your own copies**: `npm run db:backup` writes a compressed `pg_dump` to `backups/` (git ignored). For production,
   run it with the production `DATABASE_URL` from a file that is never committed, for example
   `node --env-file=.env.production.local scripts/db-backup.mjs`. Suggested schedule: weekly, and before every
   migration. Keep at least the last 8 weekly copies and one per month for a year.
3. **Store copies off the computer**: an encrypted folder in your own cloud drive, or a second private R2 bucket. A
   dump contains client personal data: never email it or put it in a shared folder.

## Proving a backup restores

`npm run db:restore-check -- backups/<file>.dump` restores the dump into a new scratch database on the same server,
compares row counts of the business tables with the source, checks that the audit log protection came back, then
drops the scratch database. It never writes to the source. Run it after the first production backup and then
monthly. Tested locally on 25 Dec 2026 against the development database (a near empty one).

## Files in R2

R2 has no automatic second copy. Monthly, copy the bucket to a second location with the free `rclone` tool
(`rclone sync r2:<bucket> <destination>`), using a read only token. Every stored file has a SHA-256 hash in the
database, so a restored file can be checked against its record.

## Recovery

* **A wrong change to a few records**: restore the latest dump into a scratch database with `pg_restore`, copy the
  needed rows across by hand, and record what was done in the activity log notes. Audit rows cannot be edited.
* **Database lost**: create a new database, `pg_restore --no-owner --dbname <new> <latest>.dump`, then
  `npx prisma migrate deploy` (applies anything newer than the dump), point `DATABASE_URL` at it, redeploy.
  Anything after the last backup is lost, so back up often while the business grows.
* **Bucket lost**: create a new bucket, copy the files back from the second location, update the `R2_*` variables.
* **Secret leaked**: rotate it at the provider, update the host, redeploy. Rotating `BETTER_AUTH_SECRET` signs
  everyone out. Rotating `CRON_SECRET` needs the scheduler updated too.

## Limits to know

* Free tiers do not promise backups or uptime. This plan relies on your own copies.
* Recovery is manual and takes about an hour with a recent dump. That is acceptable at the current size; revisit when
  the business depends on the portal every day.
