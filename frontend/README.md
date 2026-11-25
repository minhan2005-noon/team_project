# Frontend — Bản đồ điểm ngập do người dân báo

**Người phụ trách: Ân.** Stack: Next.js 16 + React 19 + Tailwind v4 + Leaflet (react-leaflet) + OpenStreetMap (miễn phí, không cần API key) + Better Auth 1.7 + Prisma 7 (PostgreSQL Neon).

## Chạy thử

```bash
cd frontend
npm install
npx prisma generate
npm run dev
```

Mở http://localhost:3000. Trang đăng nhập: `/login`, đăng ký: `/register`, quên mật khẩu: `/forgot-password`.

**Trước khi chạy lần đầu (chỉ làm 1 lần):** xem mục "Auth — setup" bên dưới (điền DATABASE_URL của nhóm vào `.env`, chạy file `prisma/migrations/auth.sql` trong Neon Console, rồi mới `npx prisma generate`).

## Cấu trúc thư mục

```
frontend/
├── package.json, tsconfig.json, next.config.ts, postcss.config.mjs, prisma.config.ts
├── prisma/
│   ├── schema.prisma          # Bảng auth (User, Session, Account, Verification) — Quân thêm FloodReport + ReportVerification vào đây
│   └── migrations/auth.sql    # SQL tạo 4 bảng auth, chạy trong Neon Console
├── public/                    # Ảnh, icon, font (Next.js phục vụ từ /) — hiện đang trống
├── src/
│   ├── middleware.ts          # Chưa đăng nhập thì mở app bị chuyển về /login (chỉ kiểm tra cookie session, không gọi DB)
│   ├── app/                   # Trang: page.tsx (bản đồ), layout.tsx, globals.css, (auth)/login/, (auth)/register/, (auth)/forgot-password/, api/auth/
│   ├── components/            # Từng phần giao diện (mỗi file = 1 phần, xem bên dưới)
│   │   ├── FloodApp.tsx, FloodMap.tsx, FloodList.tsx, ReportForm.tsx,
│   │   ├── RoutePanel.tsx, VerifyButtons.tsx, Header.tsx, CompassControl.tsx, AuthBackdrop.tsx,
│   │   ├── PaperCrane.tsx, LanternCage.tsx, AuthTransitionContext.tsx, TimeAgo.tsx
│   └── lib/                   # Dữ liệu + hàm dùng chung
│       ├── types.ts, mockData.ts, flood.ts, routing.ts, eateries.ts, liveFeed.ts
│       ├── sound.ts           # Âm thanh tổng hợp bằng Web Audio (không cần file)
│       ├── auth.ts            # Cấu hình Better Auth + plugin emailOTP
│       ├── auth-client.ts     # Client auth (signIn, signUp, signOut, useSession, emailOtp)
│       ├── email.ts           # Gửi mail OTP (Gmail SMTP, chưa có thì in ra console)
│       └── prisma.ts          # Prisma Client (Neon Postgres)
```

Lưu ý: 9 thư mục tên tiếng Việt trong `frontend/` (bố_cục, thành_phần, trang…) đã xóa ngày 24/11/2026 vì trùng với cấu trúc chuẩn của Next.js; chỗ để ảnh/icon/font bây giờ là `public/`.

## Hệ màu và font (dùng chung cho mọi phần) — neon cyber nhẹ (25/11/2026)

- Font: **Be Vietnam Pro** (Google Fonts, hỗ trợ tiếng Việt tốt), fallback system sans.
- Nền trang: `#EEF4FB` (xanh băng nhạt) + 2 quầng sáng cyan/tím rất mờ ở đầu trang (class `.neon-bg` trong `globals.css`). Thẻ/panel: trắng `#FFFFFF`, viền `#E2E8F0`.
- Chữ: `#0F172A` (gần đen), chữ phụ `#64748B` (xám).
- Màu thương hiệu: cyan `#0891B2`, đậm `#155E75`, nhạt `#ECFEFF` (thay cho xanh nước `#0B5FA5` cũ).
- Nút hành động chính (Báo điểm ngập, Gửi báo cáo): gradient neon cyan → tím (`#06B6D4` → `#8B5CF6`), phát sáng dịu theo nhịp (class `.btn-neon` trong `globals.css`) — thay cho nút cam `#EA580C` cũ.
- **Mức ngập (dùng ở mọi nơi: marker, badge, nút lọc):** Nhẹ < 15 cm = cyan sáng `#06B6D4`; Vừa 15–30 cm = vàng hổ phách `#F59E0B`; Nặng > 30 cm = đỏ hồng `#EF4444`. Mức càng sâu màu càng nóng, nhìn là biết đường nào nguy hiểm.
- **Độ mờ theo thời gian (điểm cũ tự mờ dần):** dưới 1 giờ = đậm 100%; 1–6 giờ = 80%; 6–24 giờ = 55%; trên 24 giờ = 35%. Áp dụng cho marker trên bản đồ và hàng trong danh sách (danh sách giữ tối thiểu 55% để còn đọc được).
- **Animation (tất cả trong `src/app/globals.css`):** la bàn xoay 3D (`spin-3d`, 6 giây/vòng, di chuột vào quay nhanh hơn); vòng pulse lan ra quanh marker ngập (`ping-soft`, điểm Nặng nhanh nhất 1,6 giây, Nhẹ chậm nhất 2,8 giây); nút CTA phát sáng theo nhịp (`glow-pulse`); hàng danh sách trượt lên nhẹ, trễ dần theo thứ tự; thẻ chi tiết hiện dần (`fade-in-soft` + `slide-up-soft`); tiêu đề header là chữ gradient cyan → tím → hồng chạy nhẹ (`gradient-shift`); khung bản đồ có viền phát sáng cyan dịu (`.neon-map`); trang auth: thẻ bay vào từ dưới + rồng canvas bay lượn + uốn éo liên tục rồi từ trên trời bay xuống đậu lại (`AuthDragon.tsx`); bấm chuyển trang thì rồng bay vút lên trời kéo thẻ đi theo rồi trang mới bay lên từ dưới; thêm lưới trôi + tia quét + cực quang + hạt bay + 3 khối 3D + 2 vành quỹ đạo + pixel + dãy núi + mây trôi kiểu Tu Tiên (`AuthBackdrop.tsx`).

## Bố trí tổng thể

