-- Welcome messages, and messages the owner records from WhatsApp (shown as such, never as typed by the client here).
-- AlterTable
ALTER TABLE "clients" ADD COLUMN     "welcomed_at" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "support_messages" ADD COLUMN     "via" TEXT;

-- AlterTable
ALTER TABLE "update_request_events" ADD COLUMN     "via" TEXT;

-- AlterTable
ALTER TABLE "update_requests" ADD COLUMN     "via" TEXT;

