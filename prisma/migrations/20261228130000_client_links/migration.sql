-- CreateEnum
CREATE TYPE "ClientLinkPurpose" AS ENUM ('FILE', 'ONBOARDING', 'OFFER', 'SIGNATURE', 'INVOICE', 'DELIVERABLE', 'CHANGE');

-- CreateTable
CREATE TABLE "client_links" (
    "id" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "contact_id" TEXT,
    "purpose" "ClientLinkPurpose" NOT NULL,
    "target_id" TEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "first_opened_at" TIMESTAMP(3),
    "last_opened_at" TIMESTAMP(3),
    "open_count" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMP(3),
    "emailed_at" TIMESTAMP(3),
    "whatsapp_opened_at" TIMESTAMP(3),
    "created_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "client_links_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_links_token_hash_key" ON "client_links"("token_hash");

-- CreateIndex
CREATE INDEX "client_links_client_id_created_at_idx" ON "client_links"("client_id", "created_at");

-- CreateIndex
CREATE INDEX "client_links_purpose_target_id_idx" ON "client_links"("purpose", "target_id");

-- AddForeignKey
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_client_id_fkey" FOREIGN KEY ("client_id") REFERENCES "clients"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "client_links" ADD CONSTRAINT "client_links_contact_id_fkey" FOREIGN KEY ("contact_id") REFERENCES "client_contacts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