- Header cao 56px: logo giọt nước + tên app + nút neon "Báo điểm ngập" + link Đăng nhập.
- Desktop: sidebar trái 380px chia 2 tab — "Điểm ngập" (tìm kiếm + lọc + thẻ chi tiết + danh sách) và "Tìm đường" (khung tìm đường tránh ngập); bấm tab nào thì sidebar hiện phần đó, bản đồ luôn trống để xem. Mobile: bản đồ ở trên (55% chiều cao), sidebar (kèm 2 tab) ở dưới.
- Nút neon tròn "+ Báo điểm ngập" nổi ở góc dưới phải bản đồ. Form báo cáo là modal giữa màn hình.

## 1. Bản đồ — `src/components/FloodMap.tsx` + `src/components/CompassControl.tsx`

- **Chức năng:** Leaflet + OpenStreetMap, bao quát cả Việt Nam: tâm giữa nước (15.0, 108.0), zoom 6, khung bao `VIETNAM_BOUNDS` [[8.5, 102.0], [23.5, 110.0]] (Móng Cái → Cà Mau) nên vừa khung trên mọi màn hình. Mỗi điểm ngập là một vòng tròn: bán kính to dần theo mức nước, màu theo mức ngập, độ mờ theo thời gian (xem hệ màu). Bấm marker mở popup chi tiết + nút xác minh. Bấm vào mục trong danh sách, bản đồ bay tới điểm đó (flyTo, zoom 16). Khi đang chọn vị trí báo ngập, bấm vào bản đồ sẽ chốt tọa độ. Khi đang chọn điểm đi/điểm đến cho tìm đường, bấm vào bản đồ sẽ chốt điểm đó. Đường đi tìm được vẽ bằng Polyline cyan (có lớp sáng mờ bên dưới); điểm ngập mà đường đi qua được khoanh tròn đỏ đứt nét (bán kính = vùng đệm theo mức ngập).
- **La bàn xoay 3D (`CompassControl.tsx`):** nút tròn kính mờ ở góc trên phải bản đồ, mũi tên 2 mặt (mặt trước cyan, mặt sau tím) xoay 3D liên tục quanh trục Y, cả nút nhấp nhô nhẹ; di chuột vào quay nhanh hơn. Bấm vào thì bản đồ bay về toàn cảnh Việt Nam (`flyToBounds(VIETNAM_BOUNDS)`). Nút đã chặn Leaflet coi bấm/kéo trên nút là kéo bản đồ (`L.DomEvent.disableClickPropagation`).
- **Vòng pulse quanh marker:** mỗi điểm ngập có thêm một vòng tròn lan ra rồi mờ dần (divIcon của Leaflet, `interactive: false` để bấm xuyên qua được tới marker bên dưới); màu vòng = màu mức ngập, điểm Nặng pulse nhanh nhất.
- **Màu sắc:** nền bản đồ OpenStreetMap; vòng tròn viền đậm, tô cùng màu mức ngập; điểm đang chọn có viền đen dày hơn; khung bản đồ có viền phát sáng cyan dịu (`.neon-map`).
- **Bố trí:** lấp đầy khung phải, `z-index: 0` để modal luôn nổi lên trên. Popup bo góc 12px.
- **Đặc tả:** client component, load bằng `next/dynamic` với `ssr: false` (Leaflet cần `window`). Props: `reports`, `selectedId`, `onSelect`, `focus`, `picking`, `onPick`, `votes`, `onVote`, `routeGeometry`, `routeCrossed`, `routeFrom`, `routeTo`, `routePicking`, `onRoutePick`. Dùng `CircleMarker` (không dùng icon mặc định của Leaflet để khỏi lỗi đường dẫn ảnh). Khi backend xong, `reports` sẽ lấy từ API thay cho mock.

## 2. Danh sách + lọc — `src/components/FloodList.tsx` (+ bộ lọc trong `FloodApp.tsx`)

- **Chức năng:** liệt kê các điểm ngập mới nhất lên đầu. Mỗi hàng: chấm màu mức ngập, tên đường, mức + thời gian ("20 phút trước"), số lượt xác nhận đúng/sai, ảnh thu nhỏ. Tìm kiếm theo tên đường; lọc theo mức (Tất cả / Nhẹ / Vừa / Nặng). Bấm hàng nào thì bản đồ bay tới điểm đó và thẻ chi tiết hiện lên.
- **Màu sắc:** hàng trắng, hàng đang chọn nền xanh nhạt `#ECFEFF`; chấm màu theo mức ngập, có hào quang cùng màu (`box-shadow`); số "đúng" màu xanh lá, số "sai" màu xám.
- **Animation:** hàng trượt lên nhẹ khi hiện, trễ dần 45ms theo thứ tự (tối đa 8 hàng đầu); di chuột vào hàng thì viền trái chuyển cyan + hào quang nhẹ (`.row-neon`).
- **Bố trí:** nằm trong sidebar, cuộn dọc riêng (thanh cuộn mảnh 6px), phần tìm kiếm + lọc cố định ở đầu sidebar.
- **Đặc tả:** props `reports` (đã lọc + sắp xếp ở `FloodApp`), `selectedId`, `onSelect`. Sắp xếp mặc định: mới nhất trước. Bộ lọc và tìm kiếm cũng lọc luôn các marker trên bản đồ (map và list đồng bộ).

## 3. Thẻ chi tiết điểm đã chọn — trong `src/components/FloodApp.tsx`

- **Chức năng:** khi chọn một điểm (từ bản đồ hoặc danh sách), thẻ này hiện ngay trên đầu danh sách: ảnh lớn, tên đường, badge mức ngập (màu theo mức), thời gian + người báo, mô tả, và nút xác minh đúng/sai.
- **Màu sắc:** badge nền nhạt theo mức ngập (cyan nhạt / vàng nhạt / đỏ nhạt), chữ đậm cùng tông.
- **Animation:** thẻ hiện dần + trượt lên nhẹ khi chọn điểm mới (`.animate-fade-up`).
- **Bố trí:** nằm giữa phần lọc và danh sách, ảnh cao 144px bo góc 12px.
- **Đặc tả:** state `selectedId` giữ ở `FloodApp`; chọn từ list hay map đều cập nhật cùng một state nên hai chỗ luôn đồng bộ.

## 4. Form báo điểm ngập — `src/components/ReportForm.tsx`

