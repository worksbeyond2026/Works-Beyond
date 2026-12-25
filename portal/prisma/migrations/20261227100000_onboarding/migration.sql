
-- CreateEnum
CREATE TYPE "OnboardingStatus" AS ENUM ('PENDING', 'SUBMITTED', 'REVIEWED');

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "onboarding_completed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "projects" ADD COLUMN     "auto_start" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "start_needs_advance" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "start_needs_signature" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "started_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "onboarding_forms" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "service" TEXT NOT NULL,
    "form_version" INTEGER NOT NULL DEFAULT 1,
    "status" "OnboardingStatus" NOT NULL DEFAULT 'PENDING',
    "answers" JSONB NOT NULL DEFAULT '{}',
    "request_note" TEXT,
    "submitted_at" TIMESTAMP(3),
    "submitted_by_id" TEXT,
    "submitted_by_name" TEXT,
    "reviewed_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "onboarding_forms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "onboarding_files" (
    "id" TEXT NOT NULL,
    "form_id" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "onboarding_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "project_feedback" (
    "id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT,
    "may_quote" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" TEXT NOT NULL,
    "created_by_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "project_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_forms_client_id_service_key" ON "onboarding_forms"("client_id", "service");

-- CreateIndex
CREATE UNIQUE INDEX "onboarding_files_file_id_key" ON "onboarding_files"("file_id");

-- CreateIndex
CREATE INDEX "onboarding_files_form_id_idx" ON "onboarding_files"("form_id");

-- CreateIndex
CREATE UNIQUE INDEX "project_feedback_project_id_key" ON "project_feedback"("project_id");

-- AddForeignKey
ALTER TABLE "onboarding_forms" ADD CONSTRAINT "onboarding_forms_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_files" ADD CONSTRAINT "onboarding_files_form_id_fkey" FOREIGN KEY ("form_id") REFERENCES "onboarding_forms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "onboarding_files" ADD CONSTRAINT "onboarding_files_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "project_feedback" ADD CONSTRAINT "project_feedback_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

