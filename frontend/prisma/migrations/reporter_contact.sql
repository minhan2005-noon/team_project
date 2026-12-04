-- Ten + sdt nguoi bao + ly do tu choi (tinh nang reporter contact).
-- Chay lai duoc: moi lenh deu dung ADD COLUMN IF NOT EXISTS.
-- Chay trong Neon Console (SQL Editor) cho production, Compose tu chay
-- cho local (xem compose.yaml, dich vu migrate), va backend/test/api.test.js
-- tu chay cho kiem thu. Sau khi chay SQL: `npx prisma generate` trong
-- frontend/ (schema Prisma da co san 3 cot nay).
-- Luu y: sdt khong hop le thi backend tu dong tu choi bao cao
-- (REJECTED, rejectReason = 'Số điện thoại không hợp lệ') va luu nguyen
-- van sdt da go de quan tri vien doi chieu; sdt hop le luu dang chuan hoa
-- (vd: '+84 901 234 567' -> '0901234567').

ALTER TABLE flood_report ADD COLUMN IF NOT EXISTS "reporterName" TEXT;
ALTER TABLE flood_report ADD COLUMN IF NOT EXISTS "reporterPhone" TEXT;
ALTER TABLE flood_report ADD COLUMN IF NOT EXISTS "rejectReason" TEXT;