- **Chức năng:** modal nhập: tên đường/địa điểm (bắt buộc), vị trí trên bản đồ, mức nước ước lượng, link ảnh, mô tả thêm. Vị trí: bấm "Chọn trên bản đồ" thì modal đóng lại, bấm vào bản đồ để chốt tọa độ rồi form mở lại với tọa độ đã điền; chưa chọn thì mặc định giữa Việt Nam (15.0, 108.0). Mức nước: thanh trượt 0–80 cm + 3 nút nhanh (Mắt cá chân ~10 cm, Đầu gối ~25 cm, Thắt lưng ~45 cm). Dán link ảnh sẽ hiện ảnh xem trước. Gửi xong, điểm mới hiện ngay lên bản đồ và danh sách.
- **Màu sắc:** modal trắng bo góc 16px, nền mờ đen 50%; nút gửi gradient neon cyan → tím full chiều rộng (`.btn-neon`); nút mức nhanh đang chọn có viền xanh + nền xanh nhạt; lỗi hiển thị đỏ `#EF4444`.
- **Bố trí:** giữa màn hình (mobile: sát đáy), cao tối đa 90% màn hình, cuộn trong modal nếu dài.
- **Đặc tả:** props `picked`, `defaultCenter`, `onPickRequest`, `onClose`, `onSubmit`. Bản giao diện: submit chỉ thêm vào state local (id `local-...`, tác giả "Bạn"). Khi Phát làm xong API, `onSubmit` sẽ gọi Server Action tạo `FloodReport` thật (xem `database/README.md` cho đúng field).

## 5. Xác minh đúng/sai — `src/components/VerifyButtons.tsx`

- **Chức năng:** 2 nút cho mỗi báo cáo: "✓ Đúng, chỗ này ngập (số lượt)" và "✕ Sai, không ngập (số lượt)". Mỗi báo cáo chỉ bấm được 1 lần trong một phiên xem (bấm xong 2 nút đều mờ đi + hiện "Đã ghi nhận"). Xuất hiện cả trong popup bản đồ và thẻ chi tiết — hai chỗ đồng bộ vì lượt bấm lưu ở state chung của `FloodApp`.
- **Màu sắc:** nút Đúng viền xanh lá + nền xanh lá nhạt; nút Sai viền xám + nền trắng.
- **Bố trí:** hàng ngang, bo tròn, chữ nhỏ (12px), đặt dưới mô tả của báo cáo.
- **Đặc tả:** props `reportId`, `confirmCount`, `disputeCount`, `vote`, `onVote`. Bản thật (Phát làm): gọi Server Action, server kiểm tra `@@unique([reportId, userId])` để 1 người chỉ xác minh 1 lần cho 1 báo cáo. Điểm tin cậy = đúng − sai; AI dùng số này để ẩn báo cáo bị đánh sai nhiều (xem `AI/README.md`).

## 6. Đăng nhập / Đăng ký — `src/app/(auth)/login/page.tsx`, `src/app/(auth)/register/page.tsx` (ĐÃ NỐI AUTH THẬT)

