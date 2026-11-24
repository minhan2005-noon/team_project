# Database — Schema + Migration + Seed

Người phụ trách: _(điền tên)_

## Schema đề xuất (Prisma, PostgreSQL Neon)

- **User** — bảng auth do Better Auth sinh (id, name, email, ...).
- **FloodReport** — id, userId, latitude (Float), longitude (Float), address (String?), waterLevelCm (Int, mức nước ước lượng theo cm), photoUrl (String?), description (String?), createdAt. Quan hệ user onDelete Cascade.
- **Verification** — id, reportId, userId, verdict (enum ĐÚNG/SAI), createdAt. `@@unique([reportId, userId])` — 1 người chỉ xác minh 1 lần cho 1 báo cáo. Quan hệ report + user onDelete Cascade.

## Việc phải làm cho M2

1. Viết schema (file `prisma/schema.prisma` trong folder này).
2. Migration lên Neon (dùng SQL trực tiếp trong Neon Console nếu mạng chặn cổng 5432).
3. Seed dữ liệu mẫu: vài điểm ngập ở Quận 6 (đường Hậu Giang, Minh Phụng, Phạm Đình Hổ...) để test bản đồ.
4. Index theo vị trí + thời gian để bản đồ load nhanh.
5. Kiểm tra dữ liệu đúng userId, xoá user thì xoá luôn báo cáo + xác minh của user đó (Cascade).

## 5 PR gợi ý

1. Schema (User + FloodReport + Verification).
2. Migration lên Neon.
3. Seed điểm ngập mẫu Quận 6.
4. Index + kiểm tra query.
5. Sửa lỗi schema sau khi test với backend.
