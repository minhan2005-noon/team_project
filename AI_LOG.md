# Nhật ký sử dụng AI

## Phát Nguyễn — Backend — 26/11/2026

| Nhánh | Phạm vi |
| --- | --- |
| `feature/Phat-Nguyen/report-status` | Quyền đánh dấu nước rút và mở lại cảnh báo, cập nhật lặp, nhật ký và hiển thị nút theo quyền do API trả về |
| `feature/Phat-Nguyen/field-comments` | Sửa cập nhật hiện trường theo quyền tác giả, phân trang theo thời điểm và ID, nối các thao tác vào giao diện |
| `feature/Phat-Nguyen/report-workflow` | Nhánh tổng hợp hai phần |

Codex hỗ trợ đọc luồng Next.js → Node.js → PostgreSQL, đề xuất phạm vi, viết mã, cập nhật tài liệu và kiểm tra các trường hợp biên. Bộ kiểm thử HTTP chạy với PostgreSQL 16 cục bộ, dùng schema tạm cùng dịch vụ xác thực và chấm điểm mô phỏng. Kiểm thử bao phủ yêu cầu đồng thời, quyền theo tài khoản, bình luận trùng thời điểm và nhật ký.

Kiểm tra kiểu TypeScript và bản dựng Next.js đã chạy thành công. Kiểm thử nhanh qua Next.js dùng cookie đăng nhập Better Auth thật để kiểm tra phân trang, quyền sửa bình luận và chuyển trạng thái trên PostgreSQL. Dịch vụ chấm điểm trong lần chạy này được mô phỏng.
