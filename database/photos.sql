-- Run after do.sql. Photos live and expire with their flood report.
BEGIN;

CREATE TABLE IF NOT EXISTS report_photo (
  "reportId" TEXT PRIMARY KEY REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  data BYTEA NOT NULL CHECK (octet_length(data) BETWEEN 1 AND 2097152),
  mime TEXT NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
  hash TEXT NOT NULL CHECK (hash ~ '^[0-9a-f]{64}$')
);

ALTER TABLE report_photo
  ADD COLUMN IF NOT EXISTS "sanitizationVersion" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS "sanitizedHash" TEXT;

CREATE INDEX IF NOT EXISTS report_photo_hash_idx ON report_photo (hash);

COMMIT;
