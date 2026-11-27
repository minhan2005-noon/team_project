-- Canh bao ngap moi gan vi tri theo doi (muc 6) + nhan anh (muc 8).
-- Chay sau database/photos.sql. Chay lai an toan (IF NOT EXISTS).
BEGIN;

CREATE TABLE IF NOT EXISTS alert_subscriptions (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  "radiusM" INTEGER NOT NULL CHECK ("radiusM" BETWEEN 100 AND 50000),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS alert_notifications (
  id TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "reportId" TEXT NOT NULL REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "readAt" TIMESTAMPTZ(3),
  UNIQUE ("userId", "reportId")
);

CREATE INDEX IF NOT EXISTS alert_subscriptions_user_idx ON alert_subscriptions ("userId");
CREATE INDEX IF NOT EXISTS alert_notifications_user_idx ON alert_notifications ("userId", "createdAt" DESC);

-- Nhan anh: muc nuoc nguoi bao tai thoi diem tai anh len (muc 8).
-- Anh tai len truoc migration nay co nhan NULL va khong co trong export labels.
ALTER TABLE report_photo ADD COLUMN IF NOT EXISTS "reportedWaterLevelCm" INTEGER CHECK ("reportedWaterLevelCm" BETWEEN 0 AND 500);
ALTER TABLE report_photo ADD COLUMN IF NOT EXISTS "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now();

COMMIT;
