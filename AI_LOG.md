# Nhật ký sử dụng AI

Mức AI của dự án được nhóm khai báo là Mức 4 trong PHAN_CONG.md. Bảng này ghi phần hỗ trợ có bằng chứng trong phiên chuẩn bị M3 ngày 26/11/2026. Mỗi thành viên cần bổ sung phần sử dụng riêng để đối chiếu PR và vấn đáp.

| Ngày | Công cụ | Việc nhờ AI | Yêu cầu tóm tắt | Kết quả sử dụng | Đã kiểm chứng / sửa | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- |
| 26/11/2026 | Codex | Rà M3 và bổ sung chất lượng | Đối chiếu yêu cầu, rà CI, Lighthouse, test và lập báo cáo | Cấu hình lint, Vitest, Playwright, CI, hồ sơ M3 và báo cáo PDF | Chạy trên Docker QA riêng, so sánh GitHub Actions và đo Lighthouse | Nhánh codex/m3-quality, chờ commit/PR |
| 26/11/2026 | Codex | Sửa lỗi audit log | Tìm nguyên nhân test PostgreSQL xóa user thất bại | actorUserId là định danh lịch sử, bỏ FK SET NULL xung đột trigger bất biến | Test xóa tài khoản giữ nguyên log, sửa/xóa log bị từ chối; test tích hợp dùng PostgreSQL thật | Chờ commit/PR |
| 26/11/2026 | Codex | Khả năng tiếp cận | Kiểm tra nhãn input và nút lọc trên màn hình nhỏ | Liên kết nhãn auth, autocomplete, main, cảnh báo lỗi; đổi màu chữ nút lọc đang chọn | Playwright bàn phím/desktop/mobile và báo cáo Lighthouse HTML/JSON | Chờ commit/PR |

## Ví dụ AI sai và cách phát hiện

Lượt ghép kiểm tra đầu tiên chạy test PostgreSQL trước khi Docker QA sẵn sàng và chạy signup browser đồng thời với smoke HTTP. Kết quả báo ECONNREFUSED và 429 do thứ tự chạy. Đã kiểm tra log, chờ healthcheck, chạy smoke trước browser và chỉ thử lại signup khi nhận 429 theo cửa sổ rate limit thật. Sau đó test PostgreSQL phát hiện lỗi riêng ở audit log, được sửa bằng migration và kiểm thử hồi quy.

## Việc thành viên cần tự điền

- Phần tự thực hiện hoàn toàn và PR tương ứng.
- Phần AI hỗ trợ nhiều nhất và cách giải thích được mã nguồn.
- Nhận xét của reviewer và thay đổi đã thực hiện sau review.

Lịch sử công việc trước M3 nằm trong NHAT_KY_TIEN_DO.md. Số lượng mẫu huấn luyện tổng hợp và điểm test AI cần được trình bày cùng nguồn dữ liệu và giới hạn, tránh dùng để suy ra độ chính xác ngoài thực địa.
## Phát Nguyễn — Backend — 26/11/2026

| Nhánh | Phạm vi |
| --- | --- |
| `feature/Phat-Nguyen/report-status` | Quyền đánh dấu nước rút và mở lại cảnh báo, cập nhật lặp, nhật ký và hiển thị nút theo quyền do API trả về |
| `feature/Phat-Nguyen/field-comments` | Sửa cập nhật hiện trường theo quyền tác giả, phân trang theo thời điểm và ID, nối các thao tác vào giao diện |
| `feature/Phat-Nguyen/report-workflow` | Nhánh tổng hợp hai phần |

Codex hỗ trợ đọc luồng Next.js → Node.js → PostgreSQL, đề xuất phạm vi, viết mã, cập nhật tài liệu và kiểm tra các trường hợp biên. Bộ kiểm thử HTTP chạy với PostgreSQL 16 cục bộ, dùng schema tạm cùng dịch vụ xác thực và chấm điểm mô phỏng. Kiểm thử bao phủ yêu cầu đồng thời, quyền theo tài khoản, bình luận trùng thời điểm và nhật ký.

Kiểm tra kiểu TypeScript và bản dựng Next.js đã chạy thành công. Kiểm thử nhanh qua Next.js dùng cookie đăng nhập Better Auth thật để kiểm tra phân trang, quyền sửa bình luận và chuyển trạng thái trên PostgreSQL. Dịch vụ chấm điểm trong lần chạy này được mô phỏng.

## Các nhánh backend bổ sung — Phát Nguyễn — 26/11/2026

| Nhánh | Phạm vi |
| --- | --- |
| `feature/Phat-Nguyen/shop-reservation-expiry` | Đồng bộ trạng thái phiếu 30 phút với tồn kho, kiểm tra điểm lấy đồ và khóa giao dịch khi giữ, hủy hoặc hoàn kho |
| `feature/Phat-Nguyen/account-sessions` | Xem và thu hồi phiên của tài khoản, thu hồi phiên cũ sau khi đặt lại mật khẩu bằng OTP |
| `feature/Phat-Nguyen/audit-history` | Lọc nhật ký cá nhân theo loại sự kiện, kết quả và ngày UTC, phân trang ổn định qua cursor |
| `feature/Phat-Nguyen/backend-contributions` | Tích hợp ba phần mới với hai chức năng báo cáo đã làm trước đó |

Codex hỗ trợ triển khai, rà soát ranh giới giữa các tài khoản và kiểm thử giao dịch đồng thời trên PostgreSQL 16. Luồng tài khoản được kiểm thử qua Next.js, Better Auth và SMTP cục bộ với nhiều phiên đăng nhập. Bộ kiểm thử HTTP kiểm tra riêng tình huống tranh chấp tồn kho, hết hạn, trùng thời điểm trong nhật ký và phân trang sau khi có sự kiện mới.

## Bảo mật web — Phát Nguyễn — 26/11/2026

Nhánh `feature/Phat-Nguyen/web-security-hardening` được phát triển từ `feature/Phat-Nguyen/backend-contributions`. Codex hỗ trợ đối chiếu hướng dẫn OWASP và Next.js, kiểm tra advisory của phụ thuộc, sửa giao dịch audit, kiểm tra nguồn yêu cầu, giới hạn stream, CSP nonce, metadata proxy, bộ nhớ rate limiter và cursor. Chi tiết kỹ thuật và giới hạn được ghi trong [backend/SECURITY.md](backend/SECURITY.md). Bộ kiểm thử có các ca lỗi chủ động và giữ luồng sử dụng hiện tại qua PostgreSQL, Next.js và SMTP cục bộ.

## Bảo vệ dữ liệu — Phát Nguyễn — 26/11/2026

Nhánh `feature/Phat-Nguyen/privacy-protection` tích hợp bảo mật trước đó với mã nhóm tại `e0fca32` và phân quyền tại `21cfdbf`, xử lý log chatbot, yêu cầu đồng ý khi dùng Gemini, loại metadata ảnh tải lên và ảnh cũ, thu gọn dữ liệu báo cáo và thay báo cáo QA thô bằng bảng kết quả đã lọc. Codex hỗ trợ triển khai và viết kiểm thử hồi quy, gồm trường hợp ứng dụng cũ ghi đè ảnh trong lúc nâng cấp. Phạm vi và giới hạn được ghi trong [backend/PRIVACY.md](backend/PRIVACY.md).
