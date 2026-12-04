# Ứng dụng Bản đồ ngập cho iOS

App dùng Expo/React Native, TypeScript, Expo Router, TanStack Query và Better Auth. Bản đầu có đăng ký/đăng nhập, bản đồ, chọn vị trí, báo ngập kèm ảnh và xác minh báo cáo. Dữ liệu vẫn đi qua các API Next.js và backend hiện có; app không chứa khóa nội bộ.

## Chạy thử

1. Chạy frontend, backend, AI và database **từ cùng nhánh này**, theo `../README.md`. Bản frontend đang chạy cần có plugin `@better-auth/expo` của nhánh này; server production chưa triển khai nhánh sẽ chưa có cấu hình đó.
2. Trong `mobile/`, chạy `npm ci`, sao chép `.env.example` thành `.env`, rồi đặt `EXPO_PUBLIC_API_URL` thành **origin của frontend Next.js**, không phải cổng backend. Dùng địa chỉ HTTPS truy cập được từ điện thoại, ví dụ HTTPS tunnel tới máy chạy frontend. Trên iOS Simulator của Mac có thể dùng `http://localhost:3100` khi frontend chạy trên cùng máy. `localhost` trên iPhone thật trỏ về chính điện thoại. Biến `EXPO_PUBLIC_*` nằm trong ứng dụng: không đặt secret vào đây.
3. Chạy `npx expo start` và mở bằng development build trên iPhone hoặc simulator. Để dùng Expo Go với server chạy chế độ development, server cho phép origin `exp://`; production chỉ tin scheme của app. Nếu thay đổi URL, khởi động lại Metro.
4. Đăng nhập bằng tài khoản dự án, chọn điểm trên bản đồ hoặc vị trí hiện tại, rồi gửi báo cáo. Muốn xác minh, dùng tài khoản khác với người tạo.

App yêu cầu quyền vị trí khi chọn vị trí hiện tại, và quyền ảnh/máy ảnh khi thêm ảnh. API nhận JPEG, PNG hoặc WebP tối đa 2 MiB; nếu chọn ảnh HEIC hoặc ảnh lớn, cần đổi định dạng/giảm kích thước trước. Mức nước là số người dùng ước lượng, không phải phép đo từ ảnh.

## Kiểm tra và build

Chạy `npm run typecheck` và `npx expo export --platform ios` để kiểm tra TypeScript và bundle. Build native và thử trên simulator cần macOS/Xcode hoặc dịch vụ build/simulator từ xa. Trước khi phát hành, nhóm cần chọn bundle identifier thuộc tài khoản Apple của mình (giá trị trong `app.json` chỉ là đề xuất), cấu hình chứng chỉ và thử trên thiết bị thật.

Chưa có push notification, hàng đợi offline, chỉnh sửa/xóa báo cáo, khôi phục mật khẩu hay các chức năng quản trị trong app. API cảnh báo hiện tại chưa tự gửi push lên iPhone.
