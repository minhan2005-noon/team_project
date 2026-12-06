-- Áp dụng sau frontend/prisma/migrations/auth.sql.
BEGIN;

DO $$
BEGIN
  CREATE TYPE "Verdict" AS ENUM ('DUNG', 'SAI');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS flood_report (
  id TEXT PRIMARY KEY,
  -- Bao cao an danh luu userId NULL (ban do cong khai 02/12/2026); chi
  -- bao cao cua tai khoan dang nhap moi co userId. Khop voi migration
  -- frontend/prisma/migrations/public_reports_admin.sql tren Neon.
  "userId" TEXT REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  -- Bao nhanh 05/12/2026: dia chi duoc phep rong (0..300 ky tu) — bao cao
  -- chi co toa do thi luu "" va hien toa do, khong bia ten duong. DB cu
  -- (Neon production) chay migration quick_report_address.sql de doi CHECK.
  address TEXT NOT NULL CHECK (length(trim(address)) BETWEEN 0 AND 300),
  "waterLevelCm" INTEGER NOT NULL CHECK ("waterLevelCm" BETWEEN 0 AND 500),
  "photoUrl" TEXT NOT NULL DEFAULT '' CHECK (length("photoUrl") <= 2048),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 2000),
  -- Ten nguoi bao tu nhap (tuy chon, hien cong khai); sdt (tuy chon, chi
  -- admin thay); ly do tu choi khi bao cao bi tu choi. Khop voi migration
  -- frontend/prisma/migrations/reporter_contact.sql tren Neon.
  "reporterName" TEXT,
  "reporterPhone" TEXT,
  "rejectReason" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS report_verification (
  "reportId" TEXT NOT NULL REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  verdict "Verdict" NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  PRIMARY KEY ("reportId", "userId")
);

-- Xac nhan tai cho 05/12/2026: nguoi dung phai dung gan diem ngap
-- (<= 200 m, server tu tinh khoang cach) moi xac nhan duoc. An danh:
-- chi luu hash SHA-256 cua IP (khong luu IP that, khong luu toa do
-- nguoi xac nhan), 1 IP chi xac nhan 1 lan cho moi loai (CONFIRM /
-- CLEARED) tren moi bao cao. Khop voi migration
-- frontend/prisma/migrations/onsite_confirmation.sql tren Neon.
-- A4 06/12/2026: 2 cot latitude/longitude da bo khoi bang (xem migration
-- onsite_confirmation_drop_coordinates.sql); toa do trong request chi
-- dung 1 lan de tinh khoang cach roi bo, khong luu vao DB.
CREATE TABLE IF NOT EXISTS onsite_confirmation (
  id TEXT PRIMARY KEY,
  "reportId" TEXT NOT NULL REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "ipHash" TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('CONFIRM', 'CLEARED')),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  UNIQUE ("reportId", "ipHash", verdict)
);

CREATE INDEX IF NOT EXISTS onsite_confirmation_report_idx ON onsite_confirmation ("reportId");

CREATE INDEX IF NOT EXISTS flood_report_created_id_idx ON flood_report ("createdAt", id);
CREATE INDEX IF NOT EXISTS flood_report_location_idx ON flood_report (latitude, longitude);
CREATE INDEX IF NOT EXISTS flood_report_user_idx ON flood_report ("userId");
CREATE INDEX IF NOT EXISTS report_verification_user_idx ON report_verification ("userId");

COMMIT;
