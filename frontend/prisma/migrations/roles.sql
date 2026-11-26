-- Vai trò người dùng (M2): MEMBER là thành viên mặc định, ADMIN là quản trị viên.
-- Chạy được nhiều lần: kiểu Role chỉ tạo khi chưa có, cột role chỉ thêm khi chưa có.
-- Dùng cùng thứ tự trong Neon SQL Editor, sau frontend/prisma/migrations/auth.sql.
-- LƯU Ý (sửa 27/11/2026): kiểm tra bằng to_regtype('"Role"') thay vì tra pg_type.
-- pg_type thấy kiểu ở MỌI schema, còn tham chiếu "Role" chỉ thấy trong search_path
-- hiện tại — nên khi CI chạy migrate của compose (tạo public.Role) trước rồi test
-- mới chạy file này trong schema test_xxx, bản cũ bỏ qua CREATE TYPE rồi ALTER
-- TABLE lỗi "type Role does not exist" (CI PR #5/#6). to_regtype chỉ thấy kiểu
-- trong search_path nên luôn tạo đúng schema đang dùng.
-- Phải viết '"Role"' (nháy kép BÊN TRONG chuỗi): to_regtype('Role') không dấu
-- nháy kép sẽ gập thành chữ thường 'role' và KHÔNG thấy kiểu "Role" đã có,
-- rồi CREATE TYPE lỗi "already exists" (đã kiểm chứng trên Neon 27/11).

DO $$
BEGIN
  IF to_regtype('"Role"') IS NULL THEN
    CREATE TYPE "Role" AS ENUM ('MEMBER', 'ADMIN');
  END IF;
END $$;

ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "role" "Role" NOT NULL DEFAULT 'MEMBER';

-- Gán quyền quản trị cho một tài khoản (chạy thủ công, thay email thật):
-- UPDATE "user" SET "role" = 'ADMIN' WHERE email = 'email-quan-tri-vien@example.com';
