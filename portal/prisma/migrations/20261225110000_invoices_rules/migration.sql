-- Financial history rules. Issued invoices, confirmed payments, receipts, credit notes and refunds
-- cannot be silently rewritten or deleted, whatever the application does.

ALTER TABLE invoices
  ADD CONSTRAINT invoices_number_format CHECK (number IS NULL OR number ~ '^WB/[0-9]{4}-[0-9]{2}/[0-9]{4,}$'),
  ADD CONSTRAINT invoices_amounts CHECK (discount_minor >= 0 AND subtotal_minor >= 0 AND tax_minor >= 0 AND total_minor >= 0 AND paid_minor >= 0 AND credited_minor >= 0 AND credited_minor <= total_minor),
  ADD CONSTRAINT invoices_tax_rate CHECK (tax_rate_bps BETWEEN 0 AND 5000),
  ADD CONSTRAINT invoices_issued_complete CHECK (status = 'DRAFT' OR (number IS NOT NULL AND issue_date IS NOT NULL AND snapshot IS NOT NULL AND content_hash ~ '^[0-9a-f]{64}$')),
  ADD CONSTRAINT invoices_hash_format CHECK (content_hash IS NULL OR content_hash ~ '^[0-9a-f]{64}$');

ALTER TABLE invoice_items
  ADD CONSTRAINT invoice_items_values CHECK (quantity_milli > 0 AND unit_minor >= 0 AND discount_bps BETWEEN 0 AND 10000);

ALTER TABLE payments
  ADD CONSTRAINT payments_amount CHECK (amount_minor > 0 AND refunded_minor >= 0 AND refunded_minor <= amount_minor),
  ADD CONSTRAINT payments_refund_only_confirmed CHECK (refunded_minor = 0 OR status = 'CONFIRMED'),
  ADD CONSTRAINT payments_razorpay_has_id CHECK ((method = 'RAZORPAY') = (provider_payment_id IS NOT NULL));

-- The same bank reference (UTR, cheque number) cannot be counted twice unless the earlier one was rejected.
CREATE UNIQUE INDEX payments_reference_live ON payments (reference_key) WHERE reference_key IS NOT NULL AND status <> 'REJECTED';

ALTER TABLE receipts ADD CONSTRAINT receipts_amounts CHECK (amount_minor > 0 AND balance_after_minor >= 0);
ALTER TABLE refunds ADD CONSTRAINT refunds_amount CHECK (amount_minor > 0);
ALTER TABLE credit_notes
  ADD CONSTRAINT credit_notes_amounts CHECK (amount_minor > 0 AND taxable_minor >= 0 AND tax_minor >= 0 AND taxable_minor + tax_minor = amount_minor),
  ADD CONSTRAINT credit_notes_number_format CHECK (number ~ '^CN/[0-9]{4}-[0-9]{2}/[0-9]{4,}$');
ALTER TABLE razorpay_orders
  ADD CONSTRAINT razorpay_orders_amount CHECK (amount_minor >= 100),
  ADD CONSTRAINT razorpay_orders_mode CHECK (mode IN ('test', 'live'));

-- Invoices: a draft is free to change; once issued only payment state and admin housekeeping may change.
CREATE FUNCTION invoices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.status <> 'DRAFT' THEN RAISE EXCEPTION 'An issued invoice cannot be deleted. Cancel it or issue a credit note.'; END IF;
    RETURN OLD;
  END IF;
  IF OLD.status = 'DRAFT' THEN
    RETURN NEW;
  END IF;
  IF NEW.status = 'DRAFT' THEN RAISE EXCEPTION 'An issued invoice cannot go back to draft.'; END IF;
  IF OLD.status IN ('CANCELLED', 'CREDITED') AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'A cancelled or fully credited invoice cannot change status.'; END IF;
  IF NEW.number IS DISTINCT FROM OLD.number OR NEW.kind <> OLD.kind OR NEW.client_id <> OLD.client_id
     OR NEW.project_id IS DISTINCT FROM OLD.project_id OR NEW.offer_id IS DISTINCT FROM OLD.offer_id
     OR NEW.title <> OLD.title OR NEW.currency <> OLD.currency OR NEW.issue_date IS DISTINCT FROM OLD.issue_date
     OR NEW.due_date <> OLD.due_date OR NEW.discount_minor <> OLD.discount_minor OR NEW.tax_mode <> OLD.tax_mode
     OR NEW.tax_rate_bps <> OLD.tax_rate_bps OR NEW.notes IS DISTINCT FROM OLD.notes OR NEW.payment_terms IS DISTINCT FROM OLD.payment_terms
     OR NEW.snapshot::text IS DISTINCT FROM OLD.snapshot::text OR NEW.content_hash IS DISTINCT FROM OLD.content_hash
     OR NEW.subtotal_minor <> OLD.subtotal_minor OR NEW.tax_minor <> OLD.tax_minor OR NEW.total_minor <> OLD.total_minor
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'An issued invoice cannot be changed. Cancel it or issue a credit note.';
  END IF;
  IF OLD.document_id IS NOT NULL AND NEW.document_id IS DISTINCT FROM OLD.document_id THEN
    RAISE EXCEPTION 'The invoice PDF cannot be replaced.';
  END IF;
  IF NEW.credited_minor < OLD.credited_minor THEN RAISE EXCEPTION 'Credit notes cannot be undone.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER invoices_guard BEFORE UPDATE OR DELETE ON invoices FOR EACH ROW EXECUTE FUNCTION invoices_guard();

