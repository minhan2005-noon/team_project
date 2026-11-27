# quality: bổ sung kiểm chứng M3 và sửa audit log khi xóa tài khoản

Khi xóa tài khoản đã có audit log, khóa ngoại ON DELETE SET NULL cập nhật nhật ký nhưng trigger append-only từ chối, khiến thao tác xóa thất bại. Migration giữ actorUserId như định danh lịch sử và bỏ khóa ngoại đó. Test PostgreSQL chứng minh xóa user thành công, lịch sử giữ nguyên và sửa/xóa log vẫn bị chặn.

Bổ sung pipeline lint, typecheck, Vitest, AI tests, backend tests với PostgreSQL, smoke HTTP/OTP, Playwright desktop/mobile và Lighthouse có artifact. Sửa nhãn input, main landmark, màu chữ nút lọc và cách cập nhật ref Leaflet. Thêm hồ sơ feature freeze, review chéo và AI_LOG cho M3.

## Kiểm chứng

Kết quả được tổng hợp trong [bản công khai M3](ket-qua.md). Lint còn các cảnh báo về effect hydration/animation, ảnh dùng img và dependency. Cấu hình ghi rõ rule set-state-in-effect ở mức cảnh báo để theo dõi việc chuyển đổi mã hiện tại. Các rule kiểm tra cú pháp, TypeScript và quy tắc hooks khác vẫn được áp dụng.

## Phạm vi review

- Migration chạy được trên DB mới và DB có audit log, giữ nguyên dữ liệu lịch sử.
- Quyền sở hữu báo cáo/phiếu và phiên đăng nhập.
- Kiểm tra Lighthouse cả màn hình login và bản đồ có phiên.
- Nhận xét chéo từ nhóm khác được điền trong docs/m3/review-cheo.md khi nhận được.

## Sử dụng AI

Codex hỗ trợ rà mã, dựng kiểm thử, sửa lỗi và biên soạn tài liệu. Cách kiểm chứng được ghi ở AI_LOG.md. Những thay đổi chatbot có sẵn trước phiên M3 cần được chủ phần kiểm tra trong diff trước khi gộp PR.
