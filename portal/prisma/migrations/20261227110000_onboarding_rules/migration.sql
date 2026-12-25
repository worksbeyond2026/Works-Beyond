ALTER TABLE onboarding_forms ADD CONSTRAINT onboarding_forms_service CHECK (service ~ '^[a-z][a-z0-9-]{1,40}$');
ALTER TABLE onboarding_forms ADD CONSTRAINT onboarding_forms_submitted CHECK (status = 'PENDING' OR submitted_at IS NOT NULL);
ALTER TABLE project_feedback ADD CONSTRAINT project_feedback_rating CHECK (rating BETWEEN 1 AND 5);
ALTER TABLE project_feedback ADD CONSTRAINT project_feedback_comment CHECK (comment IS NULL OR length(comment) <= 4000);

-- Feedback is the client's own words: kept as given.
CREATE TRIGGER project_feedback_append_only BEFORE UPDATE OR DELETE ON project_feedback FOR EACH ROW EXECUTE FUNCTION append_only_guard();
-- Onboarding answers are business records: forms are never deleted.
CREATE TRIGGER onboarding_forms_no_delete BEFORE DELETE ON onboarding_forms FOR EACH ROW EXECUTE FUNCTION no_delete_guard();
