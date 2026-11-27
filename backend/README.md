# Backend bản đồ ngập

Phần bảo mật do **Phát Nguyễn** bổ sung trên nhánh `feature/Phat-Nguyen/web-security-hardening` được mô tả trong [SECURITY.md](SECURITY.md), gồm vấn đề, biện pháp, kiểm thử và điều kiện vận hành.

Phần bảo vệ dữ liệu trên nhánh `feature/Phat-Nguyen/privacy-protection` được mô tả trong [PRIVACY.md](PRIVACY.md), gồm ảnh mới/cũ, dữ liệu API, chatbot và báo cáo QA.

Người phụ trách của nhóm là Phát. Dịch vụ Node.js nhận yêu cầu từ Next.js qua đường dẫn cùng origin `/api/reports`. Backend xác minh phiên, đọc và ghi PostgreSQL, sau đó lấy điểm tin cậy từ dịch vụ AI. Yêu cầu có phiên hết hạn trả HTTP 401. Thành viên được sửa hoặc xoá báo cáo của chính mình. Quản trị viên được kiểm duyệt và thay đổi báo cáo theo vai trò.

## Phân quyền theo vai trò (M2, 26/11/2026)

Hai vai trò gồm `MEMBER` mặc định và `ADMIN` quản trị viên. Vai trò lưu tại `user.role` theo `frontend/prisma/migrations/roles.sql`. Better Auth khai báo trường vai trò với `input: false`, nên việc cấp quyền quản trị thực hiện qua tài khoản quản trị cơ sở dữ liệu. Compose chạy `roles.sql` sau `auth.sql`.

Backend lấy vai trò từ phiên hoặc từ frontend đã xác thực qua khóa nội bộ. Chỉ giá trị `ADMIN` được cấp quyền quản trị. Quản trị viên được xem báo cáo ẩn, sửa/xoá báo cáo, đổi trạng thái và xoá bình luận để kiểm duyệt. Sửa nội dung bình luận vẫn dành cho tác giả. Các thay đổi quản trị ghi `byAdmin: true` vào audit cùng giao dịch. Kiểm thử nằm trong `backend/test/api.test.js` và `backend/test/roles.test.js`.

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
| `PATCH /api/reports/:id/resolve` | Đổi trạng thái báo cáo, trả `{report}` với quyền thao tác của người đang đăng nhập |
| `GET /api/reports/:id/comments?limit=50&cursor=…` | Lấy `{comments, nextCursor}`, mới nhất trước |
| `POST /api/reports/:id/comments` | Gửi bình luận cập nhật hiện trường (tối đa 500 ký tự) |
| `PATCH /api/reports/:id/comments/:commentId` | Tác giả sửa bình luận của mình, trả `{comment}` |
| `DELETE /api/reports/:id/comments/:commentId` | Tác giả xoá bình luận của chính mình |
| `GET /api/shop` | Lấy danh sách điểm lấy đồ, sản phẩm, tồn kho thực và phiếu giữ hàng 30 phút của người dùng |
| `POST /api/shop/reservations` | Giữ hàng 30 phút nguyên tử với khoá `FOR UPDATE` (trả mã `RSV-XXXXXX`) |
| `DELETE /api/shop/reservations/:id` | Hủy phiếu giữ hàng và hoàn trả tồn kho |
| `GET /api/audit` | Xem nhật ký cá nhân, bộ đếm, trạng thái bảo mật và `nextCursor` để đọc tiếp |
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

Khi tạo báo cáo, gửi `latitude`, `longitude`, `address`, `waterLevelCm` và các trường tuỳ chọn `description`, `photoData`. Mức nước là số nguyên từ 0 đến 500 cm. Tên địa điểm tối đa 300 ký tự và mô tả tối đa 2.000 ký tự. Máy chủ kiểm tra dữ liệu bằng Zod. Trường `photoData` nhận data URL base64 của tệp JPEG, PNG hoặc WebP tối đa 2 MiB. Ảnh được loại metadata và giới hạn kích thước trước khi lưu. Khi sửa báo cáo, gửi `photoData: null` hoặc `photoUrl: ""` để gỡ ảnh. Liên kết ảnh ngoài bị từ chối theo chính sách bảo vệ dữ liệu trong [PRIVACY.md](PRIVACY.md).

Nội dung khi bỏ phiếu là `{"verdict":"DUNG"}` hoặc `{"verdict":"SAI"}`. Báo cáo trả về có lượt xác nhận/phản đối, `myVerdict`, `isOwner`, `trustScore`, `hidden` và `duplicatePhoto`. Tác giả và người đã xác minh vẫn đọc được báo cáo bị ẩn để có thể điều chỉnh. Mỗi người có một phiếu cho mỗi báo cáo, tạo trùng trả HTTP 409. Backend đặt khoá theo báo cáo, chấm điểm trong giao dịch và hoàn tác khi dịch vụ chấm điểm gặp lỗi. Endpoint lỗi trả JSON `{"error":"…"}`.

## Cập nhật hiện trường — Phát Nguyễn

Mỗi trang bình luận trả từ 1 đến 50 mục, mặc định 50. Dùng `nextCursor` để tải tiếp bình luận cũ. Giá trị `null` báo đã hết danh sách. Thứ tự ổn định khi nhiều bình luận có cùng thời điểm tạo.

Gửi `{"content":"…"}` khi tạo hoặc sửa. Backend kiểm tra tác giả khi sửa hoặc xoá và ghi `COMMENT_UPDATE` khi nội dung thay đổi. Giao diện chi tiết điểm ngập cho phép sửa bình luận của mình và tải thêm bình luận cũ. Kiểm thử PostgreSQL bao phủ quyền sở hữu, dữ liệu không hợp lệ, phân trang trùng thời điểm và nhật ký sửa.

