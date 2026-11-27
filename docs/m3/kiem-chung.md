# Chạy lại kiểm chứng M3

Cần Node.js 24, Python 3.12, Docker Compose và OpenSSL. Chạy từ thư mục gốc dự án. Cấu hình dùng project QA riêng, hộp thư local và cổng DB local. Biến môi trường đã export được ưu tiên khi Node đọc `.env`.

```sh
sh docker/init-env.sh
npm ci --prefix frontend
npm ci --prefix backend
cd frontend
npx prisma generate
npx next typegen
npm run lint
npm run typecheck
npm test
npx playwright install --with-deps chromium --only-shell
cd ..
python3 -B -m unittest discover -s AI
export APP_PORT=3111 MAILPIT_PORT=8035 TEST_DB_PORT=55432
export COMPOSE_PROJECT_NAME=flood-map-m3
export SMTP_HOST=mailpit SMTP_PORT=1025 EMAIL_USER= EMAIL_PASS=
docker compose -f compose.yaml -f compose.test.yaml up -d --build --wait
node --env-file=.env docker/test-backend.mjs
node docker/smoke.mjs
cd frontend
npm run test:e2e
npm run lighthouse
LIGHTHOUSE_URL=http://localhost:3111/ LIGHTHOUSE_AUTH=true LIGHTHOUSE_OUTPUT=../output/m3/lighthouse-local-map npm run lighthouse
cd ..
docker compose -f compose.yaml -f compose.test.yaml down
```

Test PostgreSQL tự tạo schema riêng, kiểm tra migration chạy lặp và xóa schema cuối bài test. Smoke HTTP/Playwright/Lighthouse dùng tài khoản QA mới, có thể để lại các tài khoản và audit log trong volume QA. Browser test và smoke nên chạy theo thứ tự để tôn trọng rate limit đăng ký.

Lighthouse mặc định đo mobile trên trang `/login` với Chromium headless. Chế độ `LIGHTHOUSE_AUTH=true` chỉ tự tạo tài khoản ở localhost, sau đó đo trang bản đồ bằng phiên đó. Mỗi lượt tạo báo cáo HTML và JSON, ghi URL đích, thời điểm và điểm số. Điểm phụ thuộc mạng, CPU và ảnh tile bên ngoài. Báo cáo tự động cần đi kèm kiểm tra bàn phím và thao tác thực tế.

Workflow `.github/workflows/ci.yml` chạy các bước tương ứng trên runner mới với dịch vụ QA trên loopback và tài khoản thử nghiệm. Artifact `m3-quality-evidence` có thời hạn 14 ngày. Thư mục báo cáo thô `output/m3/` được Git bỏ qua. Chỉ đưa bản tóm tắt đã lược dữ liệu nhận dạng vào Git và chạy lại CI trên commit được chọn trước khi nộp. Xem [kết quả công khai M3](ket-qua.md).
