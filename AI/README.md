# AI — Lọc báo cáo sai

Phần AI của hệ thống bản đồ ngập xếp hạng độ tin cậy của báo cáo do cộng đồng gửi. Backend cung cấp số lượt xác minh thực tế và thời điểm tạo của từng báo cáo.

## Cách tính điểm

Điểm tin cậy bằng số lượt xác nhận đúng trừ số lượt xác nhận sai, cộng điểm mới. Điểm mới giảm tuyến tính từ 1 lúc tạo đến 0 khi đủ 24 giờ. Ví dụ, báo cáo 12 giờ tuổi có hai lượt xác nhận đúng và một lượt xác nhận sai sẽ được 1,5 điểm. Dịch vụ ẩn báo cáo khi số lượt sai nhiều hơn số lượt đúng ít nhất ba, bất kể tuổi báo cáo.

Mỗi lần gọi, dịch vụ dùng cùng một thời điểm hiện tại cho cả danh sách. Thời điểm tương lai do đồng hồ lệch được tính là 0 giờ tuổi. Nếu người dùng đổi hoặc thu hồi lượt xác minh, backend gửi tổng lượt mới. Khi chênh lệch giảm xuống dưới ngưỡng ẩn, báo cáo có thể xuất hiện lại.

## Chạy và kiểm thử

Từ thư mục `AI/`, chạy `python3 server.py` để mở dịch vụ tại `127.0.0.1:8000`. Có thể đặt `HOST` và `PORT` khi chạy. Chỉ cần Python 3.9 trở lên. Chạy `python3 -B -m unittest -v` trong cùng thư mục để kiểm tra các mốc thời gian, ngưỡng ẩn, đổi phiếu và dữ liệu không hợp lệ.

Backend dùng `GET /health` để kiểm tra dịch vụ, gửi `POST /score` để chấm điểm tin cậy + mức độ tin cậy (`confidenceLevel`) + cờ rủi ro (`riskFlags`), và gửi `POST /insights` để gom cụm điểm nóng ngập (bán kính 650m) cùng khuyến nghị an toàn. Khi khai báo `INTERNAL_API_SECRET`, mọi endpoint phân tích yêu cầu header `X-Internal-Auth` khớp theo constant-time (`hmac.compare_digest`). Mỗi lần chấm tối đa 1.000 báo cáo và 512 KiB. `createdAt` phải chứa múi giờ. Số lượt xác minh là số nguyên không âm.

```json
{"reports":[{"id":"report-1","confirmCount":2,"disputeCount":5,"createdAt":"2020-01-01T00:00:00Z"}]}
```

Kết quả sau khi báo cáo trên đã quá 24 giờ

```json
{"results":[{"id":"report-1","trustScore":-3.0,"hidden":true}]}
```

Dịch vụ trả kết quả theo đúng thứ tự đầu vào. JSON lỗi cú pháp trả HTTP 400, dữ liệu sai kiểu trả 422, dữ liệu quá lớn trả 413.

## Cảnh báo ảnh trùng

Khi người dùng chọn ảnh trên máy, frontend gửi `photoData` dạng `data:image/png;base64,…` (hoặc JPEG, WebP) trong JSON tạo hoặc sửa báo cáo. Mỗi tệp tối đa 2 MiB. Backend kiểm tra chữ ký định dạng, tính SHA-256 trên byte gốc rồi lưu ảnh trong PostgreSQL cùng giao dịch với báo cáo. Xóa báo cáo cũng xóa ảnh đính kèm.

Trình duyệt đọc ảnh tại `GET /api/reports/{id}/photo` với cùng quyền xem như báo cáo. Nếu hai báo cáo có cùng SHA-256, cả hai nhận `duplicatePhoto: true`. Khi ảnh được thay hoặc báo cáo bị xóa, kết quả được tính lại ở lần đọc kế tiếp. Chỉ số này giúp người đọc đối chiếu, điểm tin cậy vẫn được tính từ các lượt xác minh và thời gian. Ảnh nén lại hoặc cắt xén có thể có mã khác. Dịch vụ chỉ đối chiếu tệp đã tải lên, các liên kết ảnh bên ngoài được giữ dưới dạng URL.

## Giới hạn

Điểm thể hiện mức đồng thuận và độ mới của tin do người dùng gửi. Đây là quy tắc xác định và chưa được hiệu chuẩn với số đo ngập thực địa. Các ví dụ và dữ liệu unit test đều là dữ liệu giả lập. Kho dự án hiện chưa có bộ ảnh gán nhãn để huấn luyện hoặc đánh giá việc đo độ sâu từ ảnh. Gợi ý mức nước từ ảnh nằm trong kế hoạch M3.
