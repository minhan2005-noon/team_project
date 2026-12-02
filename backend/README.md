# Backend bản đồ ngập

Người phụ trách của nhóm là Phát. Dịch vụ Node.js nhận yêu cầu từ Next.js qua đường dẫn cùng origin `/api/reports`. Backend chuyển cookie đến Better Auth để lấy danh tính, đọc và ghi PostgreSQL, sau đó lấy điểm tin cậy từ dịch vụ AI. Từ 02/12/2026, xem danh sách + gửi báo cáo ngập MỞ CÔNG KHAI (không cần phiên); các thao tác còn lại vẫn cần đăng nhập, yêu cầu có phiên hết hạn trả HTTP 401 (xem mục "Báo cáo công khai + giới hạn theo IP"). Người dùng đã đăng nhập xem được báo cáo cộng đồng và chỉ sửa hoặc xoá báo cáo của chính mình; quản trị viên (ADMIN) được sửa, xoá, đổi trạng thái và kiểm duyệt báo cáo của người khác (xem mục Phân quyền theo vai trò).

## Phân quyền theo vai trò (M2, 26/11/2026)

Hai vai trò: `MEMBER` (mặc định) và `ADMIN` (quản trị viên). Vai trò lưu ở cột `role` của bảng `user` (`frontend/prisma/migrations/roles.sql`, kiểu `Role`, mặc định `MEMBER`); Từ 02/12/2026, vai trò do plugin admin của Better Auth quản lý (`admin()` trong `frontend/src/lib/auth.ts`, khai roles tường minh `{ ADMIN: adminAc, MEMBER: userAc }` vì plugin tra cứu quyền phân biệt chữ hoa/thường; `role` không còn nằm trong `additionalFields` nữa). Plugin cần thêm cột `banned`/`banReason`/`banExpires` trên bảng `user` và `impersonatedBy` trên bảng `session` (migration `frontend/prisma/migrations/public_reports_admin.sql`). Vai trò có trong phiên đăng nhập và không ai tự nâng quyền lúc đăng ký (đăng ký mở đã đóng bằng `disableSignUp: true`). Muốn cấp quyền quản trị thì chạy SQL trực tiếp: `UPDATE "user" SET "role" = 'ADMIN' WHERE email = '...';` (Neon SQL Editor cho production, Compose tự chạy `roles.sql` sau `auth.sql` cho local).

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
| `POST /api/alert-subscriptions` | Đăng ký theo dõi một khu vực (tọa độ + bán kính 100-50000 m), trả HTTP 201 và `{subscription}` |
| `GET /api/alert-subscriptions` | Liệt kê các đăng ký theo dõi của chính mình |
| `DELETE /api/alert-subscriptions/:id` | Xóa đăng ký theo dõi của chính mình, trả HTTP 204 (động vào của người khác trả 403) |
| `GET /api/alerts?limit=100` | Liệt kê thông báo ngập mới của chính mình, mới nhất trước, mỗi mục có `read` và thông tin báo cáo |
| `POST /api/alerts/:id/read` | Đánh dấu một thông báo của chính mình là đã đọc, trả `{alert}` |
| `GET /api/admin/export-votes` | Chỉ ADMIN: xuất toàn bộ báo cáo, phiếu xác minh và nhãn ảnh cho pipeline train lại, trả `{exportedAt, reports, votes, labels}` |

Khi tạo báo cáo, gửi `latitude`, `longitude`, `address`, `waterLevelCm` và các trường tuỳ chọn `description`, `photoUrl` hoặc `photoData`. Mức nước là số nguyên từ 0 đến 500 cm. Tên địa điểm tối đa 300 ký tự và mô tả tối đa 2.000 ký tự. Máy chủ kiểm tra dữ liệu bằng Zod. Trường `photoData` nhận data URL base64 của tệp JPEG, PNG hoặc WebP tối đa 2 MiB. Nếu sửa báo cáo, gửi `photoData: null` để gỡ ảnh file hoặc gửi `photoUrl` để thay bằng liên kết.

Nội dung khi bỏ phiếu là `{"verdict":"DUNG"}` hoặc `{"verdict":"SAI"}`. Báo cáo trả về có lượt xác nhận/phản đối, `myVerdict`, `isOwner`, `trustScore`, `hidden` và `duplicatePhoto`. Tác giả và người đã xác minh vẫn đọc được báo cáo bị ẩn để có thể điều chỉnh. Mỗi người có một phiếu cho mỗi báo cáo, tạo trùng trả HTTP 409. Backend đặt khoá theo báo cáo, chấm điểm trong giao dịch và hoàn tác khi dịch vụ chấm điểm gặp lỗi. Endpoint lỗi trả JSON `{"error":"…"}`.

