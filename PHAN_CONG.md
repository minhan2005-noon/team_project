# BẢNG PHÂN CÔNG CHI TIẾT — NHÓM APQTN_team

**Dự án:** Bản đồ điểm ngập do người dân báo (đồ án nhóm PHY10615 — Phát triển ứng dụng web, 40% điểm môn)
**Nhóm:** APQTN_team — Ân, Phát, Quân, Tuấn, Ngọc (5 người)
**Repo:** minhan2005-noon/team_project · **Web live:** https://teamproject-sand.vercel.app
**Board:** https://github.com/users/minhan2005-noon/projects/3
**Phiên bản bảng này:** 27/11/2026 00:30 — do Ân (nhóm trưởng) chốt phân vai, Muse tổng hợp từ toàn bộ lịch sử làm việc thật của nhóm.
**Nguyên tắc đọc bảng:** chỉ ghi việc CÓ THẬT (ngày giờ thật) hoặc việc ĐÃ GIAO (deadline thật). Chỗ nào chưa có ngày thì ghi rõ "CẦN CHỐT", không bịa ngày.

---

## 1. Mốc thời gian chính (timeline)

| Mốc | Ngày / giờ | Trạng thái |
|---|---|---|
| Chốt đề tài M2: Bản đồ điểm ngập do người dân báo | 24/11/2026 21:44 | ✅ Xong |
| Frontend UI + auth xong (bản đồ, form, login) | 25/11/2026 | ✅ Xong |
| Vercel live lần đầu, OTP fix, Railway backend nối xong | 26/11/2026 12:37–14:25 | ✅ Xong |
| M3 lên production (PR #3 → dev, PR #4 → main) | 26/11/2026 19:51–19:54 | ✅ Xong |
| **Hạn M2 (nộp production + PR)** | **26/11/2026 23:59** | ✅ Đã nộp (production e0fca32) |
| Board tạo xong (5 mục, tiếng Việt có dấu) | 26/11/2026 23:37 | ✅ Xong |
| Code phân quyền vai trò MEMBER/ADMIN xong | 26/11/2026 23:44 | ✅ Xong |
| roles.sql chạy lên Neon thật + gán ADMIN cho Ân | 27/11/2026 00:10 | ✅ Xong |
| Roles deploy lên production (PR #5 → dev, PR #6 → main) | 27/11/2026 00:14–00:16 | ✅ Xong (commit c8fa869) |
| **Sửa CI đỏ (lỗi `type "Role" does not exist`)** | **27/11/2026, trước 30/11** | 🔴 ĐANG LÀM — Phát + Quân |
| **Họp Google Meet chốt chức năng M3 / bản cuối** | **CẦN CHỐT — Ân đặt lịch** | ⏳ 1/12 |
---

## 2. Ma trận trách nhiệm 

| Hạng mục | Ân (Lead + Frontend) | Phát (Backend) | Quân (Database) | Tuấn (AI) | Ngọc (Môi trường/Deploy/Test) |
|---|---|---|---|---|---|
| Frontend / giao diện | **Chịu trách nhiệm** | — | — | — | — |
| Backend / API / Auth | Phối hợp (proxy) | **Chịu trách nhiệm** | Phối hợp (schema) | — | — |
| Database / Migration | — | Phối hợp | **Chịu trách nhiệm** | — | — |
| AI scoring / Chatbot | — | Phối hợp (API) | — | **Chịu trách nhiệm** | — |
| Môi trường / Docker / Deploy / CI | Quyết định cuối | Phối hợp | Phối hợp | Phối hợp | **Chịu trách nhiệm** |
| Tiến độ / họp / báo cáo / điểm số | **Chịu trách nhiệm** | Báo cáo Ân | Báo cáo Ân | Báo cáo Ân | Báo cáo Ân |

**Quy tắc vận hành:**
1. Xong việc thì mở PR vào `dev` để review + merge, KHÔNG đẩy thẳng `main`; sau đó merge `dev` vào `main`.
2. Xong phần nào thì ghi ngay vào README ở đúng mục của phần đó, cập nhật liên tục, không đợi nhắc.
3. KHÔNG push file `.env`, thư mục `he_thong_moi_truong/`, `tài_liệu_dự_án/`, `output/pdf/`, `tmp/` lên GitHub.
4. Mỗi người cần ≥5 PR được merge và ≥5 lần review (dưới 3 PR thì hệ số điểm tối đa 0,8).
5. Mỗi người tự ghi phần mình trong `AI_LOG.md` (đồ án nhóm là Mức AI 4 — khai thật, khai thiếu là vi phạm liêm chính).
6. Chỉ tính điểm phần sinh viên GIẢI THÍCH ĐƯỢC lúc vấn đáp — code người khác viết mà mình không hiểu thì không được tính.
7. Blocker (kẹt, lỗi, thiếu dữ liệu) báo cho Ân trong ngày, không để qua đêm.

---

## 3. ÂN — Frontend + Điều hành / Quản lý nhóm

**Vai trò:** Nhóm trưởng (điều hành, quản lý tiến độ, quyết định cuối về phạm vi + deadline) + Frontend.

### 3.1. Frontend — việc đã làm 

- **24/11:** Scaffold giao diện frontend Next.js 16 + Tailwind v4 + Leaflet; bản đồ tâm Quận 6, 6 điểm mẫu, marker màu theo mức nước, mờ dần theo thời gian; trang `/login`, `/register` (chỉ giao diện).
- **24/11 tối:** Auth thật — Better Auth 1.7 (email + mật khẩu) + quên mật khẩu emailOTP (mã 6 số, 5 phút, sai 3 lần vô hiệu); middleware chặn chưa đăng nhập; làm lại 3 trang login/register/forgot-password.
- **25/11:** Bản đồ đổi sang bao quát cả Việt Nam (tâm [15.0, 108.0], zoom 6; 7 điểm mẫu, giữ 1 điểm Quận 6 ở Hậu Giang/chợ Bình Tây); tìm đường tránh ngập bằng OSRM (buffer Nhẹ 60m / Vừa 100m / Nặng 150m; nếu mọi đường đều qua ngập thì báo rõ, không bịa đường vòng), 2 chế độ driving + foot; 2 tab "Điểm ngập" / "Tìm đường"; thay 7 ảnh điểm ngập bằng ảnh ngập thật từng vùng (chỉ minh họa, KHÔNG phải ảnh chụp đúng đường đúng thời điểm — phải nói rõ lúc vấn đáp); báo điểm kiểu Google Maps + luồng live mô phỏng (8–16s 1 sự kiện); sidebar 4 tab (Điểm ngập / Tìm đường / Mua nhanh / AI & An ninh); tab shop "Mua nhanh" (đặt trước, đã nâng lên đặt trước PostgreSQL thật 26/11); Google-Maps pick flow; realtime live feed; dark premium restyle; hover tooltip; sửa hydration; bản đồ chuyển sang tile Esri World Dark Gray (CartoDB bỏ 25/11 vì đòi API key).
- **25/11:** Trang giới thiệu `/gioi-thieu` — vòng xoay 6 thẻ 3D, liquid cursor, hiệu ứng chuyển trang; 26/11 sửa theo lệnh: Ngọc đổi role thành "Deploy + Môi trường + viết case + tester", xóa tiêu đề hero và mục "Vì sao tin được?", footer "Bản đồ điểm ngập do người dân báo — Nhóm APQTN_team."
- **26/11:** Sửa auth backdrop (cosmic crane, lantern transitions, WAAPI, âm BOM TẤN, login → map cosmic entrance). Lưu ý: âm thanh auth vẫn im (25/11, chưa rõ nguyên nhân).
- **File phụ trách:** `frontend/src/components/FloodApp.tsx`, `FloodMap.tsx`, `frontend/src/app/gioi-thieu/`, `frontend/src/app/(auth)/`, `frontend/src/components/ChatbotPanel.tsx`, `frontend/src/lib/chatbot.ts` (phối hợp Tuấn), `frontend/src/lib/backendProxy.ts` (phối hợp Phát).

### 3.2. Điều hành / quản lý nhóm — việc đã làm

- **24/11 21:44:** Chốt đề tài M2 sau khi cả nhóm bàn (người đi đường báo điểm ngập kèm ảnh + mức nước ước lượng; bản đồ hiển thị theo thời gian; điểm cũ tự mờ dần; chỗ khó: dữ liệu vị trí, bản đồ, lọc báo cáo sai).
- **24/11:** Lập repo `team_project`, viết khung `PHAN_CONG.md`, đặt luật PR + `.gitignore` (chặn `.env`, `he_thong_moi_truong/`, `tài_liệu_dự_án/`).
- **25–26/11:** Điều hành theo nhịp: nhắc ghi README ngay khi xong việc (25/11, nhắc 2 lần); xử lý vụ Contributors chỉ hiện mình Ân (do nhánh Quân chưa merge — đã giải thích, không phải lỗi).
- **26/11:** Điều phối deploy M2/M3 — PR #1/#2 (14:06), PR #3/#4 (19:51–19:53, Vercel Ready 19:54), PR #5/#6 roles (00:14–00:16 27/11, Vercel Ready 00:16:46); tạo board 23:37; làm lại PDF gộp v2/v3 (23:30, 23:48); quyết định: bỏ qua review chéo nhóm khác (23:32), làm phân quyền vai trò, video/slide chưa làm.
- **Quản lý rủi ro đang mở:** Quân 0 PR (nguy cơ hệ số điểm); review chéo nhóm khác chưa có (đã quyết bỏ qua — ghi rõ trong báo cáo); Gemini chưa chứng minh được 1 lần gọi thành công; CI đang đỏ sau PR #5/#6 (lỗi roles — đang sửa); Lighthouse map 78 < 80 yêu cầu.

### 3.3. Ân — việc còn lại 

| # | Việc | Deadline | Tiêu chí xong |
|---|---|---|---|
| A1 | Đặt lịch + chủ trì họp Google Meet chốt chức năng M3/bản cuối (chốt: làm/không làm map-control-by-chat, demo account, video/slide) | 27–28/11 | Có biên bản chốt (ghi vào board + README) |
| A2 | UI cho admin: nút resolve/sửa/xóa của admin + badge "Cần xác minh" cho báo ẩn (server đã có sẵn, chỉ thiếu UI) | 29/11 | Admin đăng nhập thấy được nút + badge, test trên production |
| A3 | Tag v1.0 + báo cáo cuối 8–12 trang + slide ≤10 + video 3 phút | 30/11 23:59 | Đủ file nộp theo đề B.4 |
| A4 | Chuẩn bị showcase: mỗi người tập trả lời vấn đáp phần mình (không dùng AI) | Tháng 12 | Mỗi người trả lời được ≥1 câu về phần mình |
| A5 | Theo dõi Quân đủ 5 PR + cả nhóm đủ 5 review/người | 29/11 | Board + GitHub PR list đối chiếu được |
| A6 | Quyết demo account (2 tài khoản demo đã đề xuất trong PDF — chốt có/không) | 28/11 | Ghi rõ trong README + báo cáo |

---

## 4. PHÁT — Backend

**Vai trò:** Backend — API, auth, bảo mật, Railway. Chịu trách nhiệm cuối về mọi request đi qua backend và mọi dữ liệu ghi xuống DB.

### 4.1. Backend — việc đã làm 

- **Backend Node** (`backend/src/`, cổng 4000 local / Railway production):
  - `app.js` — routing, resolve role mỗi request (đường tin cậy đọc header `x-authenticated-user-role` sau khi check internal secret; đường trực tiếp dùng `currentUserWithRole`), truyền `isAdmin` xuống handler.
  - `services.js` — `currentUserWithRole()` (chỉ chuỗi đúng `"ADMIN"` mới là admin, còn lại kể cả thiếu role đều là MEMBER), `currentUser()`, `withScores` (gọi AI `/score`, timeout 3,5s, fallback luật v2 local — không bao giờ 503 API báo cáo).
  - `reports.js` — 2 CRUD chính: Báo cáo điểm ngập (tạo/sửa/xóa, ảnh, phân trang con trỏ) + Xác minh báo cáo (phiếu DUNG/SAI, chống vote trùng, chống deadlock báo ẩn); resolve cần tác giả hoặc ≥3 phiếu DUNG hoặc ADMIN; sửa/xóa cần tác giả hoặc ADMIN; xóa bình luận cần tác giả hoặc ADMIN; admin thấy báo ẩn để kiểm duyệt; mọi hành động admin ghi `byAdmin` vào audit log.
  - `validation.js` — Zod validate đầu vào phía server; `security.js` — internal secret fail-closed (timingSafeEqual), XFF chỉ tin loopback/private proxy, rate limit (đọc 180/phút, sửa 45/phút, tạo báo cáo 12/phút, pre-auth 240/phút); `photos.js` — check magic-byte PNG/JPEG/WebP, giới hạn 2MiB, quét polyglot toàn bộ buffer; `shop.js` — đặt trước nguyên tử 30 phút + chống trùng + hoàn kho khi hủy; `audit.js` — audit log append-only (trigger cấm sửa/xóa).
- **Auth (Better Auth 1.7 + emailOTP):** `frontend/src/lib/auth.ts` (thêm `role` additionalField, `input: false` — không ai tự nâng quyền lúc đăng ký), `email.ts`, `auth-client.ts`; quên mật khẩu 3 bước (mã 6 số, hết hạn 5 phút, sai 3 lần vô hiệu); `backendProxy.ts` — check session trước (401 nếu chưa đăng nhập), forward cookie + `x-internal-auth` + `x-authenticated-user-id` + `x-authenticated-user-role`, check CSRF theo origin, trả 503 khi backend không tới được.
- **26/11 14:12–14:25:** Host backend lên Railway (dùng lại project `team_project` có sẵn — tạo mới báo hết hạn mức Free plan; Root Directory `backend`; đủ 4 biến; domain https://teamproject-production-5053fee5.up.railway.app, `/health` 200 ok). Sinh INTERNAL_API_SECRET mới, đồng bộ Railway + Vercel + cả 2 file `.env` local; BACKEND_URL set lên Vercel (Production + Preview).
- **26/11:** Sửa 2 lỗi nghiêm trọng do review tìm ra — AI single point of failure (503 cả API báo cáo) và deadlock vote báo ẩn; nâng cấp bảo mật (AI fail-closed, chống giả XFF, check `session.expiresAt`, trigger audit thật, scoring v2). Đổi OTP sang Gmail của Ân + app password mới (redeploy 13:31, mail OTP tới hộp thư 13:32 — đã chứng minh giao được).
- **Test:** backend test 10/10 (sau fix FK audit log, không bỏ qua); test tích hợp `api.test.js` (CRUD, phiếu song song, ngưỡng ẩn, ảnh, rollback, shop, audit, SSRF, bình luận, admin) — chạy đủ 16/16 trên PostgreSQL 16 thật (VM, 27/11 00:05).


### 4.2. Phát — việc còn lại 

| # | Việc | Deadline | Tiêu chí xong |
|---|---|---|---|
| P1 | **Sửa lỗi CI đỏ (roles):** `roles.sql` dùng `to_regtype('"Role"')` thay cho tra `pg_type` toàn cục (bản cũ bỏ qua CREATE TYPE khi CI chạy migrate compose trước → ALTER lỗi `type "Role" does not exist`, PR #5/#6 2/4 check) | 27/11 | CI chạy lại xanh 4/4 trên PR fix |
| P2 | Đọc + giải thích được toàn bộ `backend/src/*.js` và `lib/auth.ts` (vấn đáp) | 29/11 | Trả lời được: luồng session, OTP, internal secret, vì sao admin check ở server, fallback AI |
| P3 | Viết mục Backend trong README + AI_LOG phần Phát (mức AI 4, khai thật phần Muse làm) | 28/11 | README backend đủ: API, auth, bảo mật, test, deploy |
| P4 | Kiểm chứng Railway logs + `/health` sau deploy roles (c8fa869) | 27/11 | `/health` 200, log không lỗi 500 |
| P5 | Phối hợp Quân: mọi thay đổi schema phải có migration SQL + chạy được 2 lần không lỗi | Liên tục | `npm test` backend pass trước mỗi PR |

---

## 5. QUÂN — Database

**Vai trò:** Database — Prisma schema, migration, seed, Neon. Chịu trách nhiệm cuối về mọi bảng, mọi migration và dữ liệu mẫu/thật.

### 5.1. Database — việc đã làm 

- **Prisma schema** (`frontend/prisma/schema.prisma`): bảng Better Auth (User/Session/Account/Verification) + `User.role` (enum `Role` MEMBER/ADMIN, mặc định MEMBER — thêm 26/11) + FloodReport (status ACTIVE, resolvedAt) + ReportVerification (khóa chính hợp [reportId, userId], verdict DUNG/SAI — KHÔNG đặt tên `Verification` vì Better Auth đã chiếm) + ReportPhoto (Bytes + mime + SHA-256 chống trùng) + ReportComment + AuditLog (trigger cấm sửa/xóa) + PickupPoint + ShopProduct + ShopReservation.
- **Migration SQL** (`frontend/prisma/migrations/auth.sql`, `roles.sql` — chạy được nhiều lần, `compose.yaml` chạy roles.sql ngay sau auth.sql; `database/do.sql`, `photos.sql`, `security_audit.sql`, `shop.sql`, `seed-demo.sql`): thứ tự migrate — auth → roles → do → photos → security_audit → shop.
- **Neon production:** host `ep-mute-sun-bcz6353e-pooler.c-16.us-east-1.aws.neon.tech` (us-east-1, pooled) — DB thật của app, khác Neon Finance Planner (us-west-2). Seed 3 điểm mẫu Quận 6 gắn nhãn [DỮ LIỆU MẪU] (Phạm Đình Hổ 45cm Nặng, Minh Phụng 30cm Vừa, Hậu Giang 15cm Vừa).
- **26/11:** roles.sql đã chạy lên Neon production (Muse chạy qua HTTP API 00:10 27/11 vì cổng 5432 bị chặn), cột `role` đã có, mặc định MEMBER; tài khoản Ân đã gán ADMIN.

đã merge bởi Ân

### 5.2. Quân — việc còn lại 

| # | Việc | Deadline | Tiêu chí xong |
|---|---|---|---|
| Q1 | **Mở PR từng nhánh DB vào `dev` (5 PR):** db-schema → db-migration → db-seed → db-indexes-tests → db-docs-fixes, merge lần lượt | 28/11 | 5 PR merged, GitHub Contributors hiện Quân |
| Q2 | Review ≥5 PR của người khác (dev → main, frontend, AI, deploy) | 29/11 | Đủ 5 review ghi nhận trên GitHub |
| Q3 | Nắm lại migration roles trên Neon (đọc `roles.sql` + kiểm chứng cột `role` + enum `Role` trên Neon) để giải thích lúc vấn đáp | 28/11 | Trả lời được: vì sao thêm cột role, vì sao enum, chạy lại được không |
| Q4 | Index + test DB: index cho truy vấn bản đồ (tọa độ/thời gian), test migration chạy 2 lần không lỗi | 29/11 | `npm test` backend pass, truy vấn list reports có index |
| Q5 | Viết mục Database trong README + AI_LOG phần Quân | 28/11 | README database đủ: schema, migration, seed, Neon |
| Q6 | Dọn dữ liệu mẫu: quyết giữ hay xóa 3 điểm [DỮ LIỆU MẪU] trước showcase (phối hợp Ân) | 29/11 | Ghi rõ quyết định trong README |

---

## 6. TUẤN — AI mô hình + Chatbot

**Vai trò:** AI — mô hình chấm điểm tin cậy + chatbot trợ lý ngập. Chịu trách nhiệm cuối về mọi con số AI và mọi câu trả lời của bot.

### 6.1. AI — việc đã làm 

- **AI scoring v3 (26/11 ~13:50, huấn luyện THẬT — Ân yêu cầu không viết tay luật):** 2 mô hình logistic regression Python thuần trên 10 đặc trưng liên tục, train 3.000 mẫu tổng hợp sinh từ luật v2 + nhiễu (seed 42); trọng số lưu `AI/model.json`; server dùng model khi load được, fallback luật v2 khi không có; độ chính xác độ tin cậy 87,8%, quyết định ẩn 98,3% trên tập kiểm tra riêng 600 mẫu, ngưỡng ẩn 0.4 (F1 train 0.935); test 14/14 pass; live `/health` báo scoring ml. File: `AI/scoring.py`, `AI/train_model.py`, `AI/model.json`, `AI/test_scoring.py`, `AI/server.py`, `AI/Dockerfile`, `AI/README.md`.
  - Luật v2 (fallback): cân bằng phiếu theo độ mới (≤6h = 1,0; cũ hơn 0,5) + độ tươi (tuyến tính 24h) + cộng điểm củng cố lân cận (≥2 điểm trong 650m/24h: +0,5; ≥2 trong 3h: +0,5) + uy tín tác giả (NEW/TRUSTED +0,5 / UNRELIABLE −0,5) − phạt lệch mực nước (>25cm so với trung vị lân cận: −0,5); ẩn khi cân bằng ≤ −3 (≤ −5 nếu được củng cố).
  - ⚠️ Giới hạn thật: dữ liệu train tổng hợp gán nhãn bằng luật v2 nên model chỉ học lại luật dưới dạng mềm, CHƯA học từ phiếu thật — phải train lại khi có phiếu thật.
- **Chatbot v1 → v5 (26/11):** v1 keyword → v2 (từ khóa có trọng số + từ đồng nghĩa lụt→ngập + khớp mờ Levenshtein sai 1 ký tự + nhớ ngữ cảnh ChatMemory) → v3 (Naive Bayes train 119.013 ví dụ, 20 ý định, tập riêng 99,58%, 28/28 diễn đạt khác) → v4 (96 câu hỏi thực tế, 22 ý định, 100% — 96/96) → **v5 nối LLM Gemini miễn phí**: route `frontend/src/app/api/chat/route.ts` (check phiên 401, giới hạn 10 câu LLM/phút/người, model gemini-3.8-flash → fallback 3.5-flash, 3.1-flash-lite khi 503/429, prompt kèm tối đa 8 điểm nặng nhất, chỉ dùng dữ liệu kèm theo, không bịa); `chatbot.ts` chỉ gọi LLM cho câu ngoài phạm vi/dự báo/giải thích, còn lại bot local; LLM lỗi thì rơi về local, chat không đứt. File: `frontend/src/lib/chatbot.ts` (50.432 byte), `chatbot-model.json` (204 KiB), `ChatbotPanel.tsx` (log localStorage `flood-chat-log`, tối đa 200, nút "Tải log").
  - ⚠️ Giới hạn thật: key Gemini xác thực được (list-models 200) nhưng mọi model flash miễn phí đều trả 503 quá tải lúc test, model pro hạn mức miễn phí bằng 0 (429) — **chưa chứng minh được 1 lần gọi generateContent thành công thật**; gemini-2.5-flash 404 (Google khóa với user mới). Key mới (xoay 26/11 ~19:20) đã lên production 19:54.
- **AI service:** FastAPI (`AI/server.py`, cổng 8000), fail-closed (thiếu secret → `/score` và `/insights` trả 401), `/health` báo scoring ml.

### 6.2. Tuấn — việc còn lại 

| # | Việc | Deadline | Tiêu chí xong |
|---|---|---|---|
| T1 | **Chứng minh Gemini gọi thành công 1 lần thật** (hỏi chatbot production "mai có ngập không" — nếu trả lời theo mẫu local cố định thì Gemini vẫn lỗi, không phải lỗi key) | 28/11 | Có 1 response `source: llm` trong log chat |
| T2 | Train lại scoring khi có phiếu thật (hoặc ghi rõ trong báo cáo: chưa có phiếu thật nên chưa train lại được) | 30/11 | `model.json` mới hoặc ghi chú rõ trong AI/README + báo cáo |
| T3 | Quyết map-control-by-chat (điều khiển bản đồ bằng chat — đã hoãn sang M3): làm hay bỏ — chốt ở họp Meet (A1) | 28/11 | Ghi quyết định vào board |
| T4 | Viết mục AI trong README + AI_LOG phần Tuấn (train thật, dữ liệu tổng hợp, giới hạn) | 28/11 | README AI đủ: dữ liệu, model, độ chính xác, giới hạn |
| T5 | Mở PR phần AI vào `dev` cho đủ 5 PR + review ≥5 PR người khác | 29/11 | Đủ 5 PR merged + 5 review |
| T6 | Test hồi quy chatbot sau deploy roles (v4: tập riêng 99,14%, 28/28, 96/96 — chạy lại để chắc không vỡ) | 28/11 | Test pass, ghi kết quả vào README |

---

## 7. NGỌC — Môi trường + Tester + Docker + Deploy

**Vai trò:** Môi trường, tester, Docker, deploy. Chịu trách nhiệm cuối về việc app chạy được ở mọi nơi (local, CI, production) và mọi bằng chứng chất lượng.

### 7.1. Môi trường / Deploy / Test — việc đã làm (ngày thật)

- **Docker / môi trường:** `compose.yaml` (6 service: db, migrate, ai, backend, mailpit, frontend); migrate chạy SQL theo thứ tự auth → roles → do → photos → security_audit → shop; Mailpit nhận mail OTP local (http://localhost:8025, không dùng Gmail thật khi dev); `docker/init-env.sh`; tài liệu deploy/môi trường trong `tài_liệu_dự_án/` (đã sửa sang tiếng Việt có dấu 26/11 ~15:13 — thư mục này KHÔNG push Git).
- **Deploy Vercel:** project `team-project` (tài khoản minhan2005-noon, Hobby), https://teamproject-sand.vercel.app, Production Branch `main`, Root Directory `"./"` (vẫn deploy Ready — không đụng vào khi đang chạy); env vars (DATABASE_URL + Neon, BETTER_AUTH_URL, BETTER_AUTH_SECRET, INTERNAL_API_SECRET, BACKEND_URL, EMAIL_USER/EMAIL_PASS Gmail Ân, GEMINI_API_KEY mới 19:26 26/11); deploy M3 Ready 19:54 26/11 (build 42s), deploy roles Ready 00:16:46 27/11 (build 28s, commit c8fa869).
- **Deploy Railway (phối hợp Phát):** backend `teamproject-production-5053fee5.up.railway.app`, `/health` 200 ok; trial $5/30 ngày (từ 26/11, đủ qua showcase tháng 12).
- **Tester / CI:** viết case + test — frontend Vitest 15/15; Playwright desktop + mobile; Lighthouse local `/login` 86/100/100/91, map 78/100/96/100, production `/login` 91/98/100/91; CI workflow "Flood map quality" (`.github/workflows/ci.yml`: lint, typecheck, frontend test, AI test, compose QA, backend test PostgreSQL, HTTP integration incl. OTP, Playwright, Lighthouse ×2, upload evidence `output/m3/`); CI PR #3 xanh 4/4 (run #19, 3m21s); bằng chứng M3 trong `docs/m3/` + `output/m3/` (Lighthouse HTML/JSON, lint.json, source-manifest SHA-256 130 file).
- **26/11:** đổi role trên `/gioi-thieu` thành "Deploy + Môi trường + viết case + tester" (theo lệnh Ân 13:43).

### 7.2. Ngọc — việc còn lại 

| # | Việc | Deadline | Tiêu chí xong |
|---|---|---|---|
| N1 | **Phối hợp sửa CI đỏ (cùng Phát):** sau khi fix `roles.sql`, theo dõi CI chạy lại trên PR fix đến khi xanh 4/4 | 27–28/11 | CI xanh, ghi run number + commit |
| N2 | **Lighthouse map Performance 78 < 80 yêu cầu:** cải thiện map lên ≥80 (Performance) và Accessibility ≥90 trên 3 trang chính | 29/11 | Lighthouse mới ≥80/≥90, lưu vào `output/m3/` |
| N3 | Test lại OTP + CRUD trên production sau deploy roles (tạo 1 báo cáo thật — bản đồ hiện vẫn chỉ có 3 điểm mẫu) | 28/11 | Có 1 báo cáo thật trên production + OTP mới chạy được |
| N4 | Viết mục Deploy/Môi trường trong README + AI_LOG phần Ngọc + test case list | 28/11 | README đủ: compose, env, deploy, CI, Lighthouse |
| N5 | Mở PR phần deploy/test vào `dev` cho đủ 5 PR + review ≥5 PR người khác | 29/11 | Đủ 5 PR merged + 5 review |
| N6 | Chuẩn bị môi trường showcase tháng 12 (Vercel + Railway còn sống, trial Railway chưa hết) | 30/11 | Checklist deploy showcase ghi trong README |

---

## 8. Checklist M3

| # | Hạng mục | Người chịu trách nhiệm | Trạng thái |
|---|---|---|---|
| 1 | Feature freeze (không thêm chức năng mới sau 30/11) | Ân | ⏳ Chốt ở họp Meet (A1) |
| 2 | CI xanh 4/4 (đang đỏ vì roles — xem P1/N1) | Phát + Ngọc | 🔴 Đang sửa |
| 3 | Review chéo nhóm khác | — | ❌ Đã quyết BỎ QUA (ghi rõ trong báo cáo là chưa làm theo quyết định nhóm) |
| 4 | Mỗi người ≥5 PR merged + ≥5 review | Cả nhóm (Quân gấp nhất) | 🔴 Quân 0 PR |
| 5 | AI_LOG.md đủ 5 người | Cả nhóm | ⏳ Mới chỉ có phần Codex M3 |
| 6 | Tag v1.0 | Ân | ⏳ |
| 7 | Báo cáo cuối 8–12 trang | Ân (tổng hợp) + cả nhóm viết phần mình | ⏳ |
| 8 | Slide ≤10 + video 3 phút | Ân | ⏳ Chưa làm  |
| 9 | Phiếu đánh giá chéo ẩn danh | Ân phát + cả nhóm điền | ⏳ |
| 10 | 1 báo cáo ngập thật trên production | Ngọc (N3) | ⏳ |

---


