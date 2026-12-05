# Ứng dụng Bản đồ ngập cho iOS

App dùng Expo/React Native, TypeScript, Expo Router, TanStack Query và Better Auth. App mở bản đồ công khai ngay, không cần đăng nhập: ai cũng xem được điểm ngập và báo điểm mới. Báo cáo gửi lên sẽ chờ quản trị viên duyệt rồi mới hiện lên bản đồ. Dữ liệu vẫn đi qua các API Next.js và backend hiện có; app không chứa khóa nội bộ.

Đăng nhập chỉ cần khi muốn xác minh báo cáo (bấm Đúng/Sai) hoặc là quản trị viên. App không có đăng ký mới — đăng ký công khai đã đóng trên server, tài khoản do quản trị viên tạo từ trang quản trị trên web.

## Chạy thử trên iPhone thật bằng Expo Go

Bản đồ dùng `react-native-maps` — thư viện này đã có sẵn trong Expo Go nên không cần build riêng (không cần tài khoản Apple trả phí, không cần App Store/TestFlight). Trên iOS, bản đồ dùng Apple Maps nên không cần key bản đồ.

1. Trên iPhone, cài app **Expo Go** từ App Store (miễn phí).
2. Trên Mac, trong `mobile/`, chạy `npm ci`. Mặc định app đã trỏ về bản web đang chạy (`https://teamproject-sand.vercel.app`), không cần file `.env`. Chỉ khi muốn trỏ về frontend chạy local thì sao chép `.env.example` thành `.env` rồi đặt `EXPO_PUBLIC_API_URL` thành origin của frontend (ví dụ `http://192.168.1.10:3100` — địa chỉ LAN của Mac, cùng mạng Wi-Fi với iPhone; `localhost` trên iPhone thật trỏ về chính điện thoại nên không dùng được). Biến `EXPO_PUBLIC_*` nằm trong ứng dụng: không đặt secret vào đây.
3. Chạy `npx expo start`, mở camera trên iPhone quét mã QR hiện trong terminal (hoặc mở link trong Expo Go). Điện thoại và Mac phải cùng mạng Wi-Fi. Nếu thay đổi URL, khởi động lại Metro.
4. Mở app là thấy bản đồ ngay. Chọn điểm trên bản đồ hoặc vị trí hiện tại, rồi gửi báo cáo — báo cáo sẽ hiện thông báo "đang chờ duyệt". Muốn xác minh, đăng nhập bằng tài khoản quản trị viên tạo, rồi bấm Đúng/Sai trên một điểm ngập.

App yêu cầu quyền vị trí khi chọn vị trí hiện tại, và quyền ảnh/máy ảnh khi thêm ảnh. API nhận JPEG, PNG hoặc WebP tối đa 2 MiB; app tự thu nhỏ + nén ảnh về cạnh dài tối đa 1920px, JPEG chất lượng 0.8 nếu ảnh quá lớn (ảnh HEIC vẫn cần đổi định dạng trước). Mức nước là số người dùng ước lượng, không phải phép đo từ ảnh.

## Báo nhanh (05/12/2026, nhánh feature/bao-nhanh-1-cham)

Cho người đang đi đường, mưa, tay ướt — báo trong vài giây, không cần gõ gì. Nút **"Báo nhanh"** ngay trên nút "Báo điểm ngập": bấm là app xin quyền vị trí, lấy vị trí hiện tại rồi mở camera ngay — chụp xong là gửi luôn với mức nước mặc định 15 cm, không cần bấm thêm; báo cáo ẩn danh, không hỏi tên/số điện thoại, địa chỉ để trống (server chấp nhận báo cáo chỉ có tọa độ, xem `backend/src/validation.js`). Nếu hủy chụp thì mở bảng báo nhanh để gửi không ảnh, đổi mức nước (10/25/45 cm) hoặc chụp lại; nếu gửi lỗi thì bảng báo rõ lỗi để bấm "Gửi ngay" lại. Báo cáo mới chờ quản trị viên duyệt rồi mới hiện lên bản đồ, giống báo cáo thường. Dùng `expo-location` và `expo-image-picker` đã có sẵn trong app (không thêm thư viện mới); ảnh tự nén qua `mobile/src/photo.ts` như form đầy đủ. Báo cáo không có địa chỉ thì thẻ chi tiết và ghim trên bản đồ hiện tọa độ thay tên đường (`displayAddress` trong `src/app/index.tsx`).

## Xác nhận tại chỗ bằng GPS (05/12/2026, nhánh feature/xac-nhan-tai-cho)

Vote đúng/sai bấm được từ bất cứ đâu nên vẫn bịa được; xác nhận tại chỗ bắt buộc người thật đang đứng gần điểm ngập. Trên thẻ chi tiết của một điểm, nếu có người xác nhận thì hiện "✓ X người xác nhận đang ngập tại chỗ" (và "Y người báo đã rút nước" khi có). Bấm "Lấy vị trí của tôi để xác nhận" để app lấy GPS (`expo-location` đã có sẵn): trong vòng 200 m quanh điểm ngập thì hiện 2 nút **"Đúng, đang ngập ở đây"** và **"Đã rút rồi"**; xa hơn thì chỉ hiện gợi ý "Đứng gần điểm ngập mới xác nhận được (bạn đang cách khoảng …)". Không cần đăng nhập — hoàn toàn ẩn danh; gửi xong app báo "Cảm ơn, đã ghi nhận xác nhận của bạn.". Khoảng cách tính bằng haversine (`mobile/src/geo.ts`, có test `geo.test.ts`); server kiểm tra lại khoảng cách trước khi ghi nhận, quá 200 m thì từ chối. Từ 2 người ở 2 địa chỉ mạng khác nhau trở lên báo "Đã rút" trong 24 giờ thì báo cáo tự động chuyển thành đã rút nước.

