-- DropIndex
DROP INDEX "renewal_reminders_renewal_id_offset_days_key";

-- AlterTable
ALTER TABLE "renewal_reminders" ADD COLUMN     "audience" TEXT NOT NULL DEFAULT 'admin';

-- CreateIndex
CREATE UNIQUE INDEX "renewal_reminders_renewal_id_audience_offset_days_key" ON "renewal_reminders"("renewal_id", "audience", "offset_days");

