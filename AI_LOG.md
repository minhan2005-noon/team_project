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