## Cảnh báo ngập mới gần vị trí theo dõi (mục 6)

Người dùng đăng ký một hoặc nhiều khu vực theo dõi bằng `POST /api/alert-subscriptions` với `latitude`, `longitude` và `radiusM` (số nguyên, 100-50000 m). Khi có báo cáo mới, backend tìm các đăng ký mà hình tròn chứa điểm báo cáo (khoảng cách haversine) và tạo một thông báo trong bảng `alert_notifications` cho mỗi người đăng ký, kèm gửi email cảnh báo. Tác giả không nhận thông báo về chính báo cáo của mình; một người có nhiều đăng ký trùng nhau cũng chỉ nhận một thông báo cho mỗi báo cáo. Thông báo được ghi cùng transaction với báo cáo nên không mất khi gửi mail lỗi; email gửi sau khi commit, lỗi gửi chỉ ghi log, không làm fail việc tạo báo cáo.

Email dùng lại hệ mail của project (Gmail SMTP như `frontend/src/lib/email.ts`, biến `SMTP_HOST`/`SMTP_PORT`/`EMAIL_USER`/`EMAIL_PASS`/`SMTP_FROM`). Backend tự có SMTP client tối thiểu bằng `node:net`/`node:tls` trong `backend/src/mail.js` nên không thêm dependency. Khi chạy local Docker, mặc định gửi qua `mailpit:1025` (giống frontend trong `compose.yaml`) để xem mail trong Mailpit; production cần cấu hình `SMTP_HOST`, `EMAIL_USER`, `EMAIL_PASS` cho backend (ví dụ Gmail `smtp.gmail.com:587` với STARTTLS, hoặc `465` với TLS trực tiếp). Nếu không nối được SMTP thì chỉ log lỗi, thông báo trong app vẫn có.

## Export votes và nhãn ảnh cho pipeline train lại (mục 1 và 8)

`GET /api/admin/export-votes` chỉ dành cho ADMIN (kiểm tra session + role `ADMIN`, hoặc header `x-authenticated-user-role` khi đi qua frontend kèm `INTERNAL_API_SECRET`, giống các route nội bộ khác; người thường gọi trả HTTP 403). Trả đúng JSON `{exportedAt, reports, votes, labels}`:

- `reports`: mọi báo cáo gồm `id`, `latitude`, `longitude`, `waterLevelCm`, `createdAt`, `hidden`. Trường `hidden` tính theo luật phía DB (số phiếu `SAI` trừ `DUNG` từ 3 trở lên) vì `flood_report` không có cột `hidden`; đây không phải điểm của dịch vụ AI.
- `votes`: mọi phiếu xác minh gồm `reportId`, `userId`, `verdict` (`DUNG` hoặc `SAI` đúng như trong DB), `createdAt`.
- `labels`: mỗi ảnh tải lên có một nhãn gồm `reportId`, `photoId`, `reportedWaterLevelCm` (mức nước người báo lúc tải ảnh), `createdAt`. `photoId` chính là `reportId` vì ảnh khóa chính theo báo cáo trong bảng `report_photo`. Ảnh tải lên bằng liên kết ngoài (`photoUrl`, không có file) không có nhãn; ảnh tải lên trước migration `alerts.sql` có nhãn `NULL` nên không xuất hiện trong `labels`.

Khi lưu ảnh của báo cáo, backend lưu kèm nhãn là mức nước người báo (`reportedWaterLevelCm`) vào bảng `report_photo` (cột thêm bởi `database/alerts.sql`). Tạo báo cáo mới thì nhãn bằng `waterLevelCm` lúc tạo; sửa báo cáo kèm ảnh mới thì nhãn cập nhật theo mức nước mới nếu có sửa, không thì giữ nhãn cũ; gỡ ảnh thì xóa luôn nhãn theo hàng ảnh.

## Kiểm thử

Trong `backend/`, chạy `npm test`. Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL kiểm thử để chạy bộ tích hợp. Bộ này tự tạo một schema riêng, áp dụng SQL, mô phỏng phản hồi Better Auth và AI, rồi kiểm tra CRUD, phân trang, bỏ phiếu đồng thời, ngưỡng ẩn, ảnh, rollback và cascade qua HTTP. Schema tạm được xoá cuối bài kiểm tra. Nếu thiếu URL kiểm thử, bài tích hợp hiển thị trạng thái bỏ qua. `backend/test/alerts.test.js` kiểm tra thêm đăng ký theo dõi, sinh thông báo khi có báo cáo mới trong bán kính, đánh dấu đã đọc, phân quyền 401/403 và endpoint export của ADMIN. `backend/test/mail.test.js` kiểm tra SMTP client bằng máy SMTP giả, không cần database nên chạy được ngay trên VM.

