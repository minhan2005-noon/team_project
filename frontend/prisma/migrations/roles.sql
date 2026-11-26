-- Vai trò người dùng (M2): MEMBER là thành viên mặc định, ADMIN là quản trị viên.
-- Chạy được nhiều lần: kiểu Role chỉ tạo khi chưa có, cột role chỉ thêm khi chưa có.
-- Dùng cùng thứ tự trong Neon SQL Editor, sau frontend/prisma/migrations/auth.sql.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'Role') THEN
    CREATE TYPE "Role" AS ENUM ('MEMBER', 'ADMIN');
  END IF;
END $$;

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "role" "Role" NOT NULL DEFAULT 'MEMBER';

-- Gán quyền quản trị cho một tài khoản (chạy thủ công, thay email thật):
-- UPDATE "user" SET "role" = 'ADMIN' WHERE email = 'email-quan-tri-vien@example.com';
