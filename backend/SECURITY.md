# Bảo mật web — Phát Nguyễn

Nhánh `feature/Phat-Nguyen/web-security-hardening` bổ sung bảo vệ cho bản tổng hợp backend. Phạm vi rà soát ngày 26/11/2026 gồm trình duyệt → Next.js → Node.js → PostgreSQL, email OTP và dịch vụ bản đồ. Bảng dưới mô tả các vấn đề được xác nhận trong mã nguồn và thay đổi tương ứng.

## Các thay đổi

| Vấn đề | Xử lý | Kiểm thử |
| --- | --- | --- |
| Lỗi ghi audit bị bỏ qua, PostgreSQL có thể hoàn tác nhưng API vẫn trả thành công | Các thao tác thay đổi dữ liệu yêu cầu ghi audit thành công trong cùng giao dịch. Kiểm tra kết quả `COMMIT` | Chủ động gây lỗi audit, xác nhận HTTP 503, dữ liệu còn nguyên, sau khi khôi phục có thể thực hiện lại |
| Proxy ghi dữ liệu chấp nhận yêu cầu thiếu Origin, các endpoint kiểm tra nguồn khác nhau | Dùng chung danh sách origin cấu hình và kiểm tra Fetch Metadata cho cả báo cáo, shop và quản lý phiên, gồm DELETE | Origin thiếu, khác nguồn hoặc `same-site` trả 403. Yêu cầu hợp lệ vẫn hoạt động |
| Giới hạn JSON chỉ dựa vào Content-Length tại một số endpoint | Đếm byte thực khi đọc stream. Proxy nghiệp vụ tối đa 3 MiB với tổng thời gian 20 giây. Quản lý phiên tối đa 1 KiB trong 10 giây | Stream thiếu hoặc khai sai Content-Length vẫn bị giới hạn. Nội dung UTF-8 hợp lệ được giữ nguyên |
| Header của ảnh bị mất khi đi qua Next.js | Chuyển tiếp CSP sandbox, Content-Disposition và Cross-Origin-Resource-Policy | Đọc lại ảnh qua đường dẫn trình duyệt, đối chiếu MIME và header |
| CSP cho phép script inline và eval trong production | Nonce mới cho mỗi trang HTML, `strict-dynamic`, chặn event handler inline. Eval chỉ được bật khi phát triển | Kiểm tra CSP, nonce khác nhau giữa các phản hồi và nonce của script Next.js |
| Dữ liệu X-Forwarded-For có thể do client tự gửi | Next.js bỏ header IP do client cung cấp. Backend chỉ xét metadata forwarded sau xác thực nội bộ và từ peer private hợp lệ, chuẩn hóa IP | Header giả hoặc sai định dạng không thay thế địa chỉ peer khi thiếu điều kiện tin cậy |
| Bộ giới hạn tần suất tăng bộ nhớ theo số actor | Tối đa 2.000 bucket cho mỗi policy, dọn định kỳ, giữ giới hạn actor đang hoạt động khi đầy | Nhiều actor mới không làm vượt trần, policy khác có dung lượng riêng. Người dùng qua proxy có giới hạn riêng |
| Cursor lỗi có thể gây lỗi PostgreSQL | Kiểm tra Base64URL, UTF-8, ngày và ID cho báo cáo, bình luận và audit | Cursor do API sinh vẫn đọc được. Dữ liệu NUL, sai ngày hoặc mã hóa trả 400 |
| Phản hồi dịch vụ bản đồ được đọc vào bộ nhớ không giới hạn | Giới hạn 2 MiB dữ liệu sau giải nén và kiểm tra JSON MIME, giữ timeout và chặn redirect | Phản hồi quá lớn, sai MIME hoặc JSON lỗi bị từ chối |
| Phụ thuộc có cảnh báo bảo mật | Cập nhật Nodemailer lên 10.6.1, dùng Effect 3.22.1 qua override phạm vi `@prisma/config` | `npm audit`, build Prisma/Next.js và gửi OTP qua SMTP cục bộ |

## Kiểm thử lại

