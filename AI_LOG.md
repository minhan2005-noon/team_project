# AI Usage Log — Quân (#3 - Database)

> Nhật ký sử dụng AI trong quá trình làm đồ án nhóm PHY10615.
> Mức AI: **4 (AI toàn phần có kiểm soát)**.

## Tổng quan

| Ngày | Công cụ AI | Phần việc | Kết quả |
|------|-----------|-----------|---------|
| 2026-11-25 | Google Antigravity (Gemini) | Phân tích đề bài PHY10615, thiết kế schema Prisma 7 | Đã áp dụng có chỉnh sửa |
| 2026-11-25 | Google Antigravity (Teamwork) | Tạo schema, migration, seed, unit tests (M1–M5) | Đã áp dụng có kiểm tra |

## Chi tiết từng phiên

### Phiên 1 — Phân tích đề bài & Thiết kế schema (25/11/2026, 09:14–10:18)

**Prompt tóm tắt:** Phân tích yêu cầu đề bài PHY10615 phần B, thiết kế database schema cho đề tài "Bản đồ điểm ngập do người dân báo".

**AI đề xuất:**
- 4 model nghiệp vụ: `FloodReport`, `ReportVerification`, `WatchedArea`, `ModerationLog`.
- Cảnh báo trùng tên `Verification` với Better Auth → đổi thành `ReportVerification`.
- Lộ trình 5 PR để đủ KPI ≥ 5 PR merge.

**Quyết định của nhóm:**
- Chấp nhận đổi tên `Verification` → `ReportVerification`.
- M2 chỉ làm 2 model nghiệp vụ trước (`FloodReport`, `ReportVerification`), bổ sung thêm 2 model ở milestone sau.
- Chốt cấu trúc: schema ở `database/prisma/`, output Prisma Client ở `frontend/src/lib/generated/prisma/`.

### Phiên 2 — Teamwork tự động triển khai M1–M4 (25/11/2026, 10:37–15:06)

**Prompt tóm tắt:** Hoàn thành toàn bộ phần Database: schema Prisma 7, migration SQL offline, seed Quận 6, unit tests Vitest 5.

**AI thực hiện:**
- M1 (`feat/db-schema` @ `62c0043`): Tạo `schema.prisma`, `package.json`, `prisma.config.ts`, `db.ts`, sinh Prisma Client.
- M2 (`feat/db-migration` @ `a3ca7cd`): Sinh migration SQL offline `0001_init`, tạo `RUNBOOK_NEON.md`.
- M3 (`feat/db-seed` @ `e99a9e6`): Script seed idempotent (upsert) cho Quận 6, Zod 4 validators.
- M4 (`feat/db-indexes-tests` @ `e31be39`): 23/23 Vitest 5 unit tests pass offline.

**Kiểm tra của sinh viên:**
- Đã xác nhận schema đúng cú pháp Prisma 7 (enum 1 dòng/giá trị, generator `prisma-client` có `output`).
- Đã xác nhận migration SQL có `ON DELETE CASCADE`, `UNIQUE(reportId, userId)`, `CREATE INDEX`.
- Đã xác nhận seed script chạy `--dry-run` không cần DATABASE_URL.
- Đã xác nhận 23/23 tests pass với `npx vitest run`.

### Ví dụ AI làm sai & cách phát hiện

**Vấn đề:** AI ban đầu đề xuất dùng `Verification` cho bảng xác minh điểm ngập, trùng tên với bảng `Verification` của Better Auth 1.7.

**Cách phát hiện:** Sinh viên đọc tài liệu Better Auth 1.7 và đề bài mục A.6/C.3, nhận ra lệnh `npx auth@latest generate` sẽ sinh bảng `Verification` cho token xác thực email/OAuth → sẽ bị conflict nếu trùng tên.

**Cách xử lý:** Đổi tên thành `ReportVerification` trong schema và toàn bộ code liên quan.

## Danh sách gói npm đã cài (kèm lý do)

| Gói | Phiên bản | Lý do |
|-----|-----------|-------|
| `prisma` | 7.10.1 | CLI Prisma ORM 7 (bắt buộc theo đề bài) |
| `@prisma/client` | 7.10.1 | Prisma Client runtime (bắt buộc) |
| `@prisma/adapter-pg` | 7.10.1 | Adapter kết nối PostgreSQL qua `pg` pool (bắt buộc theo C.3) |
| `pg` | ^8.16.0 | Driver PostgreSQL cho Node.js |
| `dotenv` | ^16.5.0 | Load biến môi trường từ `.env` |
| `zod` | ^4.6.7 | Validate dữ liệu (bắt buộc Zod 4 theo đề bài) |
| `vitest` | ^5.1.1 | Framework kiểm thử (bắt buộc Vitest 5 theo đề bài) |
| `typescript` | ^5.8.3 | TypeScript compiler |
| `tsx` | ^4.19.4 | Chạy file TypeScript trực tiếp (seed script) |
