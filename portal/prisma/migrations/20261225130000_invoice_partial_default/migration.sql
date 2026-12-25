-- Part payments are opt in per invoice.
ALTER TABLE "invoices" ALTER COLUMN "allow_partial" SET DEFAULT false;
