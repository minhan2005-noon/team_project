# Chạy hệ thống bằng Docker

Từ thư mục gốc, chạy `sh docker/init-env.sh`, sau đó `docker compose up -d --build --wait`. Script tạo `.env` với mật khẩu PostgreSQL và khóa Better Auth ngẫu nhiên. Chạy lại script sẽ giữ cấu hình đã tạo. Docker dùng file ở gốc dự án, độc lập với `frontend/.env`.

| Dịch vụ | Địa chỉ trong Docker | Mục đích |
| --- | --- | --- |
| frontend | `frontend:3000` | Mở http://localhost:3100 trên máy |
| backend | `backend:4000` | API báo cáo, kiểm tra phiên qua frontend |
| ai | `ai:8000` | Chấm điểm từng lô báo cáo |
| db | `db:5432` | Cơ sở dữ liệu `flood`, người dùng `flood` |
| migrate | chạy một lần khi khởi động | Áp dụng SQL theo thứ tự auth, báo cáo và ảnh |
| mailpit | `mailpit:1025` | SMTP nội bộ, hộp thư thử ở http://localhost:8025 |

Hai cổng web chỉ lắng nghe trên máy hiện tại. Đổi `APP_PORT` hoặc `MAILPIT_PORT` trong `.env` nếu bị trùng cổng, sau đó chạy lại Compose. URL đăng nhập được tính theo `APP_PORT`. Khởi tạo mật khẩu bằng script hoặc dùng mật khẩu dạng hex vì Compose chèn mật khẩu vào URL kết nối DB. Volume PostgreSQL dùng mật khẩu đã khởi tạo ở lần đầu.

## Kiểm tra

```sh
docker compose ps -a
docker compose logs --tail=50 frontend backend ai migrate
docker compose exec db psql -U flood -d flood -c '\dt'
```

`migrate` ở trạng thái `Exited (0)` khi chạy thành công. Để dừng ứng dụng nhưng giữ dữ liệu, dùng `docker compose down`.

Bài kiểm thử tích hợp tạo năm tài khoản dùng một lần và gửi email vào Mailpit. Có thể chạy với một volume riêng, từ thư mục gốc, với Node.js 22 trở lên:

```sh
export APP_PORT=3111 MAILPIT_PORT=8035 COMPOSE_PROJECT_NAME=flood-map-qa
docker compose up -d --build --wait
node docker/smoke.mjs
docker compose down
unset APP_PORT MAILPIT_PORT COMPOSE_PROJECT_NAME
```

Bài kiểm thử đi qua HTTP của Next.js đến các dịch vụ thật, gồm báo cáo kèm ảnh, phân quyền, phiếu xác minh, điều kiện ẩn và hiện lại, và đổi mật khẩu qua email. Dữ liệu kiểm thử nằm trong volume của project QA. GitHub Actions dùng môi trường mới cho mỗi lượt chạy. Ngoài ra, các ca kiểm tra điểm có thể chạy độc lập bằng `python3 -m unittest discover -s AI`.

## Khi triển khai ngoài máy

Compose này dành cho chạy local. Khi đưa lên máy chủ, cần cấu hình domain HTTPS, URL công khai của Better Auth, thông tin PostgreSQL bền vững và SMTP nhận thư thật. Backend và AI cần kết nối qua mạng nội bộ. Nếu chỉ đưa frontend lên Vercel, đặt `BACKEND_URL` tới backend đã triển khai và cấu hình `AUTH_BASE_URL` bên backend tới frontend đó. Dùng `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM` và thông tin xác thực theo nhà cung cấp mail. Cấu hình vận hành từng máy được lưu trong `he_thong_moi_truong/`.
