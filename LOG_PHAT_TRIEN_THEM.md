# LOG PHÁT TRIỂN THÊM — Bản đồ điểm ngập

Ngày bắt đầu: 27/11/2026 21:25. Người ra lệnh: Ân (user). Làm 10 mục đã đề xuất, ghi log đến đâu làm đến đó. Chỉ đề xuất trước đó, giờ làm thật. Không code ngoài 10 mục này.

## Trạng thái tổng

| # | Mục | Người làm | Trạng thái | Ghi chú |
|---|-----|-----------|------------|---------|
| 1 | Báo cáo thật + train lại AI scoring trên phiếu thật | AI | Xong khung | Pipeline retrain.py + test 26/26 pass trên VM; 0 phiếu thật nên GIỮ model cũ (retrain_report.json), chờ đủ 100 mẫu có nhãn; endpoint export đã xong (W2) |
| 2 | UI admin (nút resolve/sửa/xóa + badge "Cần xác minh") | Frontend | Xong | Nút sửa/xóa/rút nước + xem báo cáo ẩn chỉ hiện khi role ADMIN; badge "Cần xác minh" ở danh sách + panel chi tiết; bản đồ vẫn không vẽ điểm ẩn |
| 3 | Chứng minh Gemini 1 lần gọi thành công (hoặc LLM chỉ khi cần) | Frontend | Xong — ĐÃ CHỨNG MINH | gemini-3.5-flash trả "Chào bạn!" ngày 27/11 ~21:30 (finishReason MAX_TOKENS, 136 token); gemini-3.8-flash timeout 120s, chưa chứng minh được riêng 3.8; route /api/chat không sửa vì chuỗi fallback đã hoạt động đúng |
| 4 | Map Performance 78 → ≥80 | Frontend | Xong từ trước | FloodMap đã lazy-load next/dynamic ssr:false từ trước; vẫn ghi 78 cũ, chờ đo lại Lighthouse, không bịa điểm mới |
| 5 | Thay 3 điểm [DỮ LIỆU MẪU] bằng dữ liệu thật | Frontend + DB | Xong (chuẩn bị) | seed-demo.sql opt-in (chỉ chèn khi SET app.seed_demo = 'on'); SQL xóa 3 điểm mẫu trong comment đầu file + README; CHỈ chạy sau khi có 1 báo cáo thật (N3 chưa xong); compose.yaml vốn không mount seed nên không có cờ seed để tắt |
| 6 | Cảnh báo ngập mới gần vị trí/tuyến hay đi | Backend + Frontend | Xong | Backend xong (W2, test 22/22) + badge trong app xong (W3, hiện "đang chờ backend" khi API 404/503); compose.yaml đã mount alerts.sql (W3 bổ sung, chạy sau photos.sql); mail production cần thêm biến SMTP trên Railway |
| 7 | Chatbot điều khiển bản đồ | Frontend | Xong | Intent flood_route_to mới; lấy GPS làm điểm đi, routing.ts + OSRM + vùng đệm 60/100/150m, trả action routeFrom/routeTo để FloodApp vẽ tuyến; test chatbot.test.ts 4 test mới, vitest 10/10 pass |
| 8 | Ước lượng mức nước từ ảnh | AI + Backend | Xong khung | Khung AI xong (W1) + backend lưu nhãn ảnh xong (W2, cột reportedWaterLevelCm); chưa train được vì chỉ có 3 ảnh mẫu, cần 200 ảnh có nhãn |
| 9 | Đối chiếu dữ liệu chính thức (dự báo mưa Open-Meteo) | Frontend | Xong | Open-Meteo curl HTTP 200 (dự báo mưa theo giờ TP.HCM); RainForecast hiện 6 giờ tới, ghi rõ nguồn; dữ liệu ngập thành phố chưa có API mở, không bịa nguồn |
| 10 | PWA/offline | Frontend | Xong | manifest.json + sw.js (cache tile Esri/OSM stale-while-revalidate, tối đa 200 tile) + outbox localStorage (tối đa 20 báo cáo, tự đồng bộ khi có mạng); SW chỉ đăng ký phía client ở production |

