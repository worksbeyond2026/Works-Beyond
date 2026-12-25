-- Phase 4 rules: money and percentages in range, and sent versions frozen.
ALTER TABLE offer_items ADD CONSTRAINT offer_items_amounts CHECK (unit_minor >= 0 AND quantity_milli > 0 AND discount_bps BETWEEN 0 AND 10000);
ALTER TABLE offers ADD CONSTRAINT offers_amounts CHECK (discount_minor >= 0 AND tax_rate_bps BETWEEN 0 AND 5000);
ALTER TABLE offer_versions ADD CONSTRAINT offer_versions_amounts CHECK (one_time_total_minor >= 0 AND monthly_total_minor >= 0 AND version >= 1);
ALTER TABLE offer_versions ADD CONSTRAINT offer_versions_hash CHECK (content_hash ~ '^[0-9a-f]{64}$');
ALTER TABLE business_profile ADD CONSTRAINT business_profile_single CHECK (id = 'default');
ALTER TABLE business_profile ADD CONSTRAINT business_profile_rates CHECK ((default_tax_rate_bps IS NULL OR default_tax_rate_bps BETWEEN 0 AND 5000) AND offer_validity_days BETWEEN 1 AND 365);

-- What was sent can never change. Only the lifecycle fields may move, and an accepted
-- or rejected version can never be answered again.
CREATE FUNCTION offer_versions_frozen() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'offer_versions cannot be deleted';
  END IF;
  IF NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.offer_id IS DISTINCT FROM OLD.offer_id
     OR NEW.one_time_total_minor IS DISTINCT FROM OLD.one_time_total_minor OR NEW.monthly_total_minor IS DISTINCT FROM OLD.monthly_total_minor
     OR NEW.valid_until IS DISTINCT FROM OLD.valid_until OR NEW.sent_at IS DISTINCT FROM OLD.sent_at THEN
    RAISE EXCEPTION 'offer_versions content is immutable; send a new version instead';
  END IF;
  IF OLD.status IN ('ACCEPTED', 'REJECTED') AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'an answered offer version cannot change status';
  END IF;
  IF OLD.response IS NOT NULL AND NEW.response IS DISTINCT FROM OLD.response THEN
    RAISE EXCEPTION 'an offer response cannot be changed';
  END IF;
  IF OLD.document_version_id IS NOT NULL AND NEW.document_version_id IS DISTINCT FROM OLD.document_version_id THEN
    RAISE EXCEPTION 'the PDF of a sent version cannot be replaced';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER offer_versions_guard BEFORE UPDATE OR DELETE ON offer_versions FOR EACH ROW EXECUTE FUNCTION offer_versions_frozen();

-- Once accepted, an offer stays accepted with the same version.
CREATE FUNCTION offers_accepted_locked() RETURNS trigger AS $$
BEGIN
  IF OLD.accepted_version_id IS NOT NULL AND NEW.accepted_version_id IS DISTINCT FROM OLD.accepted_version_id THEN
    RAISE EXCEPTION 'the accepted version of an offer cannot change';
  END IF;
  IF OLD.status = 'ACCEPTED' AND NEW.status IS DISTINCT FROM OLD.status THEN
    RAISE EXCEPTION 'an accepted offer cannot change status';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER offers_accepted_guard BEFORE UPDATE ON offers FOR EACH ROW EXECUTE FUNCTION offers_accepted_locked();