## Vùng hay ngập (05/12/2026, nhánh feature/vung-hay-ngap)

Ngày không mưa bản đồ trống trơn nên không có lý do mở app — lớp **"Vùng hay ngập"** vẽ thường trực các khu vực từng ngập nhiều lần (vòng tròn cam nhạt, khác hẳn ghim điểm ngập). Nút bật/tắt nằm ở khu vực dưới bản đồ (mặc định bật), kèm dòng "Vùng từng ngập nhiều lần, từ báo cáo đã có — không phải ngập lúc này." Bấm vào một vòng tròn thì thẻ chi tiết hiện số lần từng ngập, ngày ngập gần nhất và tên đường. Vòng tròn của `react-native-maps` không bấm được nên ở tâm mỗi vùng có huy hiệu cam ghi số lần từng ngập — bấm vào huy hiệu thì thẻ chi tiết hiện ở dưới. Vùng chỉ tính từ báo cáo thật đã duyệt: từ 3 báo cáo trở lên trong vòng 300 m mới thành một vùng (`getFloodZones` trong `mobile/src/api.ts`, tanstack query đồng bộ lại mỗi 5 phút; dòng hiển thị qua `zoneLines`, ngày qua `formatZoneDate`). Với dữ liệu hiện tại (3 điểm mẫu Quận 6 cách nhau trên 500 m) thì lớp này chưa hiện vùng nào — đó là đúng và trung thực, vùng chỉ xuất hiện khi có 3 báo cáo thật gần nhau. Không cần migration, không cần chạy gì trên Neon sau khi merge.

## Dự báo rút nước (05/12/2026, nhánh feature/du-bao-rut-nuoc)

Mỗi điểm ngập đang hoạt động hiện thêm dòng **"Dự kiến rút trong ~X giờ (ước lượng)"** trên thẻ chi tiết — chỉ khi có đủ lịch sử rút nước thật để ước lượng (trung vị thời gian rút của các báo cáo đã xong: từ 3 báo cáo trở lên trong vòng 1 km quanh điểm, không đủ thì trung vị toàn thành phố nếu có từ 5 báo cáo đã xong trở lên). Chưa đủ lịch sử thì không hiện gì. Với dữ liệu hiện tại (0 báo cáo đã xong) thì chưa điểm nào hiện ước lượng — đó là đúng, ước lượng chỉ xuất hiện khi có báo cáo thật đã rút nước. Dòng hiển thị qua `drainEstimateLine` trong `mobile/src/api.ts` (có test); số liệu do server tính sẵn trong trường `estimatedClearInHours`, không cần tuyến riêng.

## Bản tin ngập buổi sáng bằng AI (05/12/2026, nhánh feature/ban-tin-ngap-buoi-sang)

Mỗi sáng 7h, thẻ **"Bản tin ngập hôm nay"** hiện ở đầu khu vực dưới bản đồ — quận nào đang ngập, đường nào nặng nhất, mưa hôm nay ra sao. AI (Groq, giống chatbot) tóm tắt thành 2–4 câu ngắn bằng tiếng Việt từ báo cáo thật và dự báo mưa; thẻ ghi rõ giờ cập nhật và ghi "Tóm tắt bằng AI từ báo cáo thật và dự báo mưa" (khi Groq lỗi thì dùng bản mẫu viết thẳng từ số liệu). Không có báo cáo thì thẻ vẫn hiện với dự báo mưa + dòng "Hôm nay chưa có báo cáo ngập nào". Bản tin của một ngày chỉ tạo một lần (lượt mở đầu tiên sau 7h sẽ tạo rồi lưu vào bảng `daily_digest`, cả ngày không gọi Groq lại); không cần cron ngoài. Đọc qua `getDigest` trong `mobile/src/api.ts` (tanstack query, đồng bộ lại mỗi giờ; có test). Với dữ liệu hiện tại (3 báo cáo ACTIVE kiểu thử từ 04/12 + 1 RESOLVED, 3 điểm mẫu đã xoá) thì bản tin sẽ nói có 3 điểm ngập đang được báo và đường nặng nhất theo mức nước thật của chúng — không bịa thêm đường nào. Cần chạy migration `daily_digest.sql` trên Neon sau khi merge (xem mục web), nếu không chạy thì bản tin vẫn hiện nhưng không lưu cache.

## Kiểm tra và build

Chạy `npm run typecheck`, `npm test` và `npx expo export --platform ios` để kiểm tra TypeScript, test và bundle. Muốn chạy không cần Expo Go (build native trên máy), dùng `npx expo run:ios --device` trên Mac có Xcode — app cài trực tiếp lên iPhone, hết hạn sau 7 ngày với tài khoản Apple miễn phí. Trước khi phát hành, nhóm cần chọn bundle identifier thuộc tài khoản Apple của mình (giá trị trong `app.json` chỉ là đề xuất), cấu hình chứng chỉ và thử trên thiết bị thật.

Chưa có push notification, hàng đợi offline, chỉnh sửa/xóa báo cáo, khôi phục mật khẩu hay các chức năng quản trị trong app. API cảnh báo hiện tại chưa tự gửi push lên iPhone.