- **Chức năng:** login (email + mật khẩu), register (thêm tên hiển thị). Gọi thẳng Better Auth (`signIn.email` / `signUp.email`); mật khẩu được hash + salt phía server trước khi lưu, session lưu bằng cookie HttpOnly. Đăng nhập/đăng ký xong tự về trang bản đồ. Sai email/mật khẩu hoặc email đã tồn tại thì hiện lỗi tiếng Việt. Trang login có link "Quên mật khẩu?".
- **Chặn chưa đăng nhập (`src/middleware.ts`, 25/11/2026):** mở app mà chưa có cookie session thì tự chuyển về `/login`, không vào được bản đồ. Middleware chỉ kiểm tra cookie có tồn tại hay không (không gọi DB) nên chạy được cả khi `DATABASE_URL` còn là placeholder; `/login`, `/register`, `/forgot-password` và `/api/auth/*` vẫn mở được. Bảo vệ thật nằm ở Server Actions (`requireUser`) — middleware chỉ là cổng chặn ở trang.
- **Màu sắc (vũ trụ hạc giấy, 25/11/2026):** nền tối xanh navy `#0B1026` → `#1E1B4B` (`.auth-bg-cosmic`, thay cho nền sáng `#EEF4FB` cũ) + 36 sao nhấp nháy + chân trời hành tinh phát sáng xanh ở đáy trang + vòng hào quang xoay chậm sau thẻ (rộng 780px để thẻ đăng ký nằm gọn trong viền) + 5 tinh cầu bay quanh viền tròn + sao băng từ góc trên phải bắn xuống (5 vệt mỗi 5s) + 5 hạc giấy origami trắng bay dọc đường chấm nối (mỗi con một tốc độ + nhịp vỗ + nhịp nhấp nhô riêng) + parallax nhiều lớp theo chuột (mobile tự trôi nhẹ) + chu kỳ các lớp lệch nhau (tia quét 9.7s, hào quang 61.3s, lõi đèn 4.3s) + điểm nhấn riêng từng trang (đăng ký: viền + tia quét tím, quên mật khẩu: viền + tia quét vàng) bay theo đường chấm nối (cánh vỗ liên tục, `PaperCrane.tsx`) + lồng đèn phát sáng góc dưới trái (`LanternCage.tsx`, mái ngói 2 tầng + lõi sáng vàng rồi búng ra xanh, chu kỳ 4s) + 3 đám mây trôi + 4 đám mây vùng dưới + 9 hoa đăng đỏ-vàng bay lên từ dưới + lưới neon trôi + tia sáng quét + 2 cực quang cyan/tím + 3 quầng sáng + 18 hạt sáng bay lên + 3 khối 3D lộn nhào + 2 vành quỹ đạo có chấm sáng chạy quanh + 16 pixel nhấp nháy + 8 pixel rơi (`AuthBackdrop.tsx`, khung backdrop đặt `perspective: 900px` cho hiệu ứng 3D); thẻ kính trắng mờ viền gradient neon cyan → tím → hồng (`.auth-card`, nổi bật trên nền tối); logo giọt nước gradient phát sáng; tiêu đề gradient chạy (`.title-gradient`); ô nhập focus viền cyan + hào quang (`.auth-input`); nút chính gradient neon (`.btn-neon`), lỗi đỏ, link cyan.
- **Chuyển trang kiểu lồng đèn (`AuthTransitionContext.tsx` + keyframes `card-collect`/`card-release` + lớp phủ tối `.auth-darken`):** bấm link chuyển trang (Đăng nhập ↔ Đăng ký ↔ Quên mật khẩu) thì lồng đèn thu thẻ lại — thẻ bay về góc dưới trái, nhỏ dần rồi tắt, lồng đèn phát sáng mạnh hơn, mọi thứ tối đi (0.7s); đúng lúc tối nhất thì chuyển trang thật (hàm `go()` trong mỗi page, dùng `router.push` sau `setTimeout` 700ms); sang trang mới lồng đèn nhả thẻ ra — thẻ từ góc lồng đèn bay về giữa, to dần lên, mọi thứ sáng trở lại (0.7s). Tổng 1.4s. **Vật lý:** lúc thu thẻ bắt đầu chậm (tăng tốc từ trạng thái nghỉ), tăng tốc dần, lực cản giữ ở tốc độ tối đa rồi làm chậm lại khi chui đúng vào lõi lồng đèn (quỹ đạo tính từ vị trí thực: biến `--cdx/--cdy` từ kích thước + vị trí lồng đèn, không còn -43vw/35vh cố định, thu nhỏ còn 0.05, keyframes `card-collect` nhiều mốc, 0.7s, có motion blur + giãn theo hướng bay ở đoạn nhanh); lúc nhả thẻ là khoảnh khắc ultimate 3 giai đoạn (cờ `blast` trong `AuthTransitionContext.tsx`: launch 0ms → impact + hitstop 400ms → hết hitstop 520ms → hết blast 1600ms; `busy = leaving || blast !== null` chặn bấm liên tiếp): **(1) tích năng lượng** lúc thu thẻ — ánh sáng bị hút về lõi đèn (`.auth-charge-glow` sáng dần), các vật thể hơi nghiêng về lõi (`charge-pull`, kéo về 28% lực đẩy ngược), vòng hào quang siết lại + sáng hơn (`halo-tighten`, scale 0.9); **(2) phóng** — lõi đèn bùng sáng, lồng đèn giật lùi (`lantern-recoil`), camera giật ngược một nhịp (`camera-kick` trên `.auth-shell`), thẻ lao đi để lại vệt năng lượng (`.auth-flight-trail`), hạc chao mạnh (`crane-bank`, nghiêng 22°) + quỹ đạo bị ép méo (`orbit-squeeze`) rồi bật lại; **(3) va chạm** — thẻ tới trung tâm thì hit stop cực ngắn (thẻ nén lại scale 0.9×0.94, giữ ở 62–68% keyframe `card-release` 0.7s; toàn cảnh khựng 120ms bằng `animation-play-state: paused`), ánh sáng co về tâm thẻ (`.auth-impact-converge`), rồi chính thẻ nổ xung kích thứ hai lớn hơn: 3 vòng dư chấn (`.auth-impact-ring-1/2/3`, scale →9, lệch 0/0.12/0.24s, mép sắc), chớp sáng tràn rìa màn hình (`.auth-impact-flash`), lớp khúc xạ (`.auth-impact-refract`, backdrop-filter blur + scale 1.03), camera rung mạnh rồi giảm nhanh (`camera-shake` 0.7s), thẻ bật vượt tâm rồi dội lại khóa vào vị trí, viền thẻ cháy sáng rồi hạ dần (transition box-shadow: chớp vào 0.08s, hạ về 1.2s). **Lực đẩy tính theo khoảng cách thật:** hàm `pushVars(x, y, weight)` trong `AuthBackdrop.tsx` (tâm nổ phase 2 = lõi đèn, phase 3 = giữa thẻ; càng gần càng mạnh, càng xa phản ứng càng chậm — độ trễ = khoảng cách × 0.0022s; weight riêng: hạt 1.6, hoa đăng 1.3, mây 1.2, hạc 1.0, khối 0.9, tinh cầu 0.8, quỹ đạo 0.7; lồng đèn/hành tinh/đường chấm nối hardcode biến trong CSS). Lực đẩy chạy bằng **Web Animations API** (`useEffect` theo `leaving`/`blast`, animate trực tiếp `translate`/`rotate`/`scale`) — KHÔNG dùng CSS `animation` cho lực đẩy, vì CSS animation sẽ thay thế hiệu ứng nền (bay, rơi, xoay) làm vật thể biến mất rồi đột ngột xuất hiện (lỗi gặp 25/11, đã sửa). Hồi phục bằng lò xo có dư chấn (keyframes lò xo trong JS, vượt tâm rồi dội lại). Hit stop 80ms. Blur lớp khúc xạ 2px để bớt giật. **prefers-reduced-motion:** tắt hết rung/biến dạng/đẩy, chỉ giữ chớp sáng ngắn 0.5s. **Mở trang lần đầu:** nền sáng dần (`.auth-backdrop`, 1s) + tia sáng quét chéo (`.auth-entrance-sweep`) + lồng đèn phản ứng khi tia quét đi qua (`.auth-lantern-flare`, chớp sáng 1.1s ở 0.7s) + thẻ xuất hiện bằng 3D có quán tính (`.is-first-load .auth-card`, keyframes `card-first-in`, nghiêng + rơi + dội lại, 0.9s). **Thẻ kiểu game cao cấp:** nền kính gradient theo hướng sáng (sáng trên-trái, tối dưới-phải) + viền kim loại (highlight trong trên/trái, tối dưới/phải) + bóng đổ sâu. **Lỗi validation:** dòng lỗi trượt vào + rung nhẹ (`error-in`), ô nhập viền đỏ khi form có lỗi. **OTP:** bước đã xong phát sáng (`.auth-step-done`), bước hiện tại thở (`.auth-step-current`, pulse 1.6s). **Focus/nút:** focus ô nhập thì viền sáng chạy quanh ô (`input-focus-run`) + nhãn sáng lên tức thì (`label:has(+ .auth-input:focus)`); bấm nút thì nút nén lại (`:active` scale 0.96) + sáng lan ra, đang xử lý thì có spinner + shimmer (`.btn-neon:disabled`). **Background không reset khi chuyển trang:** backdrop chỉ mount 1 lần trong layout dùng chung `src/app/(auth)/layout.tsx` (route group nên URL vẫn là `/login`, `/register`, `/forgot-password`), cờ `leaving` dùng chung qua `AuthTransitionContext.tsx` (layout tự hạ cờ trước khi vẽ trang mới bằng `useLayoutEffect` theo pathname) — sao, hạc, hoa đăng, mây… tiếp tục chuyển động từ đúng chỗ đang chạy.
- **Ánh sáng phản ứng theo xung kích (25/11/2026):** sóng ánh sáng đi trước sóng đẩy (nhanh gần gấp đôi, độ trễ = độ trễ đẩy × 0.55) — hạc, mây, hoa đăng, hạt, lồng đèn sáng lên (brightness 1.9, lồng đèn 2.2) rồi tối lại theo khoảng cách, chạy bằng Web Animations API (`flashAll` trong `AuthBackdrop.tsx`, đọc filter gốc từng vật để giữ blur của mây). Viền thẻ sáng dần khi sóng từ lồng đèn tới gần (`.auth-shell.is-launching .auth-card`, transition box-shadow 0.4s) rồi cú nổ tiếp nối bằng burn.
- **Thẻ lắp ráp sau cú nổ (25/11/2026):** khi thẻ khóa vào tâm (`is-impact`), logo, tiêu đề, ô nhập hiện lần lượt (keyframes `assemble-in`: logo 0s, tiêu đề 0.05s, phụ đề 0.1s, các field trong form 0.12–0.33s, link 0.36s, tổng ~0.5s) như giao diện vừa kích hoạt; chỉ chạy sau chuyển trang, lần mở đầu không chạy.
- **Âm thanh tùy chọn (25/11/2026):** tổng hợp bằng Web Audio (`src/lib/sound.ts`, không cần file) — bản BOM TẤN (user chọn kiểu "bom tấn ầm ầm" sau 2 lần chê bản cũ): hút năng lượng lúc thu thẻ là rumble trầm dâng (sawtooth 48→72Hz qua lowpass + braam sine 58→82Hz + noise spool, 0.7s, như động cơ gầm lên), phóng lúc launch là whoosh sâu + đấm sub-bass (noise lowpass 2500→180Hz + sine 75→38Hz + crack, 0.45s), va chạm lúc impact là BOOM điện ảnh (sub-bass sine 75→38Hz gain 0.7 vang 0.8s + braam sawtooth 55Hz qua lowpass 280Hz + nổ trầm + crack mở đầu); master gain 0.6; AudioContext mở trong pointerdown đầu tiên; nút loa góc trên phải layout auth (trạng thái lưu localStorage `auth-sound-muted`).
- **Chuyển cảnh sau đăng nhập (25/11/2026):** đăng nhập/đăng ký xong thì thẻ bay vào cổng (keyframes `card-exit`, to dần + mờ đi, 0.55s) + màn tối dần (dùng lại `.auth-darken`), cờ `exiting` trong `AuthTransitionContext.tsx`, rồi mới `router.push("/")`; bản đồ mở ra từ vũ trụ (lớp phủ `.map-cosmic-entrance` gradient navy mờ dần 0.9s, chỉ khi sessionStorage có cờ `justLoggedIn`, `FloodApp.tsx` đọc + xóa cờ lúc mount).
- **Bố trí:** thẻ hẹp (max 384px) căn giữa, logo + tiêu đề căn giữa ở đầu thẻ, các field xếp dọc, nút full chiều rộng.
- **Đặc tả:** client component, dùng `signIn` / `signUp` từ `src/lib/auth-client.ts`; mọi request đi qua API route `src/app/api/auth/[...all]/route.ts`.
- **Ghi chú:** phần auth này do Muse làm theo lệnh của Ân (vốn là phần của Phát) — Phát đọc lại code ở `src/lib/auth.ts` + `src/lib/auth-client.ts` để giải thích được lúc vấn đáp, và ghi phần của mình trong AI_LOG.md của nhóm (đồ án nhóm là Mức AI 4).