Trong `backend/`, đặt `TEST_DATABASE_URL` đến PostgreSQL kiểm thử rồi chạy `npm ci` và `npm test`. Bộ tích hợp tự tạo và xóa schema tạm. Từ thư mục gốc chạy `node --test frontend/test/*.test.mjs` bằng Node.js 24 để kiểm tra CSP và đọc request.

Chạy toàn hệ thống theo README gốc, sau đó chạy `node docker/smoke.mjs` và `node docker/security-smoke.mjs`. Hai chương trình dùng tài khoản kiểm thử riêng. CI chạy thêm PostgreSQL cho kiểm thử giao dịch và thực hiện hai chương trình qua stack Docker.

## Điều kiện vận hành và giới hạn

- Đặt `BETTER_AUTH_URL` đúng origin ứng dụng và dùng các biến Vercel tương ứng cho môi trường preview. Production chỉ tin origin cấu hình. Local Compose hỗ trợ localhost và 127.0.0.1 trên cổng cấu hình.
- CSP nonce cần render động và phản hồi HTML `private, no-store`. Inline style vẫn cần cho Leaflet và các thành phần React. Ảnh HTTPS bên ngoài vẫn được phép theo chức năng báo cáo hiện có.
- Rate limiter nằm trong bộ nhớ của từng process và mất trạng thái khi khởi động lại. Chạy nhiều instance cần giới hạn tập trung hoặc tại reverse proxy. IP trong audit có thể là địa chỉ proxy khi hạ tầng chưa cung cấp nguồn IP đã xác minh.
- Tầng reverse proxy cần ghi đè header IP được cấu hình cho Better Auth trước khi chuyển yêu cầu vào `/api/auth/*`. Việc bỏ header IP trong proxy nghiệp vụ áp dụng cho các API báo cáo và shop.
- HTTPS và chứng chỉ do tầng triển khai quản lý. Khóa nội bộ, khóa Better Auth, tài khoản PostgreSQL và SMTP cần được cấu hình riêng theo môi trường.
- Nhánh `privacy-protection` nhận ảnh tải lên và mã hóa lại để loại metadata. Các liên kết ảnh ngoài cũ được giữ trong DB và bị ẩn trong phản hồi API. Nếu bổ sung tải ảnh từ URL ở phía máy chủ, cần thêm kiểm tra DNS và địa chỉ đích sau mỗi lần chuyển hướng.
- Các giới hạn ảnh và cách phục vụ ảnh cũ được cập nhật trong [PRIVACY.md](PRIVACY.md). Dữ liệu ảnh gốc trong backup vẫn cần chính sách lưu giữ riêng.
- Audit dùng trigger chặn UPDATE và DELETE. Quyền quản trị cơ sở dữ liệu vẫn có khả năng thay đổi cấu trúc hoặc xóa dữ liệu. Đợt rà soát này gồm mã nguồn, phụ thuộc và các kịch bản kiểm thử cục bộ/CI. Kiểm thử xâm nhập trên môi trường production cần phạm vi riêng.

## Tài liệu tham chiếu

- Hướng dẫn nonce và render động của Next.js. [Content Security Policy](https://nextjs.org/docs/app/guides/content-security-policy)
- Kiểm tra Origin và Fetch Metadata. [OWASP CSRF Prevention](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)
- Giới hạn đầu vào, phương thức, MIME và lỗi API. [OWASP REST Security](https://cheatsheetseries.owasp.org/cheatsheets/REST_Security_Cheat_Sheet.html)
- Kiểm tra lỗi và quyền truy cập nhật ký. [OWASP Logging](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html)
- Advisory và bản vá của thư viện. [Nodemailer GHSA-rcmh-qjqh-p98v](https://github.com/nodemailer/nodemailer/security/advisories/GHSA-rcmh-qjqh-p98v), [Nodemailer GHSA-v53p-9fqp-m79j](https://github.com/nodemailer/nodemailer/security/advisories/GHSA-v53p-9fqp-m79j), [Effect GHSA-7589-6fvf-x4pw](https://github.com/Effect-TS/effect/security/advisories/GHSA-7589-6fvf-x4pw)
