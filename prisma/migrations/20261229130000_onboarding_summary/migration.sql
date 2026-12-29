-- The PDF copy of the verified onboarding answers, emailed to the client.
ALTER TABLE "onboarding_forms" ADD COLUMN "summary_file_id" TEXT;

CREATE UNIQUE INDEX "onboarding_forms_summary_file_id_key" ON "onboarding_forms"("summary_file_id");

ALTER TABLE "onboarding_forms" ADD CONSTRAINT "onboarding_forms_summary_file_id_fkey" FOREIGN KEY ("summary_file_id") REFERENCES "stored_files"("id") ON DELETE SET NULL ON UPDATE CASCADE;
