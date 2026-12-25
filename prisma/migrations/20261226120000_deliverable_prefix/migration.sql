-- Documents already use WB-D-; deliverables get their own prefix so references never look alike.
ALTER TABLE deliverables DROP CONSTRAINT deliverables_reference;
ALTER TABLE deliverables ADD CONSTRAINT deliverables_reference CHECK (reference ~ '^WB-DL-[0-9]{4,}$');
