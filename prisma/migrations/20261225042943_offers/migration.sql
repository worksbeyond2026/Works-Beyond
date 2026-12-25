-- CreateEnum
CREATE TYPE "OfferKind" AS ENUM ('PROPOSAL', 'QUOTATION');

-- CreateEnum
CREATE TYPE "OfferStatus" AS ENUM ('DRAFT', 'SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "OfferVersionStatus" AS ENUM ('SENT', 'VIEWED', 'ACCEPTED', 'REJECTED', 'EXPIRED', 'SUPERSEDED', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "TaxMode" AS ENUM ('NONE', 'GST_INTRA', 'GST_INTER');

-- CreateTable
CREATE TABLE "business_profile" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "legal_name" TEXT,
    "gstin" TEXT,
    "state" TEXT,
    "tax_registered" BOOLEAN NOT NULL DEFAULT false,
    "default_tax_rate_bps" INTEGER,
    "offer_validity_days" INTEGER NOT NULL DEFAULT 30,
    "default_terms" TEXT,
    "default_payment_terms" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "business_profile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offers" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "kind" "OfferKind" NOT NULL,
    "client_id" TEXT NOT NULL,
    "project_id" TEXT,
    "status" "OfferStatus" NOT NULL DEFAULT 'DRAFT',
    "title" TEXT NOT NULL,
    "sections" JSONB NOT NULL DEFAULT '{}',
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "discount_minor" BIGINT NOT NULL DEFAULT 0,
    "tax_mode" "TaxMode" NOT NULL DEFAULT 'NONE',
    "tax_rate_bps" INTEGER NOT NULL DEFAULT 0,
    "valid_until" DATE NOT NULL,
    "payment_schedule" JSONB NOT NULL DEFAULT '[]',
    "terms" TEXT,
    "payment_terms" TEXT,
    "internal_notes" TEXT,
    "draft_changed" BOOLEAN NOT NULL DEFAULT true,
    "sent_version" INTEGER,
    "accepted_version_id" TEXT,
    "document_id" TEXT,
    "converted_at" TIMESTAMP(3),
    "parent_offer_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_items" (
    "id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "service_id" TEXT,
    "package_id" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "quantity_milli" INTEGER NOT NULL DEFAULT 1000,
    "unit_minor" BIGINT NOT NULL,
    "discount_bps" INTEGER NOT NULL DEFAULT 0,
    "billing_type" "BillingType" NOT NULL DEFAULT 'ONE_TIME',
    "optional" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "offer_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_versions" (
    "id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "status" "OfferVersionStatus" NOT NULL DEFAULT 'SENT',
    "snapshot" JSONB NOT NULL,
    "content_hash" TEXT NOT NULL,
    "one_time_total_minor" BIGINT NOT NULL,
    "monthly_total_minor" BIGINT NOT NULL DEFAULT 0,
    "valid_until" DATE NOT NULL,
    "document_version_id" TEXT,
    "sent_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_by_id" TEXT,
    "viewed_at" TIMESTAMP(3),
    "responded_at" TIMESTAMP(3),
    "responded_by_id" TEXT,
    "response" JSONB,

    CONSTRAINT "offer_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_feedback" (
    "id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "version" INTEGER,
    "author_id" TEXT,
    "author_name" TEXT NOT NULL,
    "from_client" BOOLEAN NOT NULL,
    "body" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "offer_feedback_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offer_templates" (
    "id" TEXT NOT NULL,
    "kind" "OfferKind" NOT NULL,
    "name" TEXT NOT NULL,
    "sections" JSONB NOT NULL DEFAULT '{}',
    "items" JSONB NOT NULL DEFAULT '[]',
    "terms" TEXT,
    "payment_terms" TEXT,
    "payment_schedule" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "offer_templates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "offers_reference_key" ON "offers"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "offers_accepted_version_id_key" ON "offers"("accepted_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "offers_document_id_key" ON "offers"("document_id");

-- CreateIndex
CREATE INDEX "offers_client_id_created_at_idx" ON "offers"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "offers_kind_status_idx" ON "offers"("kind", "status");

-- CreateIndex
CREATE INDEX "offer_items_offer_id_sort_order_idx" ON "offer_items"("offer_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "offer_versions_document_version_id_key" ON "offer_versions"("document_version_id");

-- CreateIndex
CREATE UNIQUE INDEX "offer_versions_offer_id_version_key" ON "offer_versions"("offer_id", "version");

-- CreateIndex
CREATE INDEX "offer_feedback_offer_id_created_at_idx" ON "offer_feedback"("offer_id", "created_at");

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_project_id_fkey" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_accepted_version_id_fkey" FOREIGN KEY ("accepted_version_id") REFERENCES "offer_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offers" ADD CONSTRAINT "offers_parent_offer_id_fkey" FOREIGN KEY ("parent_offer_id") REFERENCES "offers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_items" ADD CONSTRAINT "offer_items_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_versions" ADD CONSTRAINT "offer_versions_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_versions" ADD CONSTRAINT "offer_versions_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offer_feedback" ADD CONSTRAINT "offer_feedback_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "offers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
