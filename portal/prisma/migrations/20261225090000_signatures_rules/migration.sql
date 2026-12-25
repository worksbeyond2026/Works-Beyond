-- Phase 5 rules: signing evidence is permanent, completed requests are final, and a
-- document under signature cannot quietly get a new version.
ALTER TABLE signature_requests ADD CONSTRAINT signature_requests_hashes CHECK (document_sha256 ~ '^[0-9a-f]{64}$' AND (signed_sha256 IS NULL OR signed_sha256 ~ '^[0-9a-f]{64}$'));
ALTER TABLE signature_records ADD CONSTRAINT signature_records_hash CHECK (document_sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE signature_records ADD CONSTRAINT signature_records_method CHECK (
  (method = 'TYPED' AND typed_style IS NOT NULL) OR (method = 'DRAWN' AND strokes IS NOT NULL) OR (method = 'UPLOADED' AND image_file_id IS NOT NULL));

CREATE FUNCTION signature_records_frozen() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'signature records cannot be changed or deleted';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER signature_records_guard BEFORE UPDATE OR DELETE ON signature_records FOR EACH ROW EXECUTE FUNCTION signature_records_frozen();
CREATE TRIGGER signature_records_no_truncate BEFORE TRUNCATE ON signature_records EXECUTE FUNCTION signature_records_frozen();

-- The signing time always comes from the database clock.
CREATE FUNCTION signature_records_clock() RETURNS trigger AS $$
BEGIN
  NEW.signed_at := now();
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER signature_records_clock BEFORE INSERT ON signature_records FOR EACH ROW EXECUTE FUNCTION signature_records_clock();

CREATE FUNCTION signature_requests_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'signature requests cannot be deleted';
  END IF;
  IF NEW.document_id IS DISTINCT FROM OLD.document_id OR NEW.document_version_id IS DISTINCT FROM OLD.document_version_id
     OR NEW.document_sha256 IS DISTINCT FROM OLD.document_sha256 OR NEW.client_id IS DISTINCT FROM OLD.client_id
     OR NEW.verification_code IS DISTINCT FROM OLD.verification_code OR NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'what a signature request covers cannot change; create a new request';
  END IF;
  IF OLD.signed_file_id IS NOT NULL AND (NEW.signed_file_id IS DISTINCT FROM OLD.signed_file_id OR NEW.signed_sha256 IS DISTINCT FROM OLD.signed_sha256) THEN
    RAISE EXCEPTION 'the signed PDF cannot be replaced';
  END IF;
  IF OLD.status IN ('COMPLETED', 'DECLINED', 'CANCELLED') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'a finished signature request cannot change status';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER signature_requests_guard BEFORE UPDATE OR DELETE ON signature_requests FOR EACH ROW EXECUTE FUNCTION signature_requests_guard();

CREATE FUNCTION signatories_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'signatories cannot be deleted';
  END IF;
  IF OLD.status <> 'PENDING' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'a signatory who has answered cannot change';
  END IF;
  IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.request_id IS DISTINCT FROM OLD.request_id OR NEW.email IS DISTINCT FROM OLD.email THEN
    RAISE EXCEPTION 'a signatory cannot be reassigned';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER signatories_guard BEFORE UPDATE OR DELETE ON signatories FOR EACH ROW EXECUTE FUNCTION signatories_guard();

-- While a document is out for signature or signed, its content is fixed.
CREATE FUNCTION document_versions_signing_lock() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM signature_requests WHERE document_id = NEW.document_id AND status IN ('PENDING', 'COMPLETED')) THEN
    RAISE EXCEPTION 'this document is out for signature or signed; it cannot get a new version';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER document_versions_signing_lock BEFORE INSERT ON document_versions FOR EACH ROW EXECUTE FUNCTION document_versions_signing_lock();
