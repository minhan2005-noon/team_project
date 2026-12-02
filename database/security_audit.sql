-- Áp dụng sau database/photos.sql. Mở rộng vòng đời báo cáo, bình luận hiện trường và nhật ký bảo mật.
BEGIN;

ALTER TABLE flood_report
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN IF NOT EXISTS "resolvedAt" TIMESTAMPTZ(3),
  ADD COLUMN IF NOT EXISTS "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now();

-- Trang thai bao cao (hang doi duyet, 02/12/2026): PENDING = dang cho duyet,
-- REJECTED = quan tri vien tu choi; ACTIVE / RESOLVED nhu truoc.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'flood_report_status_check' AND conrelid = 'flood_report'::regclass
  ) THEN
    ALTER TABLE flood_report DROP CONSTRAINT flood_report_status_check;
  END IF;
  ALTER TABLE flood_report
    ADD CONSTRAINT flood_report_status_check CHECK (status IN ('ACTIVE', 'RESOLVED', 'PENDING', 'REJECTED'));
END $$;

CREATE INDEX IF NOT EXISTS flood_report_status_created_idx
  ON flood_report (status, "createdAt" DESC, id DESC);

CREATE TABLE IF NOT EXISTS report_comment (
  id TEXT PRIMARY KEY,
  "reportId" TEXT NOT NULL REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  content TEXT NOT NULL CHECK (length(trim(content)) BETWEEN 1 AND 500),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS report_comment_report_created_idx
  ON report_comment ("reportId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS report_comment_user_idx
  ON report_comment ("userId");

CREATE TABLE IF NOT EXISTS audit_log (
  id TEXT PRIMARY KEY,
  "actorUserId" TEXT,
  action TEXT NOT NULL CHECK (length(trim(action)) BETWEEN 1 AND 64),
  "targetType" TEXT NOT NULL CHECK (length(trim("targetType")) BETWEEN 1 AND 64),
  "targetId" TEXT NOT NULL DEFAULT '',
  "ipAddress" TEXT NOT NULL DEFAULT '',
  "userAgent" TEXT NOT NULL DEFAULT '',
  "requestId" TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'SUCCESS' CHECK (status IN ('SUCCESS', 'BLOCKED', 'ERROR')),
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

-- The actor ID is a historical snapshot. A foreign key with SET NULL would
-- mutate immutable history during account deletion and block that deletion.
ALTER TABLE audit_log DROP CONSTRAINT IF EXISTS "audit_log_actorUserId_fkey";

CREATE INDEX IF NOT EXISTS audit_log_actor_created_idx
  ON audit_log ("actorUserId", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS audit_log_action_created_idx
  ON audit_log (action, "createdAt" DESC);
CREATE INDEX IF NOT EXISTS audit_log_created_idx
  ON audit_log ("createdAt" DESC);

CREATE OR REPLACE FUNCTION prevent_audit_log_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_log is append-only and cannot be modified or deleted';
END;
$$;

DROP TRIGGER IF EXISTS audit_log_immutable_trg ON audit_log;
CREATE TRIGGER audit_log_immutable_trg
  BEFORE UPDATE OR DELETE ON audit_log
  FOR EACH ROW
  EXECUTE FUNCTION prevent_audit_log_mutation();

COMMIT;
