-- CreateEnum
CREATE TYPE "SignatureRequestStatus" AS ENUM ('PENDING', 'COMPLETED', 'DECLINED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SignatoryKind" AS ENUM ('CLIENT', 'WORKS_BEYOND');

-- CreateEnum
CREATE TYPE "SignatoryStatus" AS ENUM ('PENDING', 'SIGNED', 'DECLINED');

-- CreateEnum
CREATE TYPE "SignatureMethod" AS ENUM ('TYPED', 'DRAWN', 'UPLOADED');

-- CreateEnum
CREATE TYPE "SignedPdfStatus" AS ENUM ('WAITING', 'RENDERING', 'READY', 'FAILED');

-- CreateTable
CREATE TABLE "signature_requests" (
    "id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "document_id" TEXT NOT NULL,
    "document_version_id" TEXT NOT NULL,
    "document_sha256" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "status" "SignatureRequestStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "require_email_code" BOOLEAN NOT NULL DEFAULT true,
    "ask_effective_date" BOOLEAN NOT NULL DEFAULT false,
    "due_date" DATE,
    "verification_code" TEXT NOT NULL,
    "pdf_status" "SignedPdfStatus" NOT NULL DEFAULT 'WAITING',
    "pdf_error" TEXT,
    "signed_file_id" TEXT,
    "signed_sha256" TEXT,
    "completed_at" TIMESTAMP(3),
    "cancelled_at" TIMESTAMP(3),
    "cancel_reason" TEXT,
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "signature_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signatories" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "kind" "SignatoryKind" NOT NULL,
    "contact_id" TEXT,
    "user_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "designation" TEXT,
    "status" "SignatoryStatus" NOT NULL DEFAULT 'PENDING',
    "decline_reason" TEXT,
    "viewed_at" TIMESTAMP(3),
    "responded_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signatories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signing_challenges" (
    "id" TEXT NOT NULL,
    "signatory_id" TEXT NOT NULL,
    "code_hash" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "used_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "signing_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "signature_records" (
    "id" TEXT NOT NULL,
    "signatory_id" TEXT NOT NULL,
    "method" "SignatureMethod" NOT NULL,
    "legal_name" TEXT NOT NULL,
    "designation" TEXT,
    "typed_style" TEXT,
    "strokes" JSONB,
    "image_file_id" TEXT,
    "consent_text" TEXT NOT NULL,
    "consent_version" TEXT NOT NULL,
    "effective_date" DATE,
    "signed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "email_verified_at" TIMESTAMP(3),
    "verified_email" TEXT NOT NULL,
    "document_sha256" TEXT NOT NULL,
    "ip" TEXT,
    "user_agent" TEXT,

    CONSTRAINT "signature_records_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_reference_key" ON "signature_requests"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_verification_code_key" ON "signature_requests"("verification_code");

-- CreateIndex
CREATE UNIQUE INDEX "signature_requests_signed_file_id_key" ON "signature_requests"("signed_file_id");

-- CreateIndex
CREATE INDEX "signature_requests_client_id_created_at_idx" ON "signature_requests"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "signature_requests_document_id_idx" ON "signature_requests"("document_id");

-- CreateIndex
CREATE INDEX "signatories_user_id_status_idx" ON "signatories"("user_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "signatories_request_id_user_id_key" ON "signatories"("request_id", "user_id");

-- CreateIndex
CREATE INDEX "signing_challenges_signatory_id_created_at_idx" ON "signing_challenges"("signatory_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "signature_records_signatory_id_key" ON "signature_records"("signatory_id");

-- CreateIndex
CREATE UNIQUE INDEX "signature_records_image_file_id_key" ON "signature_records"("image_file_id");

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_document_version_id_fkey" FOREIGN KEY ("document_version_id") REFERENCES "document_versions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_requests" ADD CONSTRAINT "signature_requests_signed_file_id_fkey" FOREIGN KEY ("signed_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatories" ADD CONSTRAINT "signatories_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "signature_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatories" ADD CONSTRAINT "signatories_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "client_contacts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signatories" ADD CONSTRAINT "signatories_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signing_challenges" ADD CONSTRAINT "signing_challenges_signatory_id_fkey" FOREIGN KEY ("signatory_id") REFERENCES "signatories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_signatory_id_fkey" FOREIGN KEY ("signatory_id") REFERENCES "signatories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "signature_records" ADD CONSTRAINT "signature_records_image_file_id_fkey" FOREIGN KEY ("image_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
