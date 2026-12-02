-- Báo cáo công khai + đăng nhập chỉ dành cho quản trị
-- (nhánh feature/cong-khai-ban-do-admin).
-- Chạy file này trong Neon Console (SQL Editor) vì máy local bị chặn cổng 5432.
-- Chạy lại được: mỗi lệnh đều kiểm tra trước khi đổi.
-- Sau khi chạy SQL: vào thư mục frontend/ chạy `npx prisma generate`.

-- 1. Báo cáo ẩn danh: cho phép flood_report.userId NULL
--    (người dân báo ngập không cần đăng nhập, tên hiện là "Người dân").
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_name = 'flood_report' AND column_name = 'userId' AND is_nullable = 'NO'
  ) THEN
    ALTER TABLE "flood_report" ALTER COLUMN "userId" DROP NOT NULL;
  END IF;
END $$;

-- 2. Plugin admin của Better Auth cần các cột này trên bảng user/session.
--    Thiếu cột thì đăng nhập sẽ lỗi vì adapter đọc các cột này mỗi lần tạo phiên.
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "banned" BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "banReason" TEXT;
ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "banExpires" TIMESTAMPTZ;
ALTER TABLE "session" ADD COLUMN IF NOT EXISTS "impersonatedBy" TEXT;
