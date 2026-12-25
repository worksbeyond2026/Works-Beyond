-- Client care rules. The application checks all of these too; the database is the last line.

CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Two confirmed or pending AMC years of one agreement can never overlap.
ALTER TABLE care_terms ADD CONSTRAINT care_terms_dates CHECK (ends_on > starts_on);
ALTER TABLE care_terms ADD CONSTRAINT care_terms_no_overlap
  EXCLUDE USING gist (agreement_id WITH =, daterange(starts_on, ends_on) WITH &&) WHERE (status IN ('PENDING', 'ACTIVE'));

-- Prices and allowances are sane.
ALTER TABLE care_plans ADD CONSTRAINT care_plans_values CHECK ((fee_minor IS NULL OR fee_minor >= 0) AND allowance BETWEEN 0 AND 100);
ALTER TABLE care_agreement_versions ADD CONSTRAINT care_versions_values CHECK (fee_minor >= 0 AND discount_minor >= 0 AND discount_minor <= fee_minor AND allowance BETWEEN 0 AND 100 AND (discount_minor = 0 OR discount_reason IS NOT NULL));
ALTER TABLE care_services ADD CONSTRAINT care_services_values CHECK ((estimated_minor IS NULL OR estimated_minor >= 0) AND (term_months IS NULL OR term_months BETWEEN 1 AND 120));
ALTER TABLE renewals ADD CONSTRAINT renewals_values CHECK ((amount_minor IS NULL OR amount_minor >= 0) AND ((service_id IS NULL) <> (agreement_id IS NULL)) AND ((category = 'AMC') = (agreement_id IS NOT NULL)));
-- A completed renewal names who confirmed it, and an external one carries the provider's new date.
ALTER TABLE renewals ADD CONSTRAINT renewals_completion CHECK (status <> 'COMPLETED' OR (completed_at IS NOT NULL AND (category = 'AMC' OR new_expires_on IS NOT NULL)));
ALTER TABLE allowance_entries ADD CONSTRAINT allowance_units CHECK (
  (kind = 'GRANT' AND units >= 0) OR (kind IN ('RESERVE', 'RELEASE', 'CONSUME') AND units = 1) OR (kind = 'ADJUST' AND units <> 0 AND reason IS NOT NULL));
ALTER TABLE update_requests ADD CONSTRAINT update_requests_complimentary CHECK (NOT complimentary OR classification = 'MINOR');
ALTER TABLE communications ADD CONSTRAINT communications_status CHECK ((channel = 'EMAIL' AND status = 'QUEUED') OR (channel = 'WHATSAPP' AND status IN ('OPENED', 'CONFIRMED')));
ALTER TABLE communications ADD CONSTRAINT communications_confirmed CHECK (status <> 'CONFIRMED' OR confirmed_at IS NOT NULL);

-- Frozen agreement versions: only the one time acceptance may be recorded.
CREATE OR REPLACE FUNCTION care_versions_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'AMC agreement versions are kept as history and cannot be deleted.'; END IF;
  IF OLD.accepted_at IS NOT NULL
     OR NEW.fee_minor IS DISTINCT FROM OLD.fee_minor OR NEW.discount_minor IS DISTINCT FROM OLD.discount_minor
     OR NEW.discount_reason IS DISTINCT FROM OLD.discount_reason OR NEW.allowance IS DISTINCT FROM OLD.allowance
     OR NEW.inclusions IS DISTINCT FROM OLD.inclusions OR NEW.exclusions IS DISTINCT FROM OLD.exclusions
     OR NEW.minor_definition IS DISTINCT FROM OLD.minor_definition OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.plan_name IS DISTINCT FROM OLD.plan_name OR NEW.needs_acceptance IS DISTINCT FROM OLD.needs_acceptance
     OR NEW.agreement_id IS DISTINCT FROM OLD.agreement_id OR NEW.number IS DISTINCT FROM OLD.number THEN
    RAISE EXCEPTION 'AMC agreement versions are frozen. Offer a new version instead.';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER care_versions_frozen BEFORE UPDATE OR DELETE ON care_agreement_versions FOR EACH ROW EXECUTE FUNCTION care_versions_guard();

-- A term's dates and version never change once confirmed.
CREATE OR REPLACE FUNCTION care_terms_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'AMC terms are kept as history and cannot be deleted.'; END IF;
  IF OLD.status IN ('ACTIVE', 'ENDED') AND (NEW.starts_on <> OLD.starts_on OR NEW.ends_on <> OLD.ends_on OR NEW.version_id <> OLD.version_id OR NEW.invoice_id IS DISTINCT FROM OLD.invoice_id) THEN
    RAISE EXCEPTION 'A confirmed AMC term cannot be changed.';
  END IF;
  IF OLD.status IN ('ENDED', 'CANCELLED') AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'An ended or cancelled AMC term cannot be reopened.'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER care_terms_guarded BEFORE UPDATE OR DELETE ON care_terms FOR EACH ROW EXECUTE FUNCTION care_terms_guard();

-- Ledgers and history: append only.
CREATE TRIGGER allowance_entries_append_only BEFORE UPDATE OR DELETE ON allowance_entries FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER update_request_events_append_only BEFORE UPDATE OR DELETE ON update_request_events FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER update_request_files_append_only BEFORE UPDATE OR DELETE ON update_request_files FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER health_checks_append_only BEFORE UPDATE OR DELETE ON health_checks FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER renewal_reminders_append_only BEFORE UPDATE ON renewal_reminders FOR EACH ROW EXECUTE FUNCTION append_only_guard();

-- Maintenance records: only a withdrawal (with its reason) may be added later.
CREATE OR REPLACE FUNCTION maintenance_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Maintenance records are kept as history and cannot be deleted.'; END IF;
  IF OLD.withdrawn_at IS NOT NULL OR NEW.withdrawn_at IS NULL OR NEW.withdraw_reason IS NULL
     OR (to_jsonb(NEW) - 'withdrawn_at' - 'withdraw_reason') <> (to_jsonb(OLD) - 'withdrawn_at' - 'withdraw_reason') THEN
    RAISE EXCEPTION 'Maintenance records cannot be edited. Withdraw it with a reason and record it again.';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER maintenance_guarded BEFORE UPDATE OR DELETE ON maintenance_activities FOR EACH ROW EXECUTE FUNCTION maintenance_guard();

-- Business records that are never deleted.
CREATE TRIGGER care_agreements_no_delete BEFORE DELETE ON care_agreements FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER update_requests_no_delete BEFORE DELETE ON update_requests FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER renewals_no_delete BEFORE DELETE ON renewals FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER communications_no_delete BEFORE DELETE ON communications FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER care_reports_no_delete BEFORE DELETE ON care_reports FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER care_services_no_delete BEFORE DELETE ON care_services FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER digital_assets_no_delete BEFORE DELETE ON digital_assets FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
