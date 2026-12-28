-- Client signers sign by link and need no account; Works Beyond countersigners keep theirs.
ALTER TABLE "signatories" ALTER COLUMN "user_id" DROP NOT NULL;