## 7. Header — `src/components/Header.tsx`

- **Chức năng:** logo giọt nước (SVG, không dùng ảnh), tên "Bản đồ ngập" + dòng phụ "Việt Nam - do người dân báo", nút neon "Báo điểm ngập" (mở form). Khi đã đăng nhập thì hiện "Xin chào, {tên}" + nút "Đăng xuất" (gọi `signOut`, cookie session bị xóa); chưa đăng nhập thì hiện link "Đăng nhập".
- **Màu sắc:** nền trắng; logo nền cyan `#0891B2` chữ trắng, phát sáng dịu theo nhịp (`.logo-glow`); tên app là chữ gradient cyan → tím → hồng chạy nhẹ (`.title-gradient`); viền dưới header là đường gradient cyan → tím (`.header-neon`).
- **Bố trí:** cao 56px, các nút dồn phải.
- **Đặc tả:** props `user` (lấy từ `useSession()` trong `FloodApp`), `onReport`, `onLogout`.

## 8. Dữ liệu và hàm dùng chung — `src/lib/`

- `types.ts`: kiểu `FloodReport` (khớp schema Prisma ở `database/`) và `Severity` ("nhe" | "vua" | "nang").
- `mockData.ts`: 7 điểm ngập mẫu rải khắp cả nước (Hà Nội, Vinh, Huế, Đà Nẵng, Nha Trang, Quận 6 TP.HCM, Cần Thơ), thời gian tạo tính theo lúc tải trang nên độ mờ luôn thấy được. Ảnh mỗi điểm là ảnh ngập THẬT của vùng đó lấy từ báo chí (đã kiểm chứng tải được ngày 25/11/2026: Hà Nội — Dân Việt, Vinh — Thương hiệu & Công luận, Huế — Thể thao & Văn hóa, Đà Nẵng — Lao Động, Nha Trang — SaoStar, TP.HCM — World Bank, Cần Thơ — NLT Group) — ảnh minh họa cho vùng, không phải ảnh chụp đúng con đường đúng thời điểm của báo cáo mẫu; dữ liệu thật dùng ảnh người dân tự chụp kèm báo cáo. `MAP_CENTER` = [15.0, 108.0] (giữa Việt Nam), `MAP_ZOOM` = 6, `VIETNAM_BOUNDS` = [[8.5, 102.0], [23.5, 110.0]] (Móng Cái → Cà Mau). Khi Quân seed xong và Phát làm xong API thì thay bằng dữ liệu thật.
- `flood.ts`: `severityOf` (mức → màu/nhãn, tông neon sáng dịu), `ageOpacity` (tuổi → độ mờ), `timeAgo` ("20 phút trước"), `trustScore` (đúng − sai).
- `TimeAgo.tsx` (component): hiển thị "X phút trước" — chỉ render sau khi mount ở client để tránh lỗi hydration (server và client tính `Date.now()` khác nhau nên `timeAgo` ra 2 kết quả khác nhau; lỗi gặp 25/11: server "43 phút trước", client "20 phút trước"). Dùng trong `FloodList` và thẻ chi tiết ở `FloodApp`; độ mờ theo tuổi trong `FloodList` cũng chỉ áp sau khi mount (trước đó opacity 1 cho khớp server). Popup bản đồ (`FloodMap`, ssr:false) dùng thẳng `timeAgo` vì không qua SSR.
- `routing.ts`: tìm đường tránh ngập — `geocode`/`reverseGeocode` (Nominatim, OpenStreetMap), `reverseGeocodeDetail` (trả về địa điểm/đường/hẻm-khu phố/phường/quận/thành phố/tỉnh để tooltip hiện đầy đủ về vùng đó), `getRoutes` (OSRM, lấy đường đi + đường thay thế), `crossedFloods` (điểm ngập nào nằm trong vùng đệm của đường đi thì coi là đi qua; đệm theo mức ngập: Nhẹ 60m, Vừa 100m, Nặng 150m), `rankRoutes` (xếp hạng: ít ngập đi qua nhất thì tốt nhất, nặng tính nặng hơn; bằng nhau thì đường ngắn hơn thắng), `formatDistance`/`formatDuration`.
- `eateries.ts`: quán ăn gần đây — `fetchEateries(bounds)` lấy quán ăn/cafe/ăn nhanh trong khung bản đồ qua Overpass API (OpenStreetMap, miễn phí, tối đa 100 quán), `EATERY_LABEL` (Quán ăn / Ăn nhanh / Cà phê).
- `liveFeed.ts`: luồng dữ liệu trực tiếp mô phỏng ở phía giao diện — `randomLiveEvent()` sinh sự kiện (báo cáo mới / mực nước đổi / lượt xác minh), `applyLiveEvent()` áp sự kiện vào danh sách (tối đa 20 điểm). Khi backend xong thì thay bằng poll API / WebSocket cùng kiểu `LiveEvent`.
- `sound.ts`: âm thanh tổng hợp bằng Web Audio — bản BOM TẤN (xem mục 6).
- `auth.ts`: cấu hình Better Auth (email + mật khẩu, plugin emailOTP cho quên mật khẩu).
- `auth-client.ts`: client auth (`signIn`, `signUp`, `signOut`, `useSession`, `emailOtp`).
- `email.ts`: gửi mail OTP (Gmail SMTP nếu có `EMAIL_USER` + `EMAIL_PASS`, chưa có thì in mã ra console server).
- `prisma.ts`: Prisma Client cho Neon Postgres (chạy `npx prisma generate` để sinh `src/generated/prisma`; import từ `@/generated/prisma/client` vì Prisma 7 không sinh file `index.ts`).

