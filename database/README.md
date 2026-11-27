# Cơ sở dữ liệu PostgreSQL

Người phụ trách của nhóm là Quân. Better Auth, báo cáo điểm ngập và xác minh cộng đồng dùng chung PostgreSQL. Prisma mô tả quan hệ trong `frontend/prisma/schema.prisma`. Khi nhiều người cùng xác minh một báo cáo, backend khoá hàng dữ liệu của báo cáo đó trong lúc cập nhật phiếu và tính điểm.

## Khởi tạo và nâng cấp

Dịch vụ `migrate` trong Docker Compose chạy các file dưới đây theo thứ tự. Trên PostgreSQL riêng, chạy lần lượt bằng `psql -v ON_ERROR_STOP=1` hoặc SQL Editor của Neon. Các file hỗ trợ chạy lại trên cùng cơ sở dữ liệu.

1. `frontend/prisma/migrations/auth.sql` tạo bảng người dùng, tài khoản, phiên và OTP.
2. `database/do.sql` tạo bảng `flood_report` và `report_verification`, enum `Verdict`, chỉ mục theo thời gian, vị trí và chủ sở hữu.
3. `database/photos.sql` tạo bảng `report_photo`, ràng buộc kích thước ảnh và chỉ mục SHA-256.
4. `database/security_audit.sql` mở rộng trạng thái báo cáo (`ACTIVE`/`RESOLVED`), tạo bảng `report_comment` (bình luận hiện trường) và `audit_log` (nhật ký bảo mật & truy vết hành động).
5. `database/shop.sql` tạo bảng `pickup_point`, `shop_product`, `shop_reservation` cùng enum `ReservationStatus`, chỉ mục giữ hàng 30 phút duy nhất cho mỗi người/sản phẩm và dữ liệu sản phẩm đi mưa ban đầu.
6. `database/alerts.sql` tạo bảng `alert_subscriptions` (khu vực người dùng theo dõi: tọa độ + bán kính 100-50000 m) và `alert_notifications` (thông báo ngập mới cho từng người, một thông báo cho mỗi cặp người/báo cáo), đồng thời thêm cột `reportedWaterLevelCm` (nhãn ảnh = mức nước người báo) và `createdAt` vào bảng `report_photo`.

Lưu ý: `compose.yaml` hiện chưa mount `database/alerts.sql` vào dịch vụ `migrate`, nên migration này chưa tự chạy khi `docker compose up`. Chạy tay bằng lệnh dưới đây từ thư mục gốc (local Docker), hoặc chạy nội dung file trong SQL Editor của Neon (production). Cần chạy migration này trước khi deploy backend mới, vì code mới ghi cột `reportedWaterLevelCm` của bảng `report_photo`.

```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U flood -d flood < database/alerts.sql
```

Khoá chính `(reportId, userId)` giữ một phiếu xác minh cho mỗi người và báo cáo. Xoá người dùng sẽ xoá các báo cáo và phiếu xác minh của họ. Xoá báo cáo sẽ xoá các phiếu liên quan và ảnh tải lên. Dữ liệu ảnh nằm trong cùng giao dịch với báo cáo. Hai tệp có cùng SHA-256 được gắn cờ trùng khi đọc báo cáo.

## Dữ liệu mẫu Quận 6

Trên môi trường phát triển, có thể thêm ba điểm có nhãn **[DỮ LIỆU MẪU]** bằng lệnh dưới đây từ thư mục gốc. Chạy lại lệnh sẽ giữ nguyên các bản ghi đã có. Tài khoản tác giả mẫu không có thông tin đăng nhập.

```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U flood -d flood < database/seed-demo.sql
```

## Nhật ký bất biến và xóa tài khoản

`audit_log.actorUserId` lưu định danh lịch sử dạng text. Migration M3 bỏ khóa ngoại SET NULL để xóa user vẫn giữ nguyên lịch sử và không xung đột trigger bất biến. Prisma mô tả trường này dạng scalar. Trigger tiếp tục từ chối UPDATE/DELETE trên audit log. Test PostgreSQL kiểm tra cả xóa user, dữ liệu lịch sử không đổi và chặn sửa/xóa log.
