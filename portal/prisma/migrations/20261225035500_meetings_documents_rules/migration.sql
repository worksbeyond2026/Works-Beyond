-- Phase 3 rules and starter templates.

ALTER TABLE meetings ADD CONSTRAINT meetings_time_order CHECK (ends_at > starts_at);
ALTER TABLE meetings ADD CONSTRAINT meetings_sequence_nonneg CHECK (ics_sequence >= 0);
ALTER TABLE stored_files ADD CONSTRAINT stored_files_size_nonneg CHECK (size_bytes >= 0);
ALTER TABLE stored_files ADD CONSTRAINT stored_files_sha256_hex CHECK (sha256 ~ '^[0-9a-f]{64}$');
ALTER TABLE document_template_versions ADD CONSTRAINT template_versions_positive CHECK (version >= 1);
ALTER TABLE document_versions ADD CONSTRAINT document_versions_positive CHECK (version >= 1);

-- Template versions never change: documents made from them must keep their exact wording.
CREATE FUNCTION template_versions_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'document_template_versions are immutable; create a new version instead';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER template_versions_no_change BEFORE UPDATE OR DELETE ON document_template_versions
  FOR EACH ROW EXECUTE FUNCTION template_versions_immutable();

-- A document version's text, data and number are frozen; only its PDF rendering state may change.
CREATE FUNCTION document_versions_frozen() RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'document_versions cannot be deleted';
  END IF;
  IF NEW.body IS DISTINCT FROM OLD.body OR NEW.data IS DISTINCT FROM OLD.data
     OR NEW.version IS DISTINCT FROM OLD.version OR NEW.document_id IS DISTINCT FROM OLD.document_id
     OR NEW.template_version_id IS DISTINCT FROM OLD.template_version_id THEN
    RAISE EXCEPTION 'document_versions content is immutable; create a new version instead';
  END IF;
  IF OLD.file_id IS NOT NULL AND NEW.file_id IS DISTINCT FROM OLD.file_id THEN
    RAISE EXCEPTION 'a rendered PDF cannot be replaced';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER document_versions_guard BEFORE UPDATE OR DELETE ON document_versions
  FOR EACH ROW EXECUTE FUNCTION document_versions_frozen();

-- Stored file bytes and fingerprints never change.
CREATE FUNCTION stored_files_immutable() RETURNS trigger AS $$
BEGIN
  IF NEW.sha256 IS DISTINCT FROM OLD.sha256 OR NEW.size_bytes IS DISTINCT FROM OLD.size_bytes OR NEW.key IS DISTINCT FROM OLD.key THEN
    RAISE EXCEPTION 'stored file content is immutable';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;
CREATE TRIGGER stored_files_guard BEFORE UPDATE ON stored_files FOR EACH ROW EXECUTE FUNCTION stored_files_immutable();
CREATE FUNCTION file_blobs_immutable() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'file bytes are immutable';
END $$ LANGUAGE plpgsql;
CREATE TRIGGER file_blobs_guard BEFORE UPDATE ON file_blobs FOR EACH ROW EXECUTE FUNCTION file_blobs_immutable();

-- Starter templates. Plain business wording only; agreements are not seeded because they need legal review.
INSERT INTO document_templates (id, type, name, description, updated_at) VALUES
  ('tpl_meeting_summary', 'MEETING_SUMMARY', 'Meeting summary', 'Sent to the client after a meeting.', now()),
  ('tpl_client_welcome', 'CLIENT_WELCOME', 'Client welcome', 'Welcomes a new client and explains how we work together.', now());

INSERT INTO document_template_versions (id, template_id, version, body, change_note) VALUES
('tplv_meeting_summary_1', 'tpl_meeting_summary', 1, $tpl$# Meeting summary

Thank you for meeting with us, {{client.name}}. This is our record of the {{meeting.type}} for {{client.company}} on {{meeting.date}}.

## Meeting details

| Item | Detail |
| --- | --- |
| Meeting | {{meeting.title}} |
| Date and time | {{meeting.date}}, {{meeting.time}} |
| Attendees | {{meeting.attendees}} |
| Project | {{project.name}} |

## Summary

{{meeting.summary}}

## Requirements discussed

{{meeting.requirements}}

## Agreed deliverables

{{meeting.deliverables}}

## Decisions

{{meeting.decisions}}

## Tentative timeline

{{meeting.timeline}}

## Action items

{{meeting.actions}}

## Next steps

{{meeting.nextSteps}}

If anything here does not match your understanding, reply to this email or write to {{company.email}} and we will correct it.$tpl$, 'Initial version'),
('tplv_client_welcome_1', 'tpl_client_welcome', 1, $tpl$# Welcome to Works Beyond

Dear {{client.name}},

Thank you for choosing Works Beyond for {{client.company}}. We are glad to be working with you.

## Your details

| Item | Detail |
| --- | --- |
| Client reference | {{client.reference}} |
| Services | {{services}} |
| Date | {{document.date}} |

## How we work together

- **Your client portal** holds everything for your work with us: meetings, documents, project progress and updates.
- **Sign in** with the email address we invited. Each time, we email you a one time code. There is no password to remember.
- **Updates** arrive by email and appear in your portal whenever we share progress.

## Contact

Write to {{company.email}} or call {{company.phone}}. You can also reply to any email from us.

We look forward to building something great together.

{{company.name}}$tpl$, 'Initial version');