## Tìm đường tránh ngập — `src/components/RoutePanel.tsx` + `src/lib/routing.ts` (25/11/2026)

- **Chức năng:** khung tìm đường nằm trong tab "Tìm đường" của sidebar (không còn nổi trên bản đồ để bản đồ trống, dễ nhìn). Nhập điểm đi / điểm đến bằng 1 trong 3 cách: gõ địa chỉ (gợi ý tự động từ Nominatim, giới hạn Việt Nam), bấm nút "Bản đồ" rồi bấm chọn trên bản đồ, hoặc nút "Vị trí" để lấy vị trí hiện tại làm điểm đi (cần quyền vị trí của trình duyệt). Có nút "Đổi chiều". Bấm "Tìm đường tránh ngập" thì app gọi OSRM lấy đường đi + các đường thay thế **cho cả 2 chế độ cùng lúc (Xe máy / Ô tô và Đi bộ, gọi song song, chế độ nào lỗi thì chế độ kia vẫn hiện)**, rồi tự kiểm tra từng đường xem có đi qua điểm ngập không (điểm ngập nằm trong vùng đệm quanh đường thì tính là đi qua; đệm theo mức ngập: Nhẹ 60m, Vừa 100m, Nặng 150m) và chọn đường tránh ngập tốt nhất cho từng chế độ (ít ngập nhất, nặng tính nặng hơn; bằng nhau thì đường ngắn hơn thắng). Đường được chọn vẽ bằng Polyline cyan trên bản đồ, điểm đi là chấm xanh lá "A", điểm đến là chấm hồng "B", điểm ngập mà đường đi qua được khoanh tròn đỏ đứt nét. Tab "Tìm đường" hiện chấm xanh khi đang có đường đi; khi đang chọn điểm trên bản đồ thì có dòng nhắc nổi ở đầu bản đồ.
- **Kết quả:** hiện **2 thẻ so sánh (mỗi chế độ 1 thẻ: quãng đường + thời gian + nhãn "Tránh được ngập" (xanh lá) hoặc "Đi qua N điểm ngập" (đỏ))**; bấm vào thẻ nào thì vẽ đường của chế độ đó lên bản đồ (thẻ đang chọn viền cyan + bóng). Thẻ đang chọn mà có điểm ngập đi qua thì liệt kê danh sách các điểm đó (tên đường + mức nước). Nếu chế độ đang chọn có nhiều đường thay thế thì liệt kê để người dùng bấm đổi đường (đường tốt nhất có ghi "tốt nhất"). Nút "Xóa đường đi" để xóa.
- **Giới hạn đã biết:** OSRM không biết chỗ nào ngập — app chỉ chọn trong các đường OSRM trả về đường nào tránh ngập tốt nhất; nếu mọi đường đều đi qua ngập thì báo rõ chứ không bịa ra đường vòng. Định tuyến dùng server demo công cộng của OSRM (miễn phí, không cần key) và Nominatim (OpenStreetMap) — dùng cho đồ án/demo thì ổn, lên production nên tự host OSRM hoặc dùng dịch vụ trả phí. Khoảng cách điểm-đường tính bằng xấp xỉ mặt phẳng địa phương (đủ chính xác trong vài km).
- **Đặc tả:** state tìm đường giữ ở `FloodApp` (`routeFrom`, `routeTo`, `routePicking`, `routeModes` (mỗi chế độ 1 danh sách đường), `routeModeIdx`, `activeRouteMode`, `routeLoading`, `routeError`); `findRoute(from, to)` lấy cả 2 chế độ song song bằng `Promise.allSettled`; `RoutePanel` là khung giao diện (ô nhập + gợi ý + 2 thẻ so sánh + đường thay thế), `FloodMap` vẽ đường + khoanh vùng ngập + chấm A/B và xử lý bấm chọn điểm trên bản đồ (khi đang chọn điểm đi/đến). Khi backend xong, `rankRoutes` dùng dữ liệu thật thay cho `MOCK_REPORTS`.

