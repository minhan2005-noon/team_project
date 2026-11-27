# Bảo vệ dữ liệu — Phát Nguyễn

Nhánh `feature/Phat-Nguyen/privacy-protection` được tạo từ commit `e0fca32`, tích hợp `feature/Phat-Nguyen/web-security-hardening` và phần phân quyền của nhóm tại `21cfdbf` trên nhánh riêng.

## Phạm vi đã xử lý

| Thành phần | Thay đổi và lý do |
| --- | --- |
| Chatbot | Xóa log câu hỏi cũ trên trình duyệt hiện tại khi thành phần được mở. Câu hỏi mới được giữ trong bộ nhớ của giao diện. Gemini cần đồng ý cho từng lượt, tự đặt lại sau khi gửi, đóng chat hoặc chuyển tài khoản. |
| Dữ liệu gửi Gemini | Câu hỏi, ý định được kiểm tra và khoảng số lượng báo cáo. API từ chối `context` tự do và các trường bổ sung. Địa chỉ báo cáo, ID người dùng và ảnh được giữ trong ứng dụng. |
| Ảnh tải lên | Giải mã và mã hóa lại JPEG, PNG hoặc WebP, áp dụng hướng ảnh rồi loại EXIF/XMP và metadata. Giới hạn 2 MiB, tối đa 8.192 px mỗi chiều và 16.777.216 pixel. Hash của tệp gốc phục vụ so sánh ảnh trùng. |
| Ảnh cũ | SQL bổ sung `sanitizationVersion` và `sanitizedHash`. API chỉ dùng bản đã làm sạch khi checksum khớp nội dung và MIME hiện tại. Ảnh cũ hoặc bị bản ứng dụng cũ ghi đè được làm sạch khi đọc. Ảnh lỗi trả 404. |
| Liên kết ảnh ngoài | Form dùng tải ảnh lên. API từ chối thêm URL ảnh ngoài. Báo cáo cũ giữ liên kết trong DB để tác giả có thể thay bằng ảnh tải lên, nhưng API trả ảnh rỗng cho liên kết ngoài. |
| Dữ liệu báo cáo | API trả danh sách trường rõ ràng. ID tác giả và số liệu thô về lịch sử/độ mới dùng chấm điểm được giữ tại backend. Các thông tin đang hiển thị như tọa độ điểm ngập, tên hiển thị và phiếu cộng đồng vẫn phục vụ chức năng bản đồ. |
| Báo cáo QA | Nhánh mới dùng [bảng kết quả M3](../docs/m3/ket-qua.md). Báo cáo thô được Git bỏ qua. CI tạo minh chứng trong môi trường loopback với tài khoản thử nghiệm và lưu artifact 14 ngày. |

## Chạy và kiểm thử

Áp dụng lại `database/photos.sql` theo thứ tự migration trong [hướng dẫn database](../database/README.md) trước khi chạy backend mới. Docker Compose tự thực hiện bước này. Sau khi cập nhật mã, cài phụ thuộc bằng `npm ci` trong `backend/` và `frontend/`, rồi chạy `npx prisma generate` trong `frontend/`.

Hoàn tất thay thế các tiến trình phiên bản cũ khi triển khai để mọi yêu cầu đều được xử lý bằng API mới. Checksum bảo vệ đường đọc của API mới khi ảnh bị tiến trình cũ ghi đè trong giai đoạn nâng cấp.

Trong `backend/`, chạy `npm test` với `TEST_DATABASE_URL` để kiểm tra metadata trong ảnh JPEG/PNG/WebP, phục vụ ảnh cũ, giới hạn ảnh, ảnh trùng, quyền truy cập và nội dung JSON của báo cáo. Trong `frontend/`, `npm test` kiểm tra sự đồng ý và cấu trúc payload Gemini bằng dịch vụ giả lập. Playwright kiểm tra giao diện trên desktop/mobile, log cũ và trạng thái đồng ý. `node docker/smoke.mjs` cùng `node docker/security-smoke.mjs` kiểm tra luồng API với PostgreSQL và Better Auth.

## Giới hạn còn lại

- Commit cũ, nhánh cũ, artifact cũ, fork và bản sao đã tải xuống có thể còn báo cáo QA thô. Nhánh này thay đổi cây mã hiện tại. Việc thu hồi hoặc viết lại lịch sử cần được nhóm thống nhất riêng.
- Bản gốc của ảnh cũ vẫn nằm trong PostgreSQL, backup và snapshot trước khi có tác vụ chuyển đổi. API chỉ phục vụ bản đã làm sạch. Việc xử lý backup và bản gốc cần chính sách lưu giữ dữ liệu.
- Người dùng có thể tự đưa địa chỉ hoặc thông tin cá nhân vào câu hỏi gửi Gemini. Giao diện yêu cầu đồng ý cho lượt đó, đồng thời người vận hành cần xác minh điều khoản và cấu hình của nhà cung cấp.
- Tọa độ và truy vấn tìm đường vẫn đi đến nhà cung cấp bản đồ theo chức năng hiện tại. Các lớp nền bản đồ và ảnh sản phẩm có thể làm nhà cung cấp nhận IP của trình duyệt.
- Tách quyền tài khoản PostgreSQL, khóa theo từng tuyến dịch vụ, lưu OTP an toàn và chính sách lưu giữ audit vẫn cần đợt thay đổi hạ tầng riêng. Chi tiết điều kiện vận hành nằm trong [SECURITY.md](SECURITY.md).

Sharp mặc định bỏ metadata khi mã hóa lại ảnh. [Tài liệu Sharp](https://sharp.pixelplumbing.com/api-output/)
