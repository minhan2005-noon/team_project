-- Xac nhan tai cho 05/12/2026: nguoi dung phai dung gan diem ngap
-- (<= 200 m, server tu tinh khoang cach) moi xac nhan duoc. An danh:
-- chi luu hash SHA-256 cua IP (khong luu IP that, khong luu toa do
-- nguoi xac nhan), 1 IP chi xac nhan 1 lan cho moi loai (CONFIRM /
-- CLEARED) tren moi bao cao. Chay lai duoc (IF NOT EXISTS).
-- Sau khi merge: chay file nay tren Neon production truoc khi user test
-- xac nhan tai cho tren app/web — neu khong chay, API se loi vi thieu bang.
CREATE TABLE IF NOT EXISTS onsite_confirmation (
  id TEXT PRIMARY KEY,
  "reportId" TEXT NOT NULL REFERENCES flood_report(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "ipHash" TEXT NOT NULL,
  verdict TEXT NOT NULL CHECK (verdict IN ('CONFIRM', 'CLEARED')),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  UNIQUE ("reportId", "ipHash", verdict)
);

CREATE INDEX IF NOT EXISTS onsite_confirmation_report_idx ON onsite_confirmation ("reportId");