## Bảo mật sâu + nối tín hiệu AI mới (26/11/2026)

- **Fail-closed ở cả hai đầu:** backend đã fail-closed từ trước (thiếu `INTERNAL_API_SECRET` thì mọi gọi nội bộ trả 503); nay AI cũng fail-closed — thiếu secret thì `POST /score` và `/insights` trả 401, chỉ `GET /health` còn mở và báo `authProtected: false`. Trong Compose secret là biến bắt buộc nên không ảnh hưởng chạy Docker; chạy `python3 server.py` tay mà không đặt secret thì chấm điểm sẽ bị từ chối.
- **Chống giả IP:** `extractContext` chỉ tin `X-Forwarded-For` khi peer trực tiếp là proxy của mình (loopback hoặc IP private trong mạng Docker). Client nối thẳng tới backend không giả được IP để né rate limit pre-auth.
- **Kiểm tra session hết hạn:** `currentUser` kiểm tra thêm `session.expiresAt` từ Better Auth, không chỉ tin có user object.
- **Audit trail thật:** `GET /api/audit` không còn ghi cứng `immutableAuditTrail: true` mà kiểm tra trigger `audit_log_immutable_trg` trong DB.
- **Tín hiệu AI mới:** `selectReport` gửi thêm cho AI tọa độ, phiếu 6 giờ gần nhất (`confirmRecent`/`disputeRecent`) và lịch sử tác giả (`authorPriorConfirm`/`authorPriorDispute`, tính trên các báo cáo khác của cùng tác giả). `withScores` chuyển tiếp các trường này và trả thêm `nearbyCount`, `authorReputation` cho frontend. Khi AI chết, `localScoreReports` trong `services.js` tính dự phòng bằng đúng luật scoring v2 (bản sao tay, tham chiếu là test trong `AI/test_scoring.py`).

## Báo cáo công khai + giới hạn theo IP (02/12/2026, nhánh feature/cong-khai-ban-do-admin)

- **Đường công khai (không cần phiên):** `GET /api/reports` (danh sách), `GET /api/reports/:id`, `GET /api/reports/:id/photo`, `GET /api/reports/:id/comments`, `POST /api/reports` (gửi báo cáo mới). Frontend proxy qua `frontend/src/app/api/reports/[[...segments]]/route.ts` với cùng danh sách đường công khai (`isPublicRoute`); các route còn lại vẫn chặn 401 khi chưa đăng nhập.
- **Báo cáo ẩn danh:** `POST /api/reports` không có phiên thì lưu `userId = NULL` (cột `flood_report.userId` đã cho NULL, xem migration `frontend/prisma/migrations/public_reports_admin.sql`); tên tác giả trả về là "Người dân". Ảnh vẫn kiểm tra định dạng (PNG/JPEG/WebP, tối đa 2 MiB, quét polyglot) như trước. Các đường sửa/xóa/rút nước/bỏ phiếu/bình luận vẫn bắt buộc đăng nhập nên `userId` NULL không bao giờ lọt vào đó; các hàm `changeReport`/`resolveReport` vẫn giữ chặn phòng thủ cho trường hợp `userId` NULL.
- **Báo cáo bị ẩn:** người xem công khai không thấy báo cáo bị ẩn (lọc như trước, trừ bộ lọc "Tranh cãi (bị ẩn)" mà admin và người liên quan vẫn xem được).
- **Thống kê + nhật ký chỉ dành cho quản trị:** `GET /api/reports/insights` và `GET /api/audit` trả 403 khi không phải ADMIN. Nhật ký: admin xem TẤT CẢ sự kiện (không lọc theo người gọi), người thường chỉ xem sự kiện của chính mình (`listAuditAndSecurity` trong `audit.js` nhận thêm cờ `isAdmin`).
- **Giới hạn gửi (rate limit) tính theo người, không tính chung:** trước đây mọi yêu cầu ẩn danh chung một khóa `read:null`; nay khóa là `userId` nếu đã đăng nhập, còn không thì `ip:<địa chỉ IP>` (`rateKey` trong `app.js`), áp cho đọc/sửa/tạo báo cáo/tạo bình luận/giữ hàng. Giới hạn vẫn như cũ (đọc 180/phút, sửa 45/phút, tạo báo cáo 12/phút).
- **Chữ lỗi trả về đã viết lại bằng tiếng Việt thường ngày** (không còn mã kỹ thuật trong câu báo lỗi gửi về trình duyệt); `services.js` cũng viết lại câu dự phòng chấm điểm thành "Điểm tin cậy tạm tính theo quy tắc có sẵn." và "Đang thống kê bằng cách dự phòng."
