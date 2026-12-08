# Bản đồ điểm ngập do người dân báo

## Giới thiệu

Mưa lớn gây ngập ở nhiều tuyến đường, nhưng người đi đường thường chỉ biết
điểm ngập khi đã tới nơi. **Bản đồ điểm ngập** là ứng dụng web giúp người dân
báo điểm ngập mình gặp trên đường và xem các điểm ngập xung quanh theo thời
gian thực, để chủ động chọn đường đi khác an toàn hơn.

Người đi đường mở web là thấy bản đồ ngay, đánh dấu vị trí ngập mà **không
cần đăng nhập**; báo cáo mới vào hàng đợi để quản trị viên duyệt rồi mới hiện
công khai, hạn chế báo cáo sai. Người đã đăng nhập xác minh báo cáo của nhau
bằng phiếu Đúng/Sai, hoặc xác nhận tại chỗ bằng GPS khi đang đứng gần điểm
ngập. Bản đồ hiển thị mức nước do người báo ước lượng, thời điểm ghi nhận và
điểm tin cậy của từng báo cáo. Dịch vụ chấm điểm dùng lượt xác minh và độ mới
của báo cáo để quyết định báo cáo nào đáng tin và báo cáo nào cần ẩn.

Ứng dụng còn có: vùng hay ngập (gom các báo cáo gần nhau), dự báo thời gian
nước rút, bản tin ngập buổi sáng do AI tổng hợp, chatbot "Giọt Nhỏ" trả lời
câu hỏi về ngập, tìm kiếm địa điểm và chỉ đường tránh ngập, báo nhanh một
chạm, cùng ứng dụng iOS chạy qua Expo Go dùng chung dữ liệu với web.

Đây là đồ án nhóm môn **PHY10615 — Phát triển ứng dụng web**, học kỳ 1
năm học 2026–2027. Sản phẩm đang chạy production tại
https://teamproject-sand.vercel.app.

### Công nghệ chính

- **Frontend:** Next.js 16, Leaflet, Tailwind CSS, Better Auth (đăng nhập,
  OTP quên mật khẩu), Prisma.
- **Backend:** Node.js (Express), chạy trên Railway.
- **Database:** PostgreSQL trên Neon.
- **AI:** mô hình chấm điểm bằng Python, chatbot dùng Groq.
- **Mobile:** ứng dụng iOS bằng Expo/React Native, dùng chung API với web.
- **Deploy:** Vercel (web) + Railway (backend) + Neon (database).

## Thành viên nhóm

Nhóm **APQTN_team** — 5 thành viên.

| STT | Họ tên | MSSV | Vai trò |
| --- | --- | --- | --- |
| 1 | Hoàng Minh Ân | 23137001 | Frontend + app ios, nhóm trưởng |
| 2 | Nguyễn Trọng Phát | 23130195 | Backend + Auth |
| 3 | Nìm Nguyễn Quán Quân | 23130211 | Database |
| 4 | Nguyễn Ngọc Tuấn | 23137021 | AI mô hình + Chatbot |
| 5 | Trần Thanh Ngọc | 23130178 | Môi trường + Tester + Docker + Deploy |

## Bảng nhiệm vụ thành viên

| Thành viên | Nhiệm vụ chính | Việc đã làm / Kết quả |
| --- | --- | --- |
| Hoàng Minh Ân | Frontend; điều hành, quản lý nhóm | Giao diện web theo mẫu thiết kế mới (nền gradient xanh-mint, header và sidebar kính, ghim tròn hiển thị số cm, linh vật giọt nước); bản đồ công khai không cần đăng nhập; form báo điểm ngập ẩn danh; tìm kiếm địa điểm và chỉ đường; báo nhanh một chạm; xác nhận tại chỗ bằng GPS; vùng hay ngập; dự báo rút nước; bản tin ngập buổi sáng. Quản lý nhóm, mở và merge PR, giữ nhịp phát triển theo từng món một. |
| Phát | Backend + Auth; ứng dụng iOS | API và xác thực bằng Better Auth (đăng nhập, quên mật khẩu bằng OTP, phân quyền quản trị); backend chạy trên Railway; hai chức năng CRUD chính (báo cáo điểm ngập, xác minh báo cáo); sửa lỗi đăng nhập/quên mật khẩu. Ứng dụng iOS bằng Expo: xem bản đồ, báo ngập, xác minh, chạy trên iPhone thật qua Expo Go. |
| Quân | Database | Thiết kế schema Prisma và migration: bảng tài khoản, phiên, báo cáo, phiếu xác minh, ảnh, xác nhận tại chỗ, cảnh báo; tạo project Neon và nối `DATABASE_URL` cho production; migration thêm tên và số điện thoại người báo. |
| Tuấn | AI mô hình + Chatbot | Mô hình chấm điểm báo cáo (logistic regression trên 10 đặc trưng, train từ 3.000 mẫu tổng hợp) và luật chấm điểm dự phòng khi AI chưa deploy; chatbot "Giọt Nhỏ" trả lời ngắn gọn đúng câu hỏi, dùng Groq (model chính `openai/gpt-oss-120b`, fallback `qwen/qwen3.8-27b`), giới hạn 10 câu/phút, có fallback bot local. |
| Ngọc | Môi trường + Tester + Docker + Deploy | Docker Compose chạy đủ 6 service (db, migrate, ai, backend, mailpit, frontend); deploy Vercel và Railway; viết test case, chạy CI (lint, typecheck, test frontend/backend/AI, Playwright, Lighthouse); sửa lỗi bản đồ trắng do CSP chặn tile; theo dõi chất lượng trước showcase. |

