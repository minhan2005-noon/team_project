# AI — Lọc báo cáo sai

Người phụ trách: _(điền tên)_

## Mục tiêu

Lọc báo cáo ngập sai — đây là chỗ khó của đề tài. Phần này là stretch cho M2, làm chính ở M3.

## Việc làm (theo thứ tự)

1. Điểm tin cậy cho mỗi báo cáo = số lượt xác minh đúng − số lượt xác minh sai, cộng độ mới (báo cáo càng mới càng tin cậy).
2. Ẩn hoặc làm mờ báo cáo bị nhiều người đánh sai (ví dụ: sai nhiều hơn đúng 3 lượt thì ẩn khỏi bản đồ).
3. Phát hiện ảnh trùng nhau (hash ảnh) để bắt báo cáo copy ảnh cũ.
4. Gợi ý mức nước từ ảnh (làm ở M3, không làm cho M2).
5. Ghi tài liệu nghiên cứu vào folder `tài_liệu_dự_án/` sau mỗi lần thử nghiệm.

## Lưu ý cho M2

- M2 chỉ cần mục 1 + 2 ở dạng đơn giản (tính bằng query, không cần model AI).
- Đừng làm AI nặng trước khi xong auth + 2 CRUD + deploy thử.
- Mọi thử nghiệm và kết quả ghi lại vào `tài_liệu_dự_án/`, folder đó không push lên GitHub.
