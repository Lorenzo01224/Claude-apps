-- Migrazione 003: segna i movimenti la cui classificazione va controllata.

ALTER TABLE transactions ADD COLUMN needs_review INTEGER NOT NULL DEFAULT 0
    CHECK (needs_review IN (0,1));