CREATE FUNCTION invoice_items_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s "InvoiceStatus";
BEGIN
  SELECT status INTO s FROM invoices WHERE id = COALESCE(NEW.invoice_id, OLD.invoice_id);
  IF s IS NOT NULL AND s <> 'DRAFT' THEN RAISE EXCEPTION 'The lines of an issued invoice cannot be changed.'; END IF;
  RETURN COALESCE(NEW, OLD);
END $$;
CREATE TRIGGER invoice_items_guard BEFORE INSERT OR UPDATE OR DELETE ON invoice_items FOR EACH ROW EXECUTE FUNCTION invoice_items_guard();

-- Payments: the facts of a payment never change. A submission is answered once; refunds only grow.
CREATE FUNCTION payments_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Payments cannot be deleted. Reject or refund them instead.'; END IF;
  IF NEW.invoice_id <> OLD.invoice_id OR NEW.client_id <> OLD.client_id OR NEW.method <> OLD.method OR NEW.source <> OLD.source
     OR NEW.amount_minor <> OLD.amount_minor OR NEW.currency <> OLD.currency OR NEW.reference IS DISTINCT FROM OLD.reference
     OR NEW.reference_key IS DISTINCT FROM OLD.reference_key OR NEW.paid_on <> OLD.paid_on OR NEW.proof_file_id IS DISTINCT FROM OLD.proof_file_id
     OR NEW.provider_payment_id IS DISTINCT FROM OLD.provider_payment_id OR NEW.submitted_by_id IS DISTINCT FROM OLD.submitted_by_id
     OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'A recorded payment cannot be changed.';
  END IF;
  IF OLD.status <> 'SUBMITTED' AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'A reviewed payment cannot change status.'; END IF;
  IF NEW.refunded_minor < OLD.refunded_minor THEN RAISE EXCEPTION 'Refunds cannot be undone.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payments_guard BEFORE UPDATE OR DELETE ON payments FOR EACH ROW EXECUTE FUNCTION payments_guard();

-- Receipts and credit notes are written once (their PDF reference may be filled in once).
CREATE FUNCTION write_once_document_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION '% cannot be deleted.', TG_TABLE_NAME; END IF;
  IF OLD.document_id IS NULL AND NEW.document_id IS NOT NULL THEN
    IF to_jsonb(NEW) - 'document_id' = to_jsonb(OLD) - 'document_id' THEN RETURN NEW; END IF;
  END IF;
  RAISE EXCEPTION '% cannot be changed.', TG_TABLE_NAME;
END $$;
CREATE TRIGGER receipts_guard BEFORE UPDATE OR DELETE ON receipts FOR EACH ROW EXECUTE FUNCTION write_once_document_guard();
CREATE TRIGGER credit_notes_guard BEFORE UPDATE OR DELETE ON credit_notes FOR EACH ROW EXECUTE FUNCTION write_once_document_guard();

CREATE FUNCTION refunds_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Refunds cannot be deleted.'; END IF;
  IF NEW.payment_id <> OLD.payment_id OR NEW.amount_minor <> OLD.amount_minor OR NEW.reason <> OLD.reason OR NEW.created_at <> OLD.created_at THEN
    RAISE EXCEPTION 'A refund cannot be changed.';
  END IF;
  IF OLD.provider_refund_id IS NOT NULL AND NEW.provider_refund_id IS DISTINCT FROM OLD.provider_refund_id THEN RAISE EXCEPTION 'A refund cannot be changed.'; END IF;
  IF OLD.status <> 'PENDING' AND NEW.status <> OLD.status THEN RAISE EXCEPTION 'A finished refund cannot change status.'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER refunds_guard BEFORE UPDATE OR DELETE ON refunds FOR EACH ROW EXECUTE FUNCTION refunds_guard();

CREATE FUNCTION webhook_events_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Webhook events are kept.'; END IF;
  IF NEW.event_id <> OLD.event_id OR NEW.provider <> OLD.provider OR NEW.payload::text <> OLD.payload::text OR NEW.received_at <> OLD.received_at THEN
    RAISE EXCEPTION 'A webhook event cannot be changed.';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER webhook_events_guard BEFORE UPDATE OR DELETE ON webhook_events FOR EACH ROW EXECUTE FUNCTION webhook_events_guard();
