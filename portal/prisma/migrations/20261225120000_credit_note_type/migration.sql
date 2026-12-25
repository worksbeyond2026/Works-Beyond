-- Credit notes are their own document type.
ALTER TYPE "DocumentType" ADD VALUE IF NOT EXISTS 'CREDIT_NOTE' AFTER 'PAYMENT_RECEIPT';
