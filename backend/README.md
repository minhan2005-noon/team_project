# Backend — Auth + Server Actions

Người phụ trách: _(điền tên)_

## Mục tiêu

Đăng nhập + logic server của bản đồ điểm ngập. Không copy code Finance Planner — viết lại theo đề tài này.

## Việc phải làm cho M2

1. Better Auth email + mật khẩu (bảng User, Session, Account, Verification sinh bằng lệnh generate, không viết tay).
2. `requireUser()` — mọi Server Action và API route đều kiểm tra session, mọi query lọc theo userId.
3. Server Actions CRUD 1 — Báo cáo điểm ngập (tạo/đọc/sửa/xoá) + validate Zod phía server.
4. Server Actions CRUD 2 — Xác minh báo cáo (đúng/sai, 1 người chỉ xác minh 1 lần cho 1 báo cáo) + Zod.
5. API route trả 401 khi chưa đăng nhập.

## 5 PR gợi ý

1. Scaffold + CI (file ci.yml nằm ở root repo, không nằm trong thư mục con).
2. Better Auth + bảng auth.
3. Login/register (server) + requireUser + chặn route.
4. Server Actions CRUD 1 + Zod.
5. Server Actions CRUD 2 + API route.

## Lưu ý

- Quên mật khẩu bằng OTP là phần stretch, làm sau khi xong auth + 2 CRUD + deploy thử (dùng plugin emailOTP có sẵn của Better Auth, không tự làm bảng OTP riêng).
- Mật khẩu chỉ lưu dạng hash + salt, không bao giờ lưu mật khẩu thật.