## Quán ăn trên bản đồ — `src/lib/eateries.ts` + `FloodMap.tsx` (25/11/2026)

- **Chức năng:** nút "Quán ăn" ở tab "Điểm ngập" (dưới dòng đếm điểm ngập, hiện số lượng quán khi đang bật); bấm để bật/tắt. Khi bật, app tải các quán ăn, quán ăn nhanh và cà phê nằm trong khung bản đồ đang hiện (từ OpenStreetMap qua Overpass API, miễn phí, không cần key, tối đa 100 quán) và vẽ lên bản đồ bằng marker tròn cam chữ "Ă". Kéo/zoom bản đồ thì tải lại sau 600ms (debounce). Bấm vào marker thì popup hiện tên quán + loại (Quán ăn / Ăn nhanh / Cà phê) + nút "Chỉ đường tới đây" — bấm nút này thì quán thành điểm đến, app chuyển sang tab "Tìm đường", nếu đã có điểm đi thì tìm đường luôn (cả 2 chế độ).
- **Giới hạn đã biết:** dữ liệu quán do cộng đồng OpenStreetMap đóng góp — có chỗ thiếu, có chỗ thừa, không phải danh sách chính thức. Overpass là server công cộng miễn phí, tải nhiều có thể bị giới hạn — app đã debounce 600ms và chỉ tải khi bật.
- **Đặc tả:** `fetchEateries(bounds)` trong `src/lib/eateries.ts` (query Overpass QL: node + way có `amenity` là restaurant/fast_food/cafe trong khung; way lấy tâm qua `out center`); `MapBoundsReporter` trong `FloodMap.tsx` báo khung bản đồ cho `FloodApp` lúc mở bản đồ và mỗi lần kéo/zoom xong (`moveend`, dùng ref giữ callback để tránh gọi lại vô hạn); state quán ăn giữ ở `FloodApp` (`showEateries`, `eateries`, `mapBounds`), `handleRouteToEatery` đặt quán làm điểm đến.

## Rê chuột xem thông tin vùng — tooltip trên điểm ngập (25/11/2026)

- **Chức năng:** rê chuột vào 1 điểm ngập trên bản đồ thì hiện khung tooltip đầy đủ: địa chỉ báo cáo + thông tin khu vực thật từ Nominatim (địa điểm, đường, hẻm/khu phố, phường, quận, thành phố, tỉnh — chỉ hiện trường nào có) + mức nước + mức độ + thời gian + người báo + số lượt đúng/sai + ảnh thu nhỏ + dòng "Bấm để xem chi tiết". Bấm vào điểm thì mở popup chi tiết như cũ; popup đang mở thì tooltip ẩn đi để 2 khung không chồng lên nhau. Trên điện thoại không có rê chuột nên tooltip không hiện — bấm vào điểm vẫn mở popup như thường.
- **Đặc tả:** `reverseGeocodeDetail(lat, lng)` trong `src/lib/routing.ts` (Nominatim reverse, `addressdetails=1`, tiếng Việt); `FloodApp` tải thông tin khu vực cho từng điểm lúc mở trang, gọi cách nhau 1,1s theo giới hạn 1 req/giây của Nominatim (state `reportAreas`, ref `fetchedAreasRef` chống tải trùng; điểm nào chưa tải xong thì tooltip hiện "Đang tải thông tin khu vực…" rồi tự cập nhật); `FloodMap` vẽ `<Tooltip>` trong mỗi `CircleMarker` và theo dõi popup đang mở bằng `openPopupId` (eventHandlers `add`/`remove` của Popup).

## Trực tiếp như Google Maps — luồng live + ghim điểm kiểu Google Maps (25/11/2026)

- **Luồng trực tiếp:** bản đồ tự cập nhật liên tục mà không cần tải lại trang — cứ 8–16 giây lại có 1 sự kiện mới: báo cáo ngập mới xuất hiện, mực nước 1 điểm thay đổi, hoặc thêm lượt xác minh đúng/sai. Thanh "Trực tiếp" ở đầu tab Điểm ngập hiện chấm xanh nhấp nháy + giờ cập nhật lần cuối + nút Tạm dừng/Bật lại; khi có báo cáo mới thì hiện toast ở góc dưới trái trong 5 giây.
- **Mô phỏng ở phía giao diện:** dữ liệu live hiện tại là mô phỏng (`src/lib/liveFeed.ts`: `randomLiveEvent()` sinh sự kiện ngẫu nhiên, `applyLiveEvent()` áp vào danh sách) vì backend chưa xong — KHÔNG đụng database, backend hay AI. Khi Phát làm xong API, chỉ cần thay `randomLiveEvent()` bằng hàm poll API / WebSocket trả về cùng kiểu `LiveEvent` rồi gọi `applyLiveEvent()` — giao diện không đổi gì. Báo cáo live mới tối đa 15 điểm, tổng tối đa 20 điểm.
- **Báo điểm kiểu Google Maps:** bấm "+ Báo điểm ngập" (hoặc nút Báo điểm ngập ở header) thì vào thẳng chế độ chọn trên bản đồ (không mở form trước); bấm 1 điểm trên bản đồ thì ghim đỏ rơi đúng chỗ đó (ghim xem trước `.picked-pin` trong `FloodMap`, `interactive={false}` để bấm lại được), form mở ra với tọa độ đúng điểm vừa bấm + ô địa chỉ tự điền tên đường/khu vực thật bằng reverse geocode (nếu người dùng đã tự gõ thì không ghi đè). Nút "Chọn trên bản đồ" trong form để chọn lại điểm khác.
- **Sửa lỗi cũ:** trước đây form mở ra với tọa độ mặc định giữa Việt Nam [15.0, 108.0] và gửi được luôn nếu người dùng không bấm "Chọn trên bản đồ", nên điểm báo cáo rơi ra giữa nước, hoàn toàn khác chỗ người dùng muốn — giờ form chỉ gửi được khi đã chọn điểm trên bản đồ (chưa chọn thì báo lỗi).

