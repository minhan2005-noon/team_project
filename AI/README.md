# AI — Lọc báo cáo sai

Phần AI của hệ thống bản đồ ngập xếp hạng độ tin cậy của báo cáo do cộng đồng gửi. Backend cung cấp số lượt xác minh thực tế và thời điểm tạo của từng báo cáo.

## Cách tính điểm (v2 — 26/11/2026)

Điểm tin cậy = phiếu có trọng số theo độ mới + điểm mới + cộng hưởng lân cận + uy tín tác giả − phạt lệch mức nước. Phiếu trong 6 giờ gần nhất tính đủ 1, phiếu cũ hơn tính một nửa, nên đồng thuận mới át phiếu cũ và báo cáo từng bị phản đối có thể hồi lại khi có lượt xác nhận mới. Điểm mới giảm tuyến tính từ 1 lúc tạo đến 0 khi đủ 24 giờ.

- **Củng cố lân cận:** báo cáo khác trong bán kính 650 m, tạo cách nhau tối đa 24 giờ, cộng 0,5 điểm; nếu có từ 2 báo cáo lân cận trở lên tạo trong cùng 3 giờ thì cộng thêm 0,5. Báo cáo được củng cố cần phe phản đối mạnh hơn mới bị ẩn (chênh lệch −5 thay vì −3).
- **Nhất quán mức nước:** mức nước lệch quá 25 cm so với trung vị các báo cáo lân cận bị gắn cờ `INCONSISTENT_WATER_LEVEL` và trừ 0,5 điểm.
- **Uy tín tác giả:** từ lịch sử phiếu của các báo cáo trước của cùng tác giả — `TRUSTED` (từ 5 lượt đúng, 0 lượt sai) cộng 0,5; `UNRELIABLE` (từ 3 lượt sai và sai nhiều hơn đúng) trừ 0,5 và gắn cờ; dưới 3 lượt lịch sử là `NEW`, trung tính.
- Kết quả mỗi báo cáo có thêm `nearbyCount` và `authorReputation`. Các trường mới đều tuỳ chọn: caller cũ chỉ gửi phiếu + thời gian vẫn nhận đúng kết quả v1.

Dịch vụ ẩn báo cáo khi chênh lệch phiếu (có trọng số) xuống dưới ngưỡng ẩn, bất kể tuổi báo cáo. Nếu người dùng đổi hoặc thu hồi lượt xác minh, backend gửi tổng lượt mới. Khi chênh lệch tăng trở lại trên ngưỡng, báo cáo có thể xuất hiện lại.

## Chạy và kiểm thử

Từ thư mục `AI/`, chạy `python3 server.py` để mở dịch vụ tại `127.0.0.1:8000`. Có thể đặt `HOST` và `PORT` khi chạy. Chỉ cần Python 3.9 trở lên. **Fail-closed:** từ 26/11/2026, nếu không đặt `INTERNAL_API_SECRET` thì `POST /score` và `/insights` trả 401 với mọi yêu cầu (chỉ `GET /health` còn mở); đặt secret rồi gửi kèm header `X-Internal-Auth` thì mới chấm được. Trong Compose secret là biến bắt buộc nên Docker không bị ảnh hưởng. Chạy `python3 -B -m unittest -v` trong cùng thư mục để kiểm tra các mốc thời gian, ngưỡng ẩn, đổi phiếu, củng cố lân cận, lệch mức nước, uy tín tác giả, trọng số phiếu theo độ mới và dữ liệu không hợp lệ (10 test).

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
