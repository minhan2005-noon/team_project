# Frontend — Người phụ trách: Tuấn

## Mục tiêu

Giao diện web của bản đồ điểm ngập: bản đồ, form báo cáo, xác minh, đăng nhập.

## Việc phải làm cho M2

1. Bản đồ Leaflet + OpenStreetMap (miễn phí, không cần key) hiển thị các điểm ngập; điểm cũ mờ dần theo thời gian (mới < 1h đậm nhất, > 24h mờ hẳn).
2. Form báo cáo điểm ngập: bấm chọn vị trí trên bản đồ, nhập mức nước ước lượng (cm), ảnh (dán URL trước), mô tả, tên đường.
3. Danh sách điểm ngập + lọc (theo quận/đường, theo mức nước, theo thời gian).
4. Nút xác minh đúng/sai trên từng báo cáo (gọi API của backend).
5. Trang login/register (giao diện, logic đăng nhập nằm ở backend).

## 5 PR gợi ý

1. Scaffold Next.js trong `frontend/` + cài Leaflet.
2. Bản đồ + hiển thị điểm ngập.
3. Form báo cáo điểm ngập.
4. Danh sách + lọc + nút xác minh.
5. Login/register UI + sửa lỗi giao diện.

## Sau khi xong code thì bổ sung vào file này

- Làm gì, chức năng gì, vì sao làm như vậy.
- Kiểm thử giao diện xem có bể không, nếu có thì mô tả ra.
- Khi sai hay thiếu thì ghi ra: thiếu cái gì, cần bổ sung như nào.
