-- Phase 7 rules the database enforces, whatever the application does.

ALTER TABLE stored_files ADD CONSTRAINT stored_files_ready_hash CHECK (status <> 'READY' OR sha256 IS NOT NULL);
ALTER TABLE stored_files ADD CONSTRAINT stored_files_size CHECK (size_bytes >= 0 AND (declared_size IS NULL OR declared_size > 0));

ALTER TABLE deliverables ADD CONSTRAINT deliverables_reference CHECK (reference ~ '^WB-D-[0-9]{4,}$');
ALTER TABLE deliverables ADD CONSTRAINT deliverables_counts CHECK (revision_count >= 0 AND (included_revisions IS NULL OR included_revisions BETWEEN 0 AND 50) AND reminder_count >= 0);
ALTER TABLE deliverable_versions ADD CONSTRAINT deliverable_versions_number CHECK (version >= 1);
ALTER TABLE deliverable_versions ADD CONSTRAINT deliverable_versions_submitted CHECK (status = 'DRAFT' OR (submitted_at IS NOT NULL AND content_hash IS NOT NULL));
ALTER TABLE deliverable_versions ADD CONSTRAINT deliverable_versions_link CHECK (preview_url IS NULL OR preview_url ~ '^https://');
ALTER TABLE change_requests ADD CONSTRAINT change_requests_reference CHECK (reference ~ '^WB-CR-[0-9]{4,}$');
ALTER TABLE change_requests ADD CONSTRAINT change_requests_values CHECK (amount_minor >= 0 AND tax_rate_bps BETWEEN 0 AND 5000 AND extra_days BETWEEN -365 AND 730);
ALTER TABLE change_requests ADD CONSTRAINT change_requests_sent CHECK (status = 'DRAFT' OR status = 'WITHDRAWN' OR (snapshot IS NOT NULL AND content_hash IS NOT NULL AND sent_at IS NOT NULL));
ALTER TABLE support_requests ADD CONSTRAINT support_requests_reference CHECK (reference ~ '^WB-S-[0-9]{4,}$');
ALTER TABLE retainers ADD CONSTRAINT retainers_reference CHECK (reference ~ '^WB-RT-[0-9]{4,}$');
ALTER TABLE retainers ADD CONSTRAINT retainers_values CHECK (amount_minor > 0 AND tax_rate_bps BETWEEN 0 AND 5000 AND (units_included IS NULL OR units_included > 0) AND (end_date IS NULL OR end_date > start_date));
ALTER TABLE retainer_periods ADD CONSTRAINT retainer_periods_range CHECK (period_end > period_start);
ALTER TABLE retainer_usage ADD CONSTRAINT retainer_usage_units CHECK (units <> 0 AND units BETWEEN -1000 AND 1000);

-- Append only tables: rows are never edited or removed.
CREATE OR REPLACE FUNCTION append_only_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are kept as history and cannot be changed or deleted.', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER deliverable_comments_append_only BEFORE UPDATE OR DELETE ON deliverable_comments FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER support_messages_append_only BEFORE UPDATE OR DELETE ON support_messages FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER support_attachments_append_only BEFORE UPDATE OR DELETE ON support_attachments FOR EACH ROW EXECUTE FUNCTION append_only_guard();
CREATE TRIGGER retainer_usage_append_only BEFORE UPDATE OR DELETE ON retainer_usage FOR EACH ROW EXECUTE FUNCTION append_only_guard();

