# Backend bản đồ ngập

Người phụ trách của nhóm là Phát. Dịch vụ Node.js nhận yêu cầu từ Next.js qua đường dẫn cùng origin `/api/reports`. Backend chuyển cookie đến Better Auth để lấy danh tính, đọc và ghi PostgreSQL, sau đó lấy điểm tin cậy từ dịch vụ AI. Yêu cầu có phiên hết hạn trả HTTP 401. Người dùng đã đăng nhập xem được báo cáo cộng đồng và chỉ sửa hoặc xoá báo cáo của chính mình; quản trị viên (ADMIN) được sửa, xoá, đổi trạng thái và kiểm duyệt báo cáo của người khác (xem mục Phân quyền theo vai trò).

## Phân quyền theo vai trò (M2, 26/11/2026)

Hai vai trò: `MEMBER` (mặc định) và `ADMIN` (quản trị viên). Vai trò lưu ở cột `role` của bảng `user` (`frontend/prisma/migrations/roles.sql`, kiểu `Role`, mặc định `MEMBER`); Better Auth khai báo `role` là `additionalFields` (`input: false`) nên vai trò có trong phiên đăng nhập và không ai tự nâng quyền lúc đăng ký. Muốn cấp quyền quản trị thì chạy SQL trực tiếp: `UPDATE "user" SET "role" = 'ADMIN' WHERE email = '...';` (Neon SQL Editor cho production, Compose tự chạy `roles.sql` sau `auth.sql` cho local).

Kiểm tra quyền làm phía server, không tin client: backend đọc role từ phiên qua `currentUserWithRole` (`services.js`, chỉ tin đúng chuỗi `ADMIN`, còn lại là `MEMBER`), hoặc từ header `x-authenticated-user-role` do frontend chuyển kèm khi đã kiểm tra phiên và giữ `INTERNAL_API_SECRET` (`backendProxy.ts`). `app.js` chuyển cờ `isAdmin` xuống `reports.js`. Quản trị viên được: xem báo cáo bị ẩn (kiểm duyệt), sửa/xoá báo cáo của người khác, đổi trạng thái rút nước không cần đủ 3 phiếu DUNG, xoá bình luận của người khác. Mọi thao tác của admin trên nội dung người khác đều ghi `byAdmin: true` vào `audit_log`. Thành viên thường giữ nguyên quyền cũ (chỉ sửa/xoá của mình, đổi trạng thái cần là tác giả hoặc đủ 3 phiếu DUNG). Kiểm thử admin nằm trong `backend/test/api.test.js` (xem, sửa, resolve/mở lại báo của người khác, xoá bình luận và xoá báo của người khác).

## Chạy dịch vụ

Chạy toàn bộ hệ thống theo hướng dẫn Docker ở thư mục gốc. Khi chạy backend riêng, dùng Node.js 22 trở lên, đi vào `backend/`, chạy `npm ci`, khai báo các biến dưới đây rồi chạy `npm start`. PostgreSQL cần có đủ bảng auth, báo cáo, xác minh và ảnh theo thứ tự migration trong `database/README.md`.

| Biến | Ý nghĩa | Giá trị trong Compose |
| --- | --- | --- |
| `DATABASE_URL` | Chuỗi kết nối PostgreSQL | Kết nối tới dịch vụ `db`, database `flood` |
| `AUTH_BASE_URL` | Origin của máy chủ Better Auth, backend tự thêm đường dẫn lấy session | `http://frontend:3000` |
| `AI_SERVICE_URL` | Origin của dịch vụ chấm điểm | `http://ai:8000` |
| `PORT` | Cổng HTTP | `4000` |

## HTTP API

| Phương thức và đường dẫn | Kết quả |
| --- | --- |
| `GET /api/reports/insights` | Gọi AI gom cụm điểm nóng ngập (bán kính 650m) và đánh giá mức rủi ro toàn mạng |
| `PATCH /api/reports/:id/resolve` | Đổi trạng thái báo cáo (`ACTIVE` / `RESOLVED` đã rút nước) |
| `GET /api/reports/:id/comments` | Lấy danh sách cập nhật hiện trường của báo cáo |
| `POST /api/reports/:id/comments` | Gửi bình luận cập nhật hiện trường (tối đa 500 ký tự) |
| `DELETE /api/reports/:id/comments/:commentId` | Tác giả xoá bình luận của chính mình |
| `GET /api/shop` | Lấy danh sách điểm lấy đồ, sản phẩm, tồn kho thực và phiếu giữ hàng 30 phút của người dùng |
| `POST /api/shop/reservations` | Giữ hàng 30 phút nguyên tử với khoá `FOR UPDATE` (trả mã `RSV-XXXXXX`) |
| `DELETE /api/shop/reservations/:id` | Hủy phiếu giữ hàng và hoàn trả tồn kho |
| `GET /api/audit` | Xem nhật ký hoạt động, sự kiện bảo mật bị chặn (`audit_log`) và trạng thái lá chắn bảo mật |
| `GET /health` | HTTP 200 khi kết nối được đủ bảng nghiệp vụ |
| `GET /api/reports?limit=100&cursor=…` | `{reports, nextCursor}`, mới nhất trước. Gọi tiếp với cursor đến khi nhận null. Mỗi trang đọc tối đa 250 báo cáo trước khi lọc quyền hiển thị. |
| `POST /api/reports` | Tạo báo cáo, trả HTTP 201 và `{report}` |
| `GET /api/reports/:id` | Trả `{report}` theo quyền hiển thị |
| `PATCH /api/reports/:id` | Tác giả cập nhật một hoặc nhiều trường, trả `{report}` |
| `DELETE /api/reports/:id` | Tác giả xoá báo cáo cùng ảnh và phiếu xác minh, trả HTTP 204 |
| `POST /api/reports/:id/verification` | Tạo phiếu cho báo cáo của người khác, trả HTTP 201 và `{report}` |
| `PATCH /api/reports/:id/verification` | Đổi phiếu của mình, trả `{report}` |
| `DELETE /api/reports/:id/verification` | Rút phiếu của mình, trả `{report}` |
| `GET /api/reports/:id/photo` | Trả ảnh tải lên khi được phép xem báo cáo |