# Bản đồ điểm ngập

Người đi đường mở web là thấy bản đồ ngay, đánh dấu vị trí ngập mà không cần đăng nhập; báo cáo mới vào hàng đợi để quản trị viên duyệt rồi mới hiện công khai. Người đã đăng nhập xác minh báo cáo của nhau. Bản đồ hiển thị mức nước do người báo ước lượng, thời điểm ghi nhận và điểm tin cậy. Dịch vụ chấm điểm dùng lượt xác minh và độ mới của báo cáo.

## Chạy trên máy bằng Docker

Cần Docker Engine có Compose v2 trở lên và OpenSSL. Trong thư mục gốc, chạy:

```sh
sh docker/init-env.sh
docker compose up -d --build --wait

Mở bản đồ, mở Báo điểm ngập và chọn vị trí trên bản đồ (không cần đăng nhập; báo cáo vào hàng đợi để quản trị viên duyệt ở trang /admin). Đăng nhập bằng tài khoản quản trị để duyệt báo cáo. Dùng tài khoản thứ hai để xác minh. Khi thử Quên mật khẩu, mã được gửi đến hộp thư Mailpit trên máy. Nếu thay đổi cổng trong .env, hãy dùng cổng mới khi mở hai địa chỉ trên.

Dữ liệu ứng dụng nằm trong volume PostgreSQL pgdata. Lệnh docker compose down dừng ứng dụng và giữ volume. Khởi động lại bằng docker compose up -d --wait.

Để xem ba điểm minh họa ở Quận 6, có thể nạp bộ dữ liệu có nhãn Dữ liệu mẫu bằng lệnh sau. Mặc định bản đồ chỉ hiện báo cáo người dùng đã gửi.

sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U flood -d flood < database/seed-demo.sql
Các thành phần
Phần	Vai trò
Frontend	Giao diện Next.js, bản đồ Leaflet, Better Auth và gửi OTP qua SMTP. Trình duyệt gọi API cùng địa chỉ với trang web.
Mobile iOS	Ứng dụng Expo xem và báo điểm ngập, dùng chung API và tài khoản với web.
Backend	Xác thực phiên, phân quyền báo cáo và phiếu xác minh, lưu ảnh, lấy điểm tin cậy.
AI	Tính điểm từ số phiếu và độ mới, đánh dấu báo cáo cần ẩn.
Database	PostgreSQL lưu tài khoản, phiên, báo cáo, phiếu và ảnh.
Docker và môi trường	Khởi tạo khóa local, chạy migration, vận hành và kiểm thử tích hợp.
[firmware]	dự kiến sẽ nâng cấp thêm
Chất lượng và bàn giao M3

Production hiện tại ở https://teamproject-sand.vercel.app. Phần chuẩn bị M3, phạm vi freeze và các mục còn chờ nằm trong feature freeze. Nhận xét nhóm khác ghi ở review chéo; lịch sử AI ở AI_LOG.

Trong frontend/ chạy npm ci, npx prisma generate, npx next typegen, rồi npm run lint, npm run typecheck, npm test. Test tích hợp cần Docker QA với PostgreSQL thật. Xem cách kiểm chứng M3. Lighthouse HTML/JSON, log kiểm tra và báo cáo browser được tạo trong output/m3/.