-- Deliverable versions: frozen once submitted; decisions are final and recorded once.
CREATE OR REPLACE FUNCTION deliverable_versions_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'A submitted deliverable version cannot be deleted.'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.deliverable_id <> OLD.deliverable_id OR NEW.version <> OLD.version THEN RAISE EXCEPTION 'A deliverable version cannot move.'; END IF;
  IF OLD.status <> 'DRAFT' AND (NEW.note IS DISTINCT FROM OLD.note OR NEW.preview_url IS DISTINCT FROM OLD.preview_url OR NEW.content_hash IS DISTINCT FROM OLD.content_hash OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at) THEN
    RAISE EXCEPTION 'A submitted deliverable version cannot be changed. Submit a new version instead.';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'DRAFT' AND NEW.status = 'IN_REVIEW') OR
    (OLD.status = 'IN_REVIEW' AND NEW.status IN ('APPROVED', 'CHANGES_REQUESTED', 'REJECTED', 'SUPERSEDED')) OR
    (OLD.status = 'CHANGES_REQUESTED' AND NEW.status = 'SUPERSEDED')
  ) THEN
    RAISE EXCEPTION 'A deliverable version cannot go from % to %.', OLD.status, NEW.status;
  END IF;
  IF OLD.decided_at IS NOT NULL AND (NEW.decided_at IS DISTINCT FROM OLD.decided_at OR NEW.decided_by_id IS DISTINCT FROM OLD.decided_by_id OR NEW.decided_by_name IS DISTINCT FROM OLD.decided_by_name OR NEW.decision_note IS DISTINCT FROM OLD.decision_note) THEN
    RAISE EXCEPTION 'A recorded decision cannot be changed.';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER deliverable_versions_guard BEFORE UPDATE OR DELETE ON deliverable_versions FOR EACH ROW EXECUTE FUNCTION deliverable_versions_guard();

-- Files can be added to or removed from a version only while it is a draft.
CREATE OR REPLACE FUNCTION deliverable_files_guard() RETURNS trigger AS $$
DECLARE st text;
BEGIN
  SELECT status INTO st FROM deliverable_versions WHERE id = COALESCE(NEW.version_id, OLD.version_id);
  IF TG_OP = 'UPDATE' AND (NEW.version_id <> OLD.version_id OR NEW.file_id <> OLD.file_id) THEN RAISE EXCEPTION 'A deliverable file cannot move.'; END IF;
  IF st IS DISTINCT FROM 'DRAFT' AND TG_OP <> 'UPDATE' THEN RAISE EXCEPTION 'The files of a submitted version cannot be changed.'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$ LANGUAGE plpgsql;
CREATE TRIGGER deliverable_files_guard BEFORE INSERT OR UPDATE OR DELETE ON deliverable_files FOR EACH ROW EXECUTE FUNCTION deliverable_files_guard();

-- The approved version must be an approved version of the same deliverable, and an approval is never undone.
CREATE OR REPLACE FUNCTION deliverables_guard() RETURNS trigger AS $$
DECLARE v record;
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'A deliverable that was sent to the client cannot be deleted.'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.client_id <> OLD.client_id OR NEW.project_id <> OLD.project_id OR NEW.reference <> OLD.reference THEN RAISE EXCEPTION 'A deliverable cannot move to another client or project.'; END IF;
  IF OLD.approved_version_id IS NOT NULL AND NEW.approved_version_id IS DISTINCT FROM OLD.approved_version_id THEN RAISE EXCEPTION 'An approval cannot be changed.'; END IF;
  IF NEW.approved_version_id IS NOT NULL AND OLD.approved_version_id IS NULL THEN
    SELECT deliverable_id, status INTO v FROM deliverable_versions WHERE id = NEW.approved_version_id;
    IF v.deliverable_id IS DISTINCT FROM NEW.id OR v.status IS DISTINCT FROM 'APPROVED' THEN RAISE EXCEPTION 'Only an approved version of this deliverable can be its approved version.'; END IF;
  END IF;
  IF NEW.revision_count < OLD.revision_count THEN RAISE EXCEPTION 'Revision counts never go down.'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER deliverables_guard BEFORE UPDATE OR DELETE ON deliverables FOR EACH ROW EXECUTE FUNCTION deliverables_guard();