## Nhật ký hoạt động cá nhân — Phát Nguyễn

`GET /api/audit` đọc sự kiện của tài khoản đang đăng nhập. Dùng `action` để lọc loại sự kiện, ví dụ `REPORT_CREATE`, và `status` để lọc `SUCCESS`, `BLOCKED` hoặc `ERROR`. `from` và `to` dùng định dạng `YYYY-MM-DD` theo UTC và bao gồm cả hai ngày. Mỗi trang trả tối đa `limit` sự kiện, mặc định 40 và hỗ trợ từ 1 đến 100. Gửi `nextCursor` trong tham số `cursor` để đọc trang tiếp theo với cùng bộ lọc. Giá trị `null` báo đã hết danh sách.

Các bộ đếm trong `summary` vẫn tính trên toàn bộ nhật ký cá nhân. Giao diện **Bảo mật & Audit** hiển thị bộ lọc và nút xem sự kiện cũ hơn. Kiểm thử PostgreSQL bao phủ trùng thời điểm, sự kiện mới chèn giữa hai trang, ranh giới ngày UTC và cách ly giữa các tài khoản.

## Kiểm thử

Trong `backend/`, chạy `npm test`. Đặt `TEST_DATABASE_URL` trỏ đến PostgreSQL kiểm thử để chạy bộ tích hợp. Bộ này tự tạo một schema riêng, áp dụng SQL, mô phỏng phản hồi Better Auth và AI, rồi kiểm tra CRUD, phân trang, bỏ phiếu đồng thời, ngưỡng ẩn, ảnh, rollback và cascade qua HTTP. Schema tạm được xoá cuối bài kiểm tra. Nếu thiếu URL kiểm thử, bài tích hợp hiển thị trạng thái bỏ qua.

## Giữ hàng và hoàn tồn kho — Phát Nguyễn

- Tạo phiếu giữ hàng trả HTTP 404 khi sản phẩm hoặc điểm lấy đồ đã ngừng hoạt động. Nếu hai người giữ món cuối cùng, một người nhận HTTP 201 và người còn lại nhận HTTP 409.
- Hủy một phiếu còn hạn trả HTTP 204. Nếu phiếu đã quá 30 phút, yêu cầu hủy trả HTTP 409 và phiếu được ghi là `EXPIRED`. Khi hủy, đọc danh mục hoặc giữ hàng đồng thời, PostgreSQL chỉ hoàn kho một lần cho mỗi phiếu.
- Bộ kiểm thử PostgreSQL chạy các tình huống trên qua HTTP, gồm giữ lại sản phẩm sau khi phiếu trước đó hết hạn. Giao diện Mua nhanh tiếp tục dùng các đường dẫn và định dạng phản hồi hiện có.

## Bảo mật sâu + nối tín hiệu AI mới (26/11/2026)

- **Fail-closed ở cả hai đầu:** backend đã fail-closed từ trước (thiếu `INTERNAL_API_SECRET` thì mọi gọi nội bộ trả 503); nay AI cũng fail-closed — thiếu secret thì `POST /score` và `/insights` trả 401, chỉ `GET /health` còn mở và báo `authProtected: false`. Trong Compose secret là biến bắt buộc nên không ảnh hưởng chạy Docker; chạy `python3 server.py` tay mà không đặt secret thì chấm điểm sẽ bị từ chối.
- **Chống giả IP:** `extractContext` chỉ tin `X-Forwarded-For` khi peer trực tiếp là proxy của mình (loopback hoặc IP private trong mạng Docker). Client nối thẳng tới backend không giả được IP để né rate limit pre-auth.
- **Kiểm tra session hết hạn:** `currentUser` kiểm tra thêm `session.expiresAt` từ Better Auth, không chỉ tin có user object.
- **Audit trail thật:** `GET /api/audit` không còn ghi cứng `immutableAuditTrail: true` mà kiểm tra trigger `audit_log_immutable_trg` trong DB.
- **Tín hiệu AI mới:** `selectReport` gửi thêm cho AI tọa độ, phiếu 6 giờ gần nhất (`confirmRecent`/`disputeRecent`) và lịch sử tác giả (`authorPriorConfirm`/`authorPriorDispute`, tính trên các báo cáo khác của cùng tác giả). `withScores` chuyển tiếp các trường này và trả thêm `nearbyCount`, `authorReputation` cho frontend. Khi AI chết, `localScoreReports` trong `services.js` tính dự phòng bằng đúng luật scoring v2 (bản sao tay, tham chiếu là test trong `AI/test_scoring.py`).

## Trạng thái điểm ngập — Phát Nguyễn

Gửi `{"status":"RESOLVED"}` để đánh dấu đã rút nước. Tác giả và quản trị viên có thể thực hiện ngay. Thành viên cộng đồng cần có phiếu `DUNG` của mình và báo cáo cần ít nhất 3 phiếu `DUNG`. Tác giả và quản trị viên được mở lại cảnh báo bằng `{"status":"ACTIVE"}`. Backend trả HTTP 403 nếu người gọi thiếu quyền.

API danh sách, chi tiết và thao tác báo cáo trả `canResolve` và `canReopen` theo quyền của tài khoản đang đăng nhập. Giao diện dùng hai cờ này để hiện đúng nút. Yêu cầu lặp lại cùng trạng thái trả báo cáo hiện tại. Mỗi lần đổi trạng thái ghi một sự kiện `REPORT_RESOLVE` chứa trạng thái trước và sau. Kiểm thử PostgreSQL bao phủ quyền tác giả, ngưỡng xác nhận, lọc theo trạng thái và hai yêu cầu cập nhật đồng thời.
