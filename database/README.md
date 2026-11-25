# Database — Schema + Migration + Seed

Người phụ trách: Quân

## Schema đề xuất (Prisma, PostgreSQL Neon)

- **User** — bảng auth do Better Auth sinh (id, name, email, ...). Đã có trong `frontend/prisma/schema.prisma` (4 bảng user/session/account/verification) + file SQL `frontend/prisma/migrations/auth.sql`.
- **FloodReport** — id, userId, latitude (Float), longitude (Float), address (String?), waterLevelCm (Int, mức nước ước lượng theo cm), photoUrl (String?), description (String?), createdAt. Quan hệ user onDelete Cascade.
- **ReportVerification** — id, reportId, userId, verdict (enum Verdict: DUNG / SAI), createdAt. `@@unique([reportId, userId])` — 1 người chỉ xác minh 1 lần cho 1 báo cáo. Quan hệ report + user onDelete Cascade.

> Đổi tên bắt buộc: model xác minh báo cáo phải tên là `ReportVerification` (map sang bảng `report_verification`), KHÔNG dùng tên `Verification` vì Better Auth đã có bảng `verification` để lưu mã OTP — trùng tên sẽ lỗi schema. Tương tự, enum verdict viết là `DUNG` / `SAI` (không dấu), không viết `ĐÚNG` / `SAI` vì Prisma không cho ký tự có dấu trong tên enum.

## Việc phải làm cho M2

1. Thêm model FloodReport + ReportVerification vào `frontend/prisma/schema.prisma` (chung 1 schema với bảng auth, đừng tạo schema riêng).
2. Migration lên Neon: viết file SQL tạo 2 bảng mới (giống `frontend/prisma/migrations/auth.sql`) rồi chạy trong Neon Console (mạng Mac chặn cổng 5432 nên không chạy `prisma migrate` từ local).
3. Seed dữ liệu mẫu: vài điểm ngập ở Quận 6 (đường Hậu Giang, Minh Phụng, Phạm Đình Hổ...) để test bản đồ.
4. Index theo vị trí + thời gian để bản đồ load nhanh.
5. Kiểm tra dữ liệu đúng userId, xoá user thì xoá luôn báo cáo + xác minh của user đó (Cascade).

## 5 PR gợi ý

1. Schema (FloodReport + ReportVerification — thêm vào schema đã có bảng auth).
2. Migration lên Neon.
3. Seed điểm ngập mẫu Quận 6.
4. Index + kiểm tra query.
5. Sửa lỗi schema sau khi test với backend.
