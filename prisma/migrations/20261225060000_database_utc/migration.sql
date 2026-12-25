-- Prisma stores timestamps as UTC without a time zone. Make the database's own clock agree,
-- so SQL defaults (CURRENT_TIMESTAMP) and now() produce UTC too. Hosts that do not allow this
-- (no ownership of the database) keep working: the app's SQL also converts to UTC explicitly.
DO $$
BEGIN
  EXECUTE format('ALTER DATABASE %I SET timezone TO %L', current_database(), 'UTC');
EXCEPTION WHEN insufficient_privilege THEN
  RAISE NOTICE 'Could not set the database time zone to UTC; continuing.';
END $$;

-- Correct rows written by earlier migrations in a non UTC session (seed rows only).
UPDATE services SET created_at = created_at AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  updated_at = updated_at AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC'
  WHERE current_setting('TimeZone') NOT IN ('UTC', 'Etc/UTC', 'GMT');
UPDATE document_templates SET created_at = created_at AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC',
  updated_at = updated_at AT TIME ZONE current_setting('TimeZone') AT TIME ZONE 'UTC'
  WHERE current_setting('TimeZone') NOT IN ('UTC', 'Etc/UTC', 'GMT');
