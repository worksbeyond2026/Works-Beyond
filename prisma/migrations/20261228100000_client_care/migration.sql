-- CreateEnum
CREATE TYPE "AssetKind" AS ENUM ('WEBSITE', 'WEB_APP', 'MOBILE_APP', 'SOFTWARE', 'BUSINESS_EMAIL', 'SOCIAL_PROFILE', 'ANALYTICS', 'OTHER');

-- CreateEnum
CREATE TYPE "HealthState" AS ENUM ('UNKNOWN', 'AVAILABLE', 'UNAVAILABLE', 'CHECK_FAILED', 'NEEDS_VERIFICATION');

-- CreateEnum
CREATE TYPE "CareServiceKind" AS ENUM ('DOMAIN', 'HOSTING', 'SSL', 'BUSINESS_EMAIL', 'SOFTWARE', 'OTHER');

-- CreateEnum
CREATE TYPE "Responsibility" AS ENUM ('CLIENT', 'WORKS_BEYOND');

-- CreateEnum
CREATE TYPE "AutoRenew" AS ENUM ('UNKNOWN', 'ON', 'OFF');

-- CreateEnum
CREATE TYPE "CareServiceStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'CANCELLED', 'TRANSFERRED_OUT');

-- CreateEnum
CREATE TYPE "CareAgreementStatus" AS ENUM ('DRAFT', 'OPEN', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CareTermStatus" AS ENUM ('PENDING', 'ACTIVE', 'ENDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AllowanceKind" AS ENUM ('GRANT', 'RESERVE', 'RELEASE', 'CONSUME', 'ADJUST');

-- CreateEnum
CREATE TYPE "UpdateRequestStatus" AS ENUM ('SUBMITTED', 'UNDER_REVIEW', 'NEEDS_INFO', 'ACCEPTED', 'AWAITING_QUOTE_APPROVAL', 'AWAITING_PAYMENT', 'IN_PROGRESS', 'READY_FOR_REVIEW', 'COMPLETED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "UpdateClass" AS ENUM ('MINOR', 'MAJOR', 'INCLUDED');

-- CreateEnum
CREATE TYPE "Priority" AS ENUM ('LOW', 'NORMAL', 'HIGH');

-- CreateEnum
CREATE TYPE "ActivityStatus" AS ENUM ('DONE', 'ISSUE_FOUND', 'FOLLOW_UP');

-- CreateEnum
CREATE TYPE "CheckResult" AS ENUM ('AVAILABLE', 'UNAVAILABLE', 'CHECK_FAILED', 'REFUSED');

-- CreateEnum
CREATE TYPE "RenewalCategory" AS ENUM ('DOMAIN', 'HOSTING', 'SSL', 'BUSINESS_EMAIL', 'SOFTWARE', 'OTHER', 'AMC');

-- CreateEnum
CREATE TYPE "RenewalStatus" AS ENUM ('UPCOMING', 'INVOICED', 'PAID', 'COMPLETED', 'LAPSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CommChannel" AS ENUM ('EMAIL', 'WHATSAPP');

-- CreateEnum
CREATE TYPE "CommStatus" AS ENUM ('QUEUED', 'OPENED', 'CONFIRMED');

-- CreateEnum
CREATE TYPE "CareReportKind" AS ENUM ('MONTHLY', 'QUARTERLY', 'ANNUAL', 'RENEWAL');

-- CreateEnum
CREATE TYPE "CareReportStatus" AS ENUM ('DRAFT', 'PUBLISHED');

-- AlterEnum
ALTER TYPE "DocumentType" ADD VALUE 'CARE_REPORT';

-- AlterEnum
ALTER TYPE "InvoiceKind" ADD VALUE 'RENEWAL';

-- AlterTable
ALTER TABLE "client_contacts" ADD COLUMN     "whatsapp" TEXT;

-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "business_type" TEXT,
ADD COLUMN     "description" TEXT,
ADD COLUMN     "relationship_since" DATE,
ADD COLUMN     "whatsapp" TEXT;

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "dismissed_at" TIMESTAMP(3),
ADD COLUMN     "resolved_at" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "digital_assets" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT,
    "kind" "AssetKind" NOT NULL,
    "name" TEXT NOT NULL,
    "url" TEXT,
    "description" TEXT,
    "launched_on" DATE,
    "tech_stack" TEXT,
    "repository" TEXT,
    "deployment_platform" TEXT,
    "deployment_status" TEXT,
    "production_ref" TEXT,
    "last_maintenance_on" DATE,
    "last_backup_on" DATE,
    "last_update_on" DATE,
    "support_status" TEXT,
    "monitor" BOOLEAN NOT NULL DEFAULT false,
    "health" "HealthState" NOT NULL DEFAULT 'UNKNOWN',
    "last_checked_at" TIMESTAMP(3),
    "last_available_at" TIMESTAMP(3),
    "failed_rounds" INTEGER NOT NULL DEFAULT 0,
    "tls_valid_to" TIMESTAMP(3),
    "internal_notes" TEXT,
    "archived_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "digital_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_services" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "asset_id" TEXT,
    "kind" "CareServiceKind" NOT NULL,
    "name" TEXT NOT NULL,
    "provider" TEXT,
    "account_ref" TEXT,
    "plan" TEXT,
    "registered_owner" TEXT,
    "started_on" DATE,
    "expires_on" DATE,
    "term_months" INTEGER,
    "estimated_minor" BIGINT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "responsibility" "Responsibility" NOT NULL DEFAULT 'CLIENT',
    "wb_may_renew" BOOLEAN NOT NULL DEFAULT false,
    "auto_renew" "AutoRenew" NOT NULL DEFAULT 'UNKNOWN',
    "manage_url" TEXT,
    "nameservers" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "dns_provider" TEXT,
    "status" "CareServiceStatus" NOT NULL DEFAULT 'ACTIVE',
    "last_verified_on" DATE,
    "verification_source" TEXT,
    "internal_notes" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_services_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_plans" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "fee_minor" BIGINT,
    "allowance" INTEGER NOT NULL DEFAULT 4,
    "inclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "exclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_plans_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_agreements" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "plan_id" TEXT,
    "title" TEXT NOT NULL,
    "status" "CareAgreementStatus" NOT NULL DEFAULT 'DRAFT',
    "document_id" TEXT,
    "internal_notes" TEXT,
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_agreements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_coverage" (
    "agreement_id" TEXT NOT NULL,
    "asset_id" TEXT NOT NULL,

    CONSTRAINT "care_coverage_pkey" PRIMARY KEY ("agreement_id","asset_id")
);

-- CreateTable
CREATE TABLE "care_agreement_versions" (
    "id" TEXT NOT NULL,
    "agreement_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "plan_name" TEXT NOT NULL,
    "fee_minor" BIGINT NOT NULL,
    "discount_minor" BIGINT NOT NULL DEFAULT 0,
    "discount_reason" TEXT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "allowance" INTEGER NOT NULL,
    "inclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "exclusions" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "minor_definition" TEXT NOT NULL,
    "needs_acceptance" BOOLEAN NOT NULL DEFAULT true,
    "content_hash" TEXT NOT NULL,
    "accepted_at" TIMESTAMP(3),
    "accepted_by_id" TEXT,
    "accepted_by_name" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "care_agreement_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_terms" (
    "id" TEXT NOT NULL,
    "agreement_id" TEXT NOT NULL,
    "version_id" TEXT NOT NULL,
    "number" INTEGER NOT NULL,
    "starts_on" DATE NOT NULL,
    "ends_on" DATE NOT NULL,
    "status" "CareTermStatus" NOT NULL DEFAULT 'PENDING',
    "invoice_id" TEXT,
    "activated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_terms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "allowance_entries" (
    "id" TEXT NOT NULL,
    "term_id" TEXT NOT NULL,
    "kind" "AllowanceKind" NOT NULL,
    "units" INTEGER NOT NULL,
    "request_id" TEXT,
    "reason" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "allowance_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "update_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "asset_id" TEXT,
    "term_id" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "page_url" TEXT,
    "current_content" TEXT,
    "new_content" TEXT,
    "instructions" TEXT,
    "priority" "Priority" NOT NULL DEFAULT 'NORMAL',
    "status" "UpdateRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
    "classification" "UpdateClass",
    "complimentary" BOOLEAN NOT NULL DEFAULT false,
    "offer_id" TEXT,
    "submitted_by_id" TEXT,
    "submitted_by_name" TEXT,
    "completed_at" TIMESTAMP(3),
    "confirmed_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "update_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "update_request_events" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "status" "UpdateRequestStatus",
    "note" TEXT,
    "internal" BOOLEAN NOT NULL DEFAULT false,
    "author_role" TEXT NOT NULL,
    "author_id" TEXT,
    "author_name" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "update_request_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "update_request_files" (
    "request_id" TEXT NOT NULL,
    "file_id" TEXT NOT NULL,

    CONSTRAINT "update_request_files_pkey" PRIMARY KEY ("request_id","file_id")
);

-- CreateTable
CREATE TABLE "maintenance_activities" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "asset_id" TEXT,
    "term_id" TEXT,
    "request_id" TEXT,
    "performed_on" DATE NOT NULL,
    "category" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "found" TEXT,
    "action" TEXT,
    "outcome" TEXT,
    "previous_state" TEXT,
    "new_state" TEXT,
    "next_action" TEXT,
    "status" "ActivityStatus" NOT NULL DEFAULT 'DONE',
    "client_visible" BOOLEAN NOT NULL DEFAULT true,
    "evidence_file_id" TEXT,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "created_by_id" TEXT,
    "created_by_name" TEXT,
    "withdrawn_at" TIMESTAMP(3),
    "withdraw_reason" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "maintenance_activities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "health_checks" (
    "id" TEXT NOT NULL,
    "asset_id" TEXT NOT NULL,
    "checked_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "result" "CheckResult" NOT NULL,
    "http_status" INTEGER,
    "response_ms" INTEGER,
    "tls_valid_to" TIMESTAMP(3),
    "detail" TEXT,

    CONSTRAINT "health_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renewals" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "category" "RenewalCategory" NOT NULL,
    "service_id" TEXT,
    "agreement_id" TEXT,
    "due_on" DATE NOT NULL,
    "amount_minor" BIGINT,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "responsibility" "Responsibility" NOT NULL DEFAULT 'WORKS_BEYOND',
    "status" "RenewalStatus" NOT NULL DEFAULT 'UPCOMING',
    "invoice_id" TEXT,
    "last_reminded_at" TIMESTAMP(3),
    "completed_at" TIMESTAMP(3),
    "completed_by_id" TEXT,
    "new_expires_on" DATE,
    "evidence" TEXT,
    "note" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "renewals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "renewal_reminders" (
    "id" TEXT NOT NULL,
    "renewal_id" TEXT NOT NULL,
    "offset_days" INTEGER NOT NULL,
    "notified" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "renewal_reminders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "communications" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "channel" "CommChannel" NOT NULL,
    "purpose" TEXT NOT NULL,
    "renewal_id" TEXT,
    "invoice_id" TEXT,
    "request_id" TEXT,
    "to_address" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "status" "CommStatus" NOT NULL DEFAULT 'QUEUED',
    "email_id" TEXT,
    "automatic" BOOLEAN NOT NULL DEFAULT false,
    "created_by_id" TEXT,
    "confirmed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "communications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "care_reports" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "agreement_id" TEXT,
    "kind" "CareReportKind" NOT NULL,
    "period_start" DATE NOT NULL,
    "period_end" DATE NOT NULL,
    "status" "CareReportStatus" NOT NULL DEFAULT 'DRAFT',
    "summary" TEXT,
    "recommendations" TEXT,
    "data" JSONB NOT NULL,
    "document_id" TEXT,
    "published_at" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "care_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "digital_assets_client_id_kind_idx" ON "digital_assets"("client_id", "kind");

-- CreateIndex
CREATE INDEX "digital_assets_monitor_last_checked_at_idx" ON "digital_assets"("monitor", "last_checked_at");

-- CreateIndex
CREATE INDEX "care_services_client_id_kind_idx" ON "care_services"("client_id", "kind");

-- CreateIndex
CREATE INDEX "care_services_status_expires_on_idx" ON "care_services"("status", "expires_on");

-- CreateIndex
CREATE UNIQUE INDEX "care_plans_name_key" ON "care_plans"("name");

-- CreateIndex
CREATE UNIQUE INDEX "care_agreements_reference_key" ON "care_agreements"("reference");

-- CreateIndex
CREATE INDEX "care_agreements_client_id_status_idx" ON "care_agreements"("client_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "care_agreement_versions_agreement_id_number_key" ON "care_agreement_versions"("agreement_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "care_terms_invoice_id_key" ON "care_terms"("invoice_id");

-- CreateIndex
CREATE INDEX "care_terms_status_ends_on_idx" ON "care_terms"("status", "ends_on");

-- CreateIndex
CREATE UNIQUE INDEX "care_terms_agreement_id_number_key" ON "care_terms"("agreement_id", "number");

-- CreateIndex
CREATE INDEX "allowance_entries_term_id_idx" ON "allowance_entries"("term_id");

-- CreateIndex
CREATE INDEX "allowance_entries_request_id_idx" ON "allowance_entries"("request_id");

-- CreateIndex
CREATE UNIQUE INDEX "update_requests_reference_key" ON "update_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "update_requests_offer_id_key" ON "update_requests"("offer_id");

-- CreateIndex
CREATE INDEX "update_requests_client_id_status_idx" ON "update_requests"("client_id", "status");

-- CreateIndex
CREATE INDEX "update_requests_status_updated_at_idx" ON "update_requests"("status", "updated_at");

-- CreateIndex
CREATE INDEX "update_request_events_request_id_created_at_idx" ON "update_request_events"("request_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "update_request_files_file_id_key" ON "update_request_files"("file_id");

-- CreateIndex
CREATE UNIQUE INDEX "maintenance_activities_evidence_file_id_key" ON "maintenance_activities"("evidence_file_id");

-- CreateIndex
CREATE INDEX "maintenance_activities_client_id_performed_on_idx" ON "maintenance_activities"("client_id", "performed_on");

-- CreateIndex
CREATE INDEX "maintenance_activities_asset_id_performed_on_idx" ON "maintenance_activities"("asset_id", "performed_on");

-- CreateIndex
CREATE INDEX "health_checks_asset_id_checked_at_idx" ON "health_checks"("asset_id", "checked_at");

-- CreateIndex
CREATE INDEX "renewals_status_due_on_idx" ON "renewals"("status", "due_on");

-- CreateIndex
CREATE INDEX "renewals_client_id_due_on_idx" ON "renewals"("client_id", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "renewals_service_id_due_on_key" ON "renewals"("service_id", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "renewals_agreement_id_due_on_key" ON "renewals"("agreement_id", "due_on");

-- CreateIndex
CREATE UNIQUE INDEX "renewal_reminders_renewal_id_offset_days_key" ON "renewal_reminders"("renewal_id", "offset_days");

-- CreateIndex
CREATE UNIQUE INDEX "communications_email_id_key" ON "communications"("email_id");

-- CreateIndex
CREATE INDEX "communications_client_id_created_at_idx" ON "communications"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "communications_renewal_id_idx" ON "communications"("renewal_id");

-- CreateIndex
CREATE UNIQUE INDEX "care_reports_reference_key" ON "care_reports"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "care_reports_document_id_key" ON "care_reports"("document_id");

-- CreateIndex
CREATE INDEX "care_reports_client_id_period_end_idx" ON "care_reports"("client_id", "period_end");

-- AddForeignKey
ALTER TABLE "digital_assets" ADD CONSTRAINT "digital_assets_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "digital_assets" ADD CONSTRAINT "digital_assets_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_services" ADD CONSTRAINT "care_services_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_services" ADD CONSTRAINT "care_services_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "digital_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_agreements" ADD CONSTRAINT "care_agreements_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_agreements" ADD CONSTRAINT "care_agreements_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "care_plans"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_agreements" ADD CONSTRAINT "care_agreements_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_coverage" ADD CONSTRAINT "care_coverage_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "care_agreements"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_coverage" ADD CONSTRAINT "care_coverage_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "digital_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_agreement_versions" ADD CONSTRAINT "care_agreement_versions_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "care_agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_terms" ADD CONSTRAINT "care_terms_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "care_agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_terms" ADD CONSTRAINT "care_terms_version_id_fkey" FOREIGN KEY ("version_id") REFERENCES "care_agreement_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_terms" ADD CONSTRAINT "care_terms_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allowance_entries" ADD CONSTRAINT "allowance_entries_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "care_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "allowance_entries" ADD CONSTRAINT "allowance_entries_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "update_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_requests" ADD CONSTRAINT "update_requests_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_requests" ADD CONSTRAINT "update_requests_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "digital_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_requests" ADD CONSTRAINT "update_requests_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "care_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_requests" ADD CONSTRAINT "update_requests_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_request_events" ADD CONSTRAINT "update_request_events_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "update_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_request_files" ADD CONSTRAINT "update_request_files_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "update_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "update_request_files" ADD CONSTRAINT "update_request_files_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "digital_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_term_id_fkey" FOREIGN KEY ("term_id") REFERENCES "care_terms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "update_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "maintenance_activities" ADD CONSTRAINT "maintenance_activities_evidence_file_id_fkey" FOREIGN KEY ("evidence_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "health_checks" ADD CONSTRAINT "health_checks_asset_id_fkey" FOREIGN KEY ("asset_id") REFERENCES "digital_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_service_id_fkey" FOREIGN KEY ("service_id") REFERENCES "care_services"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "care_agreements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewals" ADD CONSTRAINT "renewals_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "renewal_reminders" ADD CONSTRAINT "renewal_reminders_renewal_id_fkey" FOREIGN KEY ("renewal_id") REFERENCES "renewals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_renewal_id_fkey" FOREIGN KEY ("renewal_id") REFERENCES "renewals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "update_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "communications" ADD CONSTRAINT "communications_email_id_fkey" FOREIGN KEY ("email_id") REFERENCES "email_messages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_reports" ADD CONSTRAINT "care_reports_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_reports" ADD CONSTRAINT "care_reports_agreement_id_fkey" FOREIGN KEY ("agreement_id") REFERENCES "care_agreements"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "care_reports" ADD CONSTRAINT "care_reports_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

