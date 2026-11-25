# Backend — Auth + Server Actions

Người phụ trách: Phát

## Mục tiêu

Đăng nhập + logic server của bản đồ điểm ngập. Không copy code Finance Planner — viết lại theo đề tài này.

## Tình trạng auth (24/11/2026)

Auth đã làm xong trong `frontend/` (Muse làm theo lệnh của Ân): Better Auth email + mật khẩu + plugin emailOTP cho quên mật khẩu, bảng auth trong `frontend/prisma/schema.prisma`, API route `frontend/src/app/api/auth/[...all]`. **Phát đọc lại code ở `frontend/src/lib/auth.ts`, `frontend/src/lib/auth-client.ts`, `frontend/src/lib/email.ts` để giải thích được lúc vấn đáp** và ghi phần của mình trong AI_LOG.md của nhóm (đồ án nhóm là Mức AI 4). Phần còn lại của Phát:

1. `requireUser()` — mọi Server Action và API route đều kiểm tra session, mọi query lọc theo userId.
2. Server Actions CRUD 1 — Báo cáo điểm ngập (tạo/đọc/sửa/xoá) + validate Zod phía server.
3. Server Actions CRUD 2 — Xác minh báo cáo (đúng/sai, 1 người chỉ xác minh 1 lần cho 1 báo cáo) + Zod. Model Prisma tên `ReportVerification` (xem `database/README.md` — không dùng tên `Verification` vì trùng bảng OTP của Better Auth).
4. API route trả 401 khi chưa đăng nhập.
5. Sau khi deploy: test 1 vòng đăng ký → đăng nhập → quên mật khẩu (OTP) → đăng nhập bằng mật khẩu mới.

## 5 PR gợi ý

1. Scaffold + CI (file ci.yml nằm ở root repo, không nằm trong thư mục con).
2. Better Auth + bảng auth. (đã xong trong frontend/)
3. Login/register (server) + requireUser + chặn route.
4. Server Actions CRUD 1 + Zod.
5. Server Actions CRUD 2 + API route.

## Lưu ý

- Quên mật khẩu bằng OTP đã làm xong (plugin emailOTP có sẵn của Better Auth, mã 6 số, 5 phút, sai 3 lần vô hiệu). Gửi mail qua Gmail SMTP nếu có EMAIL_USER + EMAIL_PASS, chưa có thì mã in ra console server (chỉ để test).
- Mật khẩu chỉ lưu dạng hash + salt, không bao giờ lưu mật khẩu thật.