-- Change requests: frozen once sent; one decision.
CREATE OR REPLACE FUNCTION change_requests_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'A change request that was sent cannot be deleted.'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.client_id <> OLD.client_id OR NEW.project_id <> OLD.project_id OR NEW.reference <> OLD.reference THEN RAISE EXCEPTION 'A change request cannot move.'; END IF;
  IF OLD.status <> 'DRAFT' AND (NEW.title IS DISTINCT FROM OLD.title OR NEW.description IS DISTINCT FROM OLD.description OR NEW.reason IS DISTINCT FROM OLD.reason OR NEW.amount_minor <> OLD.amount_minor OR NEW.tax_mode <> OLD.tax_mode OR NEW.tax_rate_bps <> OLD.tax_rate_bps OR NEW.extra_days <> OLD.extra_days OR NEW.snapshot IS DISTINCT FROM OLD.snapshot OR NEW.content_hash IS DISTINCT FROM OLD.content_hash) THEN
    RAISE EXCEPTION 'A sent change request cannot be changed. Withdraw it and send a new one.';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
    (OLD.status = 'DRAFT' AND NEW.status IN ('SENT', 'WITHDRAWN')) OR
    (OLD.status = 'SENT' AND NEW.status IN ('ACCEPTED', 'DECLINED', 'WITHDRAWN'))
  ) THEN
    RAISE EXCEPTION 'A change request cannot go from % to %.', OLD.status, NEW.status;
  END IF;
  IF OLD.decided_at IS NOT NULL AND (NEW.decided_at IS DISTINCT FROM OLD.decided_at OR NEW.decided_by_id IS DISTINCT FROM OLD.decided_by_id OR NEW.decision_note IS DISTINCT FROM OLD.decision_note) THEN
    RAISE EXCEPTION 'A recorded decision cannot be changed.';
  END IF;
  IF OLD.invoice_id IS NOT NULL AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN RAISE EXCEPTION 'The invoice of a change request cannot be replaced.'; END IF;
  IF OLD.applied_at IS NOT NULL AND NEW.applied_at IS DISTINCT FROM OLD.applied_at THEN RAISE EXCEPTION 'A change request is applied once.'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER change_requests_guard BEFORE UPDATE OR DELETE ON change_requests FOR EACH ROW EXECUTE FUNCTION change_requests_guard();

-- Support requests and retainer periods are history.
CREATE OR REPLACE FUNCTION no_delete_guard() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION '% rows are kept as history and cannot be deleted.', TG_TABLE_NAME;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER support_requests_no_delete BEFORE DELETE ON support_requests FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
CREATE TRIGGER retainer_periods_no_delete BEFORE DELETE ON retainer_periods FOR EACH ROW EXECUTE FUNCTION no_delete_guard();

CREATE OR REPLACE FUNCTION retainer_periods_guard() RETURNS trigger AS $$
BEGIN
  IF NEW.retainer_id <> OLD.retainer_id OR NEW.period_start <> OLD.period_start OR NEW.period_end <> OLD.period_end THEN RAISE EXCEPTION 'A billing period cannot be changed.'; END IF;
  IF OLD.invoice_id IS NOT NULL AND NEW.invoice_id IS DISTINCT FROM OLD.invoice_id THEN RAISE EXCEPTION 'A billing period keeps its invoice.'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER retainer_periods_guard BEFORE UPDATE ON retainer_periods FOR EACH ROW EXECUTE FUNCTION retainer_periods_guard();

-- Retainers that billed cannot be deleted; a cancelled or expired retainer stays that way.
CREATE OR REPLACE FUNCTION retainers_guard() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'A retainer that started cannot be deleted. Cancel it instead.'; END IF;
    RETURN OLD;
  END IF;
  IF NEW.client_id <> OLD.client_id OR NEW.reference <> OLD.reference THEN RAISE EXCEPTION 'A retainer cannot move to another client.'; END IF;
  IF OLD.status IN ('CANCELLED', 'EXPIRED') AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'A cancelled or expired retainer cannot restart. Create a new one.'; END IF;
  IF OLD.status <> 'DRAFT' AND NEW.status = 'DRAFT' THEN RAISE EXCEPTION 'A retainer cannot go back to draft.'; END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER retainers_guard BEFORE UPDATE OR DELETE ON retainers FOR EACH ROW EXECUTE FUNCTION retainers_guard();
