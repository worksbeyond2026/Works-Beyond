-- CreateEnum
CREATE TYPE "FileStatus" AS ENUM ('UPLOADING', 'VERIFYING', 'READY', 'REJECTED');

-- CreateEnum
CREATE TYPE "DeliverableKind" AS ENUM ('DOCUMENT', 'DESIGN', 'IMAGE', 'VIDEO', 'PREVIEW_LINK', 'ASSET', 'FINAL_FILES', 'SOURCE');

-- CreateEnum
CREATE TYPE "DeliverableStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'DELIVERED');

-- CreateEnum
CREATE TYPE "DeliverableVersionStatus" AS ENUM ('DRAFT', 'IN_REVIEW', 'CHANGES_REQUESTED', 'APPROVED', 'REJECTED', 'SUPERSEDED');

-- CreateEnum
CREATE TYPE "ChangeRequestStatus" AS ENUM ('DRAFT', 'SENT', 'ACCEPTED', 'DECLINED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "SupportCategory" AS ENUM ('QUESTION', 'SUPPORT', 'ISSUE', 'CLARIFICATION', 'OTHER');

-- CreateEnum
CREATE TYPE "SupportStatus" AS ENUM ('OPEN', 'WAITING_ON_CLIENT', 'RESOLVED', 'CLOSED');

-- CreateEnum
CREATE TYPE "RetainerStatus" AS ENUM ('DRAFT', 'ACTIVE', 'PAUSED', 'CANCELLED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "BillingFrequency" AS ENUM ('MONTHLY', 'QUARTERLY', 'YEARLY');

-- AlterTable
ALTER TABLE "stored_files" ADD COLUMN     "declared_size" INTEGER,
ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "project_id" TEXT,
ADD COLUMN     "purpose" TEXT,
ADD COLUMN     "reject_reason" TEXT,
ADD COLUMN     "status" "FileStatus" NOT NULL DEFAULT 'READY',
ADD COLUMN     "uploaded_by_id" TEXT,
ALTER COLUMN "sha256" DROP NOT NULL;

-- CreateTable
CREATE TABLE "deliverables" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "milestone_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "kind" "DeliverableKind" NOT NULL DEFAULT 'DOCUMENT',
    "status" "DeliverableStatus" NOT NULL DEFAULT 'DRAFT',
    "included_revisions" INTEGER,
    "revision_count" INTEGER NOT NULL DEFAULT 0,
    "complete_milestone" BOOLEAN NOT NULL DEFAULT false,
    "approved_version_id" TEXT,
    "approved_at" TIMESTAMP(3),
    "delivered_at" TIMESTAMP(3),
    "received_at" TIMESTAMP(3),
    "reminded_at" TIMESTAMP(3),
    "reminder_count" INTEGER NOT NULL DEFAULT 0,
    "internal_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deliverables_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverable_versions" (
    "id" TEXT NOT NULL,
    "deliverable_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "preview_url" TEXT,
    "status" "DeliverableVersionStatus" NOT NULL DEFAULT 'DRAFT',
    "content_hash" TEXT,
    "submitted_at" TIMESTAMP(3),
    "decided_at" TIMESTAMP(3),
    "decided_by_id" TEXT,
    "decided_by_name" TEXT,
    "decision_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverable_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverable_files" (
    "id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "deliverable_files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "deliverable_comments" (
    "id" TEXT NOT NULL,
    "deliverable_id" TEXT NOT NULL,
    "version_id" TEXT,
    "author_id" TEXT,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "kind" TEXT NOT NULL DEFAULT 'comment',
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "deliverable_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "change_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT NOT NULL,
    "deliverable_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "reason" TEXT,
    "amount_minor" BIGINT NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "tax_mode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "tax_rate_bps" INTEGER NOT NULL DEFAULT 0,
    "extra_days" INTEGER NOT NULL DEFAULT 0,
    "status" "ChangeRequestStatus" NOT NULL DEFAULT 'DRAFT',
    "snapshot" JSONB,
    "content_hash" TEXT,
    "sent_at" TIMESTAMP(3),
    "decided_at" TIMESTAMP(3),
    "decided_by_id" TEXT,
    "decided_by_name" TEXT,
    "decision_note" TEXT,
    "applied_at" TIMESTAMP(3),
    "invoice_id" TEXT,
    "document_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "change_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT,
    "category" "SupportCategory" NOT NULL DEFAULT 'QUESTION',
    "subject" TEXT NOT NULL,
    "status" "SupportStatus" NOT NULL DEFAULT 'OPEN',
    "created_by_id" TEXT,
    "last_message_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMP(3),
    "closed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "support_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_messages" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "author_id" TEXT,
    "author_role" TEXT NOT NULL,
    "author_name" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "support_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "support_attachments" (
    "id" TEXT NOT NULL,
    "message_id" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,

    CONSTRAINT "support_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retainers" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT,
    "service" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "scope" TEXT,
    "units_included" INTEGER,
    "unit_label" TEXT,
    "amount_minor" BIGINT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "tax_mode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "tax_rate_bps" INTEGER NOT NULL DEFAULT 0,
    "frequency" "BillingFrequency" NOT NULL DEFAULT 'MONTHLY',
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "next_billing_on" DATE,
    "status" "RetainerStatus" NOT NULL DEFAULT 'DRAFT',
    "agreement_document_id" TEXT,
    "renewal_notice_for" DATE,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "internal_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "retainers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retainer_periods" (
    "id" TEXT NOT NULL,
    "retainer_id" TEXT NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "invoice_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retainer_periods_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "retainer_usage" (
    "id" TEXT NOT NULL,
    "retainer_id" TEXT NOT NULL,
    "period_id" TEXT,
    "used_on" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "retainer_usage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deliverables_reference_key" ON "deliverables"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "deliverables_approved_version_id_key" ON "deliverables"("approved_version_id");

-- CreateIndex
CREATE INDEX "deliverables_client_id_status_idx" ON "deliverables"("client_id", "status");

-- CreateIndex
CREATE INDEX "deliverables_project_id_idx" ON "deliverables"("project_id");

-- CreateIndex
CREATE INDEX "deliverables_status_updated_at_idx" ON "deliverables"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "deliverable_versions_deliverable_id_version_key" ON "deliverable_versions"("deliverable_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "deliverable_files_file_id_key" ON "deliverable_files"("file_id");

-- CreateIndex
CREATE INDEX "deliverable_files_version_id_idx" ON "deliverable_files"("version_id");

-- CreateIndex
CREATE INDEX "deliverable_comments_deliverable_id_created_at_idx" ON "deliverable_comments"("deliverable_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "change_requests_reference_key" ON "change_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "change_requests_invoice_id_key" ON "change_requests"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "change_requests_document_id_key" ON "change_requests"("document_id");

-- CreateIndex
CREATE INDEX "change_requests_client_id_status_idx" ON "change_requests"("client_id", "status");

-- CreateIndex
CREATE INDEX "change_requests_project_id_idx" ON "change_requests"("project_id");

-- CreateIndex
CREATE UNIQUE INDEX "support_requests_reference_key" ON "support_requests"("reference");

-- CreateIndex
CREATE INDEX "support_requests_client_id_status_idx" ON "support_requests"("client_id", "status");

-- CreateIndex
CREATE INDEX "support_requests_status_last_message_at_idx" ON "support_requests"("status", "last_message_at");

-- CreateIndex
CREATE INDEX "support_messages_request_id_created_at_idx" ON "support_messages"("request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "support_attachments_file_id_key" ON "support_attachments"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "retainers_reference_key" ON "retainers"("reference");

-- CreateIndex
CREATE INDEX "retainers_client_id_status_idx" ON "retainers"("client_id", "status");

-- CreateIndex
CREATE INDEX "retainers_status_next_billing_on_idx" ON "retainers"("status", "next_billing_on");

-- CreateIndex
CREATE UNIQUE INDEX "retainer_periods_invoice_id_key" ON "retainer_periods"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "retainer_periods_retainer_id_period_start_key" ON "retainer_periods"("retainer_id", "period_start");

-- CreateIndex
CREATE INDEX "retainer_usage_retainer_id_used_on_idx" ON "retainer_usage"("retainer_id", "used_on");

-- CreateIndex
CREATE INDEX "stored_files_status_expires_at_idx" ON "stored_files"("status", "expires_at");

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_milestone_id_fkey" FOREIGN KEY ("milestone_id") REFERENCES "milestones"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverables" ADD CONSTRAINT "deliverables_approved_version_id_fkey" FOREIGN KEY ("approved_version_id") REFERENCES "deliverable_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_versions" ADD CONSTRAINT "deliverable_versions_deliverable_id_fkey" FOREIGN KEY ("deliverable_id") REFERENCES "deliverables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_files" ADD CONSTRAINT "deliverable_files_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "deliverable_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_files" ADD CONSTRAINT "deliverable_files_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_comments" ADD CONSTRAINT "deliverable_comments_deliverable_id_fkey" FOREIGN KEY ("deliverable_id") REFERENCES "deliverables"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deliverable_comments" ADD CONSTRAINT "deliverable_comments_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "deliverable_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_deliverable_id_fkey" FOREIGN KEY ("deliverable_id") REFERENCES "deliverables"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "change_requests" ADD CONSTRAINT "change_requests_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_requests" ADD CONSTRAINT "support_requests_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_messages" ADD CONSTRAINT "support_messages_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "support_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_message_id_fkey" FOREIGN KEY ("message_id") REFERENCES "support_messages"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "support_attachments" ADD CONSTRAINT "support_attachments_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainers" ADD CONSTRAINT "retainers_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainers" ADD CONSTRAINT "retainers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainers" ADD CONSTRAINT "retainers_agreement_document_id_fkey" FOREIGN KEY ("agreement_document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainer_periods" ADD CONSTRAINT "retainer_periods_retainer_id_fkey" FOREIGN KEY ("retainer_id") REFERENCES "retainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainer_periods" ADD CONSTRAINT "retainer_periods_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainer_usage" ADD CONSTRAINT "retainer_usage_retainer_id_fkey" FOREIGN KEY ("retainer_id") REFERENCES "retainers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "retainer_usage" ADD CONSTRAINT "retainer_usage_period_id_fkey" FOREIGN KEY ("period_id") REFERENCES "retainer_periods"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

