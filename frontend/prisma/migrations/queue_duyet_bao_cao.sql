-- Hàng đợi duyệt báo cáo (nhánh feature/cong-khai-ban-do-admin, 02/12/2026).
-- Báo cáo mới vào trạng thái "chờ duyệt" (PENDING); quản trị viên duyệt
-- (PENDING -> ACTIVE) hoặc từ chối (REJECTED) ở trang /admin.
-- Chạy file này trong Neon Console (SQL Editor) vì máy local bị chặn cổng 5432.
-- Chạy lại được: xóa ràng buộc cũ (nếu có) rồi thêm lại ràng buộc mới.
-- Sau khi chạy SQL: vào thư mục frontend/ chạy `npx prisma generate`.
-- Không cần đổi schema Prisma: cột status đã là String, giá trị mặc định vẫn
-- là "ACTIVE" cho dữ liệu cũ; 3 điểm mẫu vẫn là ACTIVE.
-- Chạy TRƯỚC khi deploy bản mới lên production (nếu không, báo cáo mới gửi
-- lên sẽ lỗi vì ràng buộc cũ chỉ cho ACTIVE / RESOLVED).

DO $$
DECLARE r record;
BEGIN
  -- Xóa mọi ràng buộc CHECK nào đang giới hạn cột status (tên thường gặp:
  -- flood_report_status_check) để không phụ thuộc vào tên ràng buộc cũ.
  FOR r IN
    SELECT conname FROM pg_constraint
     WHERE conrelid = 'flood_report'::regclass AND contype = 'c'
       AND pg_get_constraintdef(oid) ILIKE '%status%'
  LOOP
    EXECUTE 'ALTER TABLE "flood_report" DROP CONSTRAINT ' || quote_ident(r.conname);
  END LOOP;
  ALTER TABLE flood_report
    ADD CONSTRAINT flood_report_status_check CHECK (status IN ('ACTIVE', 'RESOLVED', 'PENDING', 'REJECTED'));
END $$;
