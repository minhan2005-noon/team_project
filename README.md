# Bản đồ điểm ngập

Người đi đường mở web là thấy bản đồ ngay, đánh dấu vị trí ngập mà không cần đăng nhập; báo cáo mới vào hàng đợi để quản trị viên duyệt rồi mới hiện công khai. Người đã đăng nhập xác minh báo cáo của nhau. Bản đồ hiển thị mức nước do người báo ước lượng, thời điểm ghi nhận và điểm tin cậy. Dịch vụ chấm điểm dùng lượt xác minh và độ mới của báo cáo. Ảnh tải lên được so sánh theo nội dung tệp để nhận ra bản sao giống hệt.

## Chạy trên máy bằng Docker

Cần Docker Engine có Compose v2 trở lên và OpenSSL. Trong thư mục gốc, chạy:

```sh
sh docker/init-env.sh
docker compose up -d --build --wait
```

Mở [bản đồ](http://localhost:3100), mở **Báo điểm ngập** và chọn vị trí trên bản đồ (không cần đăng nhập; báo cáo vào hàng đợi để quản trị viên duyệt ở trang `/admin`). Đăng nhập bằng tài khoản quản trị để duyệt báo cáo. Dùng tài khoản thứ hai để xác minh. Khi thử **Quên mật khẩu**, mã được gửi đến [hộp thư Mailpit trên máy](http://localhost:8025). Nếu thay đổi cổng trong `.env`, hãy dùng cổng mới khi mở hai địa chỉ trên.

Dữ liệu ứng dụng nằm trong volume PostgreSQL `pgdata`. Lệnh `docker compose down` dừng ứng dụng và giữ volume. Khởi động lại bằng `docker compose up -d --wait`.

Để xem ba điểm minh họa ở Quận 6, có thể nạp bộ dữ liệu có nhãn **Dữ liệu mẫu** bằng lệnh sau. Mặc định bản đồ chỉ hiện báo cáo người dùng đã gửi.

```sh
docker compose exec -T db psql -v ON_ERROR_STOP=1 -U flood -d flood < database/seed-demo.sql
```

## Các thành phần

| Phần | Vai trò |
| --- | --- |
| [Frontend](frontend/README.md) | Giao diện Next.js, bản đồ Leaflet, Better Auth và gửi OTP qua SMTP. Trình duyệt gọi API cùng địa chỉ với trang web. |
| [Mobile iOS](mobile/README.md) | Ứng dụng Expo xem và báo điểm ngập, dùng chung API và tài khoản với web. |
| [Backend](backend/README.md) | Xác thực phiên, phân quyền báo cáo và phiếu xác minh, lưu ảnh, lấy điểm tin cậy. |
| [AI](AI/README.md) | Tính điểm từ số phiếu và độ mới, đánh dấu báo cáo cần ẩn. |
| [Database](database/README.md) | PostgreSQL lưu tài khoản, phiên, báo cáo, phiếu và ảnh. |
| [Docker và môi trường](docker/README.md) | Khởi tạo khóa local, chạy migration, vận hành và kiểm thử tích hợp. |
| [firmware] | dự kiến sẽ nâng cấp thêm |
Ảnh chụp không tự cung cấp số đo độ sâu. Mức nước hiển thị là số liệu người dùng nhập. Chức năng tìm đường và nền bản đồ cần kết nối đến các nhà cung cấp bản đồ bên ngoài.

## Chất lượng và bàn giao M3

Production hiện tại ở https://teamproject-sand.vercel.app. Phần chuẩn bị M3, phạm vi freeze và các mục còn chờ nằm trong [feature freeze](docs/m3/feature-freeze.md). Nhận xét nhóm khác ghi ở [review chéo](docs/m3/review-cheo.md); lịch sử AI ở [AI_LOG](AI_LOG.md).

Trong `frontend/` chạy `npm ci`, `npx prisma generate`, `npx next typegen`, rồi `npm run lint`, `npm run typecheck`, `npm test`. Test tích hợp cần Docker QA với PostgreSQL thật. Xem [cách kiểm chứng M3](docs/m3/kiem-chung.md). Lighthouse HTML/JSON, log kiểm tra và báo cáo browser được tạo trong `output/m3/`.