Khi tạo báo cáo, gửi `latitude`, `longitude`, `address`, `waterLevelCm` và các trường tuỳ chọn `description`, `photoUrl` hoặc `photoData`. Mức nước là số nguyên từ 0 đến 500 cm. Tên địa điểm tối đa 300 ký tự và mô tả tối đa 2.000 ký tự. Máy chủ kiểm tra dữ liệu bằng Zod. Trường `photoData` nhận data URL base64 của tệp JPEG, PNG hoặc WebP tối đa 2 MiB. Nếu sửa báo cáo, gửi `photoData: null` để gỡ ảnh file hoặc gửi `photoUrl` để thay bằng liên kết.

Nội dung khi bỏ phiếu là `{"verdict":"DUNG"}` hoặc `{"verdict":"SAI"}`. Báo cáo trả về có lượt xác nhận/phản đối, `myVerdict`, `isOwner`, `trustScore`, `hidden` và `duplicatePhoto`. Tác giả và người đã xác minh vẫn đọc được báo cáo bị ẩn để có thể điều chỉnh. Mỗi người có một phiếu cho mỗi báo cáo, tạo trùng trả HTTP 409. Backend đặt khoá theo báo cáo, chấm điểm trong giao dịch và hoàn tác khi dịch vụ chấm điểm gặp lỗi. Endpoint lỗi trả JSON `{"error":"…"}`.

## Kiểm thử

Trong `backend/`, chạy `npm test`. Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL kiểm thử để chạy bộ tích hợp. Bộ này tự tạo một schema riêng, áp dụng SQL, mô phỏng phản hồi Better Auth và AI, rồi kiểm tra CRUD, phân trang, bỏ phiếu đồng thời, ngưỡng ẩn, ảnh, rollback và cascade qua HTTP. Schema tạm được xoá cuối bài kiểm tra. Nếu thiếu URL kiểm thử, bài tích hợp hiển thị trạng thái bỏ qua.

## Bảo mật sâu + nối tín hiệu AI mới (26/11/2026)

- **Fail-closed ở cả hai đầu:** backend đã fail-closed từ trước (thiếu `INTERNAL_API_SECRET` thì mọi gọi nội bộ trả 503); nay AI cũng fail-closed — thiếu secret thì `POST /score` và `/insights` trả 401, chỉ `GET /health` còn mở và báo `authProtected: false`. Trong Compose secret là biến bắt buộc nên không ảnh hưởng chạy Docker; chạy `python3 server.py` tay mà không đặt secret thì chấm điểm sẽ bị từ chối.
- **Chống giả IP:** `extractContext` chỉ tin `X-Forwarded-For` khi peer trực tiếp là proxy của mình (loopback hoặc IP private trong mạng Docker). Client nối thẳng tới backend không giả được IP để né rate limit pre-auth.
- **Kiểm tra session hết hạn:** `currentUser` kiểm tra thêm `session.expiresAt` từ Better Auth, không chỉ tin có user object.
- **Audit trail thật:** `GET /api/audit` không còn ghi cứng `immutableAuditTrail: true` mà kiểm tra trigger `audit_log_immutable_trg` trong DB.
- **Tín hiệu AI mới:** `selectReport` gửi thêm cho AI tọa độ, phiếu 6 giờ gần nhất (`confirmRecent`/`disputeRecent`) và lịch sử tác giả (`authorPriorConfirm`/`authorPriorDispute`, tính trên các báo cáo khác của cùng tác giả). `withScores` chuyển tiếp các trường này và trả thêm `nearbyCount`, `authorReputation` cho frontend. Khi AI chết, `localScoreReports` trong `services.js` tính dự phòng bằng đúng luật scoring v2 (bản sao tay, tham chiếu là test trong `AI/test_scoring.py`).
