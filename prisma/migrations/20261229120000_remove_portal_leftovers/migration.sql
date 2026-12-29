-- The client portal is gone: clients use secure links and never sign in.
-- Remove leftover client login accounts (their sessions, sign-in records and
-- notifications cascade). Signatories keep a guard: a client login that ever
-- signed anything is kept, so no signing record loses its signer.
DELETE FROM "users" u
WHERE u."role" = 'CLIENT'
  AND NOT EXISTS (SELECT 1 FROM "signatories" s WHERE s."user_id" = u."id");

-- DropForeignKey
ALTER TABLE "client_contacts" DROP CONSTRAINT "client_contacts_user_id_fkey";

-- DropForeignKey
ALTER TABLE "client_invitations" DROP CONSTRAINT "client_invitations_contact_id_fkey";

-- DropForeignKey
ALTER TABLE "update_request_files" DROP CONSTRAINT "update_request_files_file_id_fkey";

-- DropForeignKey
ALTER TABLE "update_request_files" DROP CONSTRAINT "update_request_files_request_id_fkey";

-- DropIndex
DROP INDEX "client_contacts_user_id_key";

-- AlterTable
ALTER TABLE "client_contacts" DROP COLUMN "activated_at",
DROP COLUMN "user_id";

-- DropTable
DROP TABLE "client_invitations";

-- DropTable
DROP TABLE "update_request_files";