## Nhật ký theo giờ (ghi khi xong từng mục)

- 27/11 21:25 — Bắt đầu. Lập log + khảo sát cấu trúc project.
- 27/11 21:28 — Đã chia 3 worker chạy song song, mỗi worker sở hữu file riêng: W1 AI (AI/*: mục 1 + 8), W2 Backend (backend/* + database/*.sql mới: mục 6 + export + nhãn ảnh), W3 Frontend (frontend/* + seed-demo.sql + compose.yaml cờ seed: mục 2, 3, 4, 5, 6-giao diện, 7, 9, 10). Hợp đồng giao diện W1-W2: GET /api/admin/export-votes trả {exportedAt, reports, votes, labels}.
- 27/11 21:33 — W1 (AI) xong mục 1 + 8: retrain.py, export_sample_empty.json, test_fixtures/synthetic_export.json, retrain_report.json (0 mẫu thật, GIỮ model cũ), test_retrain.py (12 test mới), water_estimator.py, build_photo_dataset.py, server.py (+POST /estimate-water 503 fail-closed), AI/README.md. Kiểm chứng VM: python3 -B -m unittest test_scoring test_retrain 26/26 pass; model.json SHA-256 không đổi. Chờ user: python3 -B -m unittest -v trong AI/; khi backend xong endpoint export thì chạy python3 retrain.py <file-export.json>.
- 27/11 21:37 — W2 (Backend) xong mục 6 + export + nhãn ảnh (mục 8): database/alerts.sql, backend/src/alerts.js, mail.js (SMTP stdlib, không thêm dependency), app.js, reports.js, photos.js, validation.js, test/alerts.test.js + mail.test.js, backend/README.md, database/README.md. Kiểm chứng VM: node --check pass 16 file; suite backend trên PostgreSQL 16 thật 22/22 pass; alerts.sql chạy lại 3 lần exit 0; end-to-end HTTP + SMTP giả nhận đúng 1 mail. Ghi chú: mail backend đọc SMTP_HOST/SMTP_PORT/EMAIL_USER/EMAIL_PASS/SMTP_FROM (giống frontend); hidden trong export tính theo luật DB (SAI-DUNG >= 3); photoId = reportId; compose.yaml chưa mount alerts.sql (đã nhờ W3 bổ sung); mail production cần cấu hình SMTP trên Railway.
- 27/11 21:41 — W3 (Frontend) xong mục 2, 3, 4, 5, 6-giao diện, 7, 9, 10 + bổ sung mount alerts.sql vào compose.yaml: FloodApp.tsx (UI admin, badge cảnh báo, dự báo mưa, outbox), FloodList.tsx (badge Cần xác minh), chatbot.ts (intent flood_route_to) + chatbot.test.ts (4 test), useReports.ts (flushOutbox/outboxCount), layout.tsx (manifest + đăng ký SW), alerts.ts, rainForecast.ts, offlineOutbox.ts, AlertBadge.tsx, RainForecast.tsx, ServiceWorkerRegister.tsx, public/manifest.json + sw.js + icon.svg, api/alerts + api/alert-subscriptions (proxy), frontend/README.md, seed-demo.sql (opt-in), compose.yaml (mount alerts.sql sau photos.sql). Kiểm chứng VM: Gemini gemini-3.5-flash thành công thật ("Chào bạn!", 27/11 ~21:30), 3.8-flash timeout 120s; Open-Meteo curl HTTP 200; transpile 19/19 file OK; tsc -p src/lib exit 0; vitest chatbot+routing 10/10 pass; node --check sw.js OK; manifest parse OK; compose.yaml parse PyYAML OK. Chờ user: npm install, npx tsc --noEmit, npm test, npm run build trong frontend/; đo lại Lighthouse; tạo 1 báo cáo thật rồi mới chạy SQL xóa điểm mẫu; test PWA theo README.
- 27/11 21:41 — Đợt phát triển thêm hoàn tất: cả 10 mục đã làm xong (mục 1 + 8 chỉ xong khung vì thiếu dữ liệu thật; mục 3 chứng minh được bằng model fallback 3.5-flash, chưa chứng minh riêng 3.8-flash; mục 4 vẫn chờ đo lại Lighthouse; mục 5 chờ 1 báo cáo thật rồi mới xóa điểm mẫu).
- 27/11 21:44 — User chạy migration alerts.sql trên Docker local thành công (BEGIN, CREATE TABLE x2, CREATE INDEX x2, ALTER TABLE x2, COMMIT). Còn chờ: chạy alerts.sql trên Neon production + npm test/build.
- 27/11 21:46 — User chạy kiểm chứng local xong: frontend tsc 0 lỗi, vitest 19/19 pass, next build thành công (có route /api/alerts + /api/alert-subscriptions mới); backend node --test 20/20 pass, 2 bộ PostgreSQL skip vì chưa set TEST_DATABASE_URL; AI unittest 26/26 OK. Còn chờ: alerts.sql trên Neon, đo lại Lighthouse, 1 báo cáo thật rồi mới xóa điểm mẫu, git + PR vào dev.
- 27/11 21:47 — Muse chạy migration alerts.sql trên Neon production qua Neon HTTP API: 6/6 câu OK, kiểm chứng đủ 2 bảng (alert_subscriptions, alert_notifications), 2 cột mới trên report_photo (reportedWaterLevelCm, createdAt), 5 index. Còn chờ: đo lại Lighthouse, 1 báo cáo thật rồi mới xóa điểm mẫu, git + PR vào dev.

## Quy tắc làm việc đợt này

- Không chạy terminal trên máy Mac (không npm, không git) — user tự chạy `npm install`, `npm test`, `npm run build`, `git add/commit/push` sau khi xong.
- Không sửa file .env, không push `tài_liệu_dự_án/`, `output/pdf/`, `tmp/`.
- Xong phần nào thì ghi ngay vào README của phần đó (frontend/README, backend/README, AI/README, database/README) + cập nhật bảng trên.
- Số liệu trong code/báo cáo phải là số thật đã kiểm chứng, không bịa.
- Text tiếng Việt có dấu đầy đủ; không dùng emoji trong file code.

## User cần chạy sau khi xong (điền khi hoàn thành)

- Trong AI/ (W1 xong 21:33): `python3 -B -m unittest -v` (26 test) để xác nhận lại trên máy thật. Khi backend xong endpoint export: `python3 retrain.py <file-export.json>` để xem quyết định GIỮ/THAY model.
- Migration alerts.sql, CHẠY TRƯỚC KHI deploy backend mới (W2 xong 21:37): local Docker, từ thư mục gốc: `docker compose exec -T db psql -v ON_ERROR_STOP=1 -U flood -d flood < database/alerts.sql`; production Neon: chạy nội dung database/alerts.sql trong Neon SQL Editor. Sau đó trong backend/: `npm test` (cần TEST_DATABASE_URL trỏ PostgreSQL kiểm thử, sau khi bật Docker Compose). Mail production: cấu hình thêm SMTP_HOST, SMTP_PORT, EMAIL_USER, EMAIL_PASS cho backend service trên Railway (vd Gmail smtp.gmail.com:587) nếu muốn gửi mail thật; không cấu hình thì thông báo trong app vẫn chạy, mail chỉ log lỗi.
- Trong frontend/ (W3 xong 21:41): `npm install` (không thêm dependency mới), `npx tsc --noEmit`, `npm test` (15 test cũ + 4 test chatbot mới), `npm run build`; đo lại Lighthouse (map hiện vẫn 78 cũ); tạo 1 báo cáo thật trên bản đồ live rồi mới chạy SQL xóa 3 điểm mẫu trên Neon Console (ghi trong seed-demo.sql + README); test PWA theo hướng dẫn trong frontend/README.md (tắt mạng → gửi báo cáo → bật mạng lại).
- Git (sau khi kiểm tra xong hết): `git add -A` (kiểm tra `git status` trước, không add .env / tài_liệu_dự_án / output/pdf / tmp), `git commit -m "Phát triển thêm: cảnh báo, UI admin, chatbot điều khiển bản đồ, Open-Meteo, PWA, retrain + estimator"`, `git push` lên nhánh làm việc rồi mở PR vào dev như luật nhóm.