## 9. Quên mật khẩu — `src/app/(auth)/forgot-password/page.tsx`

- **Chức năng:** 3 bước: (1) nhập email → gửi mã OTP 6 số; (2) nhập mã → kiểm tra mã; (3) nhập mật khẩu mới 2 lần → đổi xong, về trang đăng nhập. Mã hết hạn sau 5 phút, nhập sai 3 lần thì mã vô hiệu (phải gửi mã mới). Có nút "Gửi lại mã". Bước 1 không tiết lộ email có tồn tại hay không (chống dò email).
- **Màu sắc (vũ trụ hạc giấy, 25/11/2026):** thẻ kính viền gradient neon như trang login; nút chính gradient neon (`.btn-neon`); ô nhập mã căn giữa, chữ to, cách đều; thanh 3 bước ở đầu thẻ (bước đã qua nền gradient cyan → tím, bước chưa tới nền xám nhạt); hộp thông báo nền cyan nhạt, hộp thành công nền xanh lá nhạt. Chuyển trang như mục 6.
- **Bố trí:** thẻ hẹp (max 384px) căn giữa như trang login/register.
- **Đặc tả:** dùng plugin emailOTP có sẵn của Better Auth (`src/lib/auth.ts`), không tự làm bảng OTP riêng — mã lưu trong bảng `verification`. Client gọi `authClient.emailOtp.requestPasswordReset` → `checkVerificationOtp` → `resetPassword`. Gửi mail qua `src/lib/email.ts` (xem mục Auth — setup).

## 10. Auth — setup (làm 1 lần, trước khi chạy auth thật)

1. **Database (Quân):** tạo project Neon mới cho nhóm (đừng dùng chung DB Finance Planner). Lấy connection string, điền vào `frontend/.env` (chỗ `DATABASE_URL`). Secret `BETTER_AUTH_SECRET` đã tạo sẵn trong `.env` (đừng chia sẻ, đừng commit — `.env` đã bị chặn bởi `.gitignore`).
2. **Migration:** mở Neon Console → SQL Editor, paste toàn bộ `frontend/prisma/migrations/auth.sql` rồi Run (tạo 4 bảng user/session/account/verification). Máy Mac chặn cổng 5432 nên không chạy `prisma migrate` từ local được.
3. **Sinh Prisma Client:** trong `frontend/` chạy `npx prisma generate` (sinh ra `src/generated/prisma`). Lưu ý Prisma 7: `schema.prisma` không còn dòng `url = env("DATABASE_URL")` trong `datasource` (lỗi P1012) — URL nằm trong `prisma.config.ts`; import client từ `@/generated/prisma/client`, không import cả folder.
4. **Chạy:** `npm install` rồi `npm run dev`.
5. **Deploy (Ngọc):** trên Vercel nhập 3 biến `DATABASE_URL`, `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL=https://<domain-vercel>` (URL production, không phải localhost). Root Directory trên Vercel chọn `frontend` (app Next.js nằm trong `frontend/`, không phải root repo).
6. **Email OTP:** để mã gửi về email thật, cần Gmail SMTP — tạo App Password 16 ký tự trong tài khoản Google rồi điền `EMAIL_USER` + `EMAIL_PASS` vào `.env` (và biến môi trường Vercel). Chưa có thì mã chỉ in ra console của server (chạy dev thì xem ở terminal, deploy rồi thì xem trong Vercel → Logs) — chỉ để test, không dùng cho demo trước lớp.
7. **Giới hạn đã biết:** máy Mac chặn cổng 5432 nên `npm run dev` ở local có thể không nối được Neon — mở app khi chưa đăng nhập sẽ bị chuyển về `/login` (middleware), và đăng nhập/đăng ký sẽ báo lỗi kết nối cho tới khi có `DATABASE_URL` thật. Test đăng nhập thật trên bản deploy Vercel (Vercel nối Neon bình thường). Sau khi deploy, test 1 vòng: đăng ký → đăng nhập → quên mật khẩu (nhận OTP) → đăng nhập bằng mật khẩu mới.

## Việc còn lại (nối backend)

- Thay `MOCK_REPORTS` bằng dữ liệu từ API (Phát) + seed thật (Quân).
- `ReportForm.onSubmit` → Server Action tạo `FloodReport`; `VerifyButtons.onVote` → Server Action tạo `ReportVerification` (xem lưu ý đổi tên ở `database/README.md`).
- Upload ảnh thật thay cho link ảnh (nếu còn thời gian).

## 5 PR gợi ý (mỗi PR nhỏ, tự review chéo)

1. Scaffold Next.js + CI ở repo root. 2. Bản đồ Leaflet + mock data. 3. Danh sách + lọc + thẻ chi tiết. 4. Form báo cáo + chọn vị trí trên bản đồ. 5. Auth (Better Auth + OTP) + login/register/forgot-password + README này.

## Xem trước hiệu ứng auth qua link tạm (25/11/2026)

- Mở `/login?preview=effects` qua Cloudflare Quick Tunnel để tự chạy chuỗi lồng đèn hút thẻ → phóng thẻ → xung kích từ thẻ sau khi trang đã hiện. Nút **Xem lại hiệu ứng** cho phép phát lại nếu người xem bỏ lỡ. Cũng dùng được với `/register?preview=effects` và `/forgot-password?preview=effects`.
- Lượt tự chạy không phát âm thanh vì trình duyệt chỉ cho phép phát sau tương tác của người dùng; bấm **Xem lại hiệu ứng** để nghe âm thanh nếu chưa tắt tiếng. Chế độ giảm chuyển động của thiết bị vẫn được tôn trọng.
- Đã kiểm thử: `npx tsc --noEmit`; trang `/login?preview=effects` tự chạy, phát lại được, hiển thị ba vòng xung kích rồi trở về form; link tunnel trả HTTP 200. Kiểm thử đăng nhập thật vẫn cần Neon và cấu hình auth hợp lệ.

## Sau khi xong code, bổ sung theo quy tắc nhóm

Ai phụ trách phần nào thì ghi vào README này: đã làm gì, chức năng gì, vì sao, kiểm thử giao diện có bể không, thiếu gì thì ghi ra. Nhớ test: mở trên điện thoại (bố trí mobile), bấm marker, gửi thử 1 báo cáo, bấm xác minh 2 lần (lần 2 phải bị chặn), đăng ký → đăng nhập → quên mật khẩu (sau khi deploy).
