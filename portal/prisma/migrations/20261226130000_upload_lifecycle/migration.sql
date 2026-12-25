-- Uploads are written in steps (reserved, received, checked). Their size and fingerprint may be set only
-- while the upload is in progress; once a file is READY or REJECTED it never changes, and a decided file
-- never goes back to uploading.
CREATE OR REPLACE FUNCTION stored_files_immutable() RETURNS trigger AS $$
BEGIN
  IF OLD.status IN ('UPLOADING', 'VERIFYING') THEN
    IF NEW.key IS DISTINCT FROM OLD.key THEN RAISE EXCEPTION 'stored file content is immutable'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.sha256 IS DISTINCT FROM OLD.sha256 OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes OR NEW.key IS DISTINCT FROM OLD.key THEN
    RAISE EXCEPTION 'stored file content is immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'a checked file cannot change status';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
