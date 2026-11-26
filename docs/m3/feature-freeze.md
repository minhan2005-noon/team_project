# Feature freeze M3

Hạn M3 là 23:59 thứ Hai 30/11/2026 theo đề bài. Bản local được chuẩn bị trên nhánh codex/m3-quality, dựa trên commit faa37ee và các thay đổi chatbot đã có khi bắt đầu. Đây là ứng viên để nhóm review và chốt freeze.

## Phạm vi tính năng cần giữ ổn định

- Đăng ký, đăng nhập, đăng xuất, khôi phục mật khẩu bằng OTP.
- CRUD báo cáo ngập, ảnh, xác minh đúng/sai và quyền sở hữu.
- Bản đồ, lọc, thời gian, trạng thái rút nước, bình luận và điểm tin cậy.
- Tìm đường, insights, shop giữ hàng và chatbot hiện có trong repo.
- Migration, biến môi trường, Docker và kiểm tra CI.

Sau khi nhóm chốt, ưu tiên sửa lỗi và xử lý review trong phạm vi này. Mỗi sửa đổi cần issue/PR và test phù hợp. Nhánh này chưa được đẩy trong phiên chuẩn bị M3; workflow GitHub mới cần chạy trên commit được nhóm chọn làm mốc freeze.

## Các mục cần xác nhận trước khi nộp

- [ ] Chốt commit SHA của ứng viên sau review và chạy CI mới trên chính SHA đó.
- [ ] Đính kèm draft/PR quality thật và link CI tương ứng.
- [ ] Nhận và xử lý review chéo từ nhóm khác, có link và xác nhận lại.
- [ ] Kiểm tra bản deploy tương ứng sau khi được nhóm cho phép phát hành.
- [ ] Chốt tài khoản demo và cách đáp ứng tiêu chí vai trò độc lập của M2.

Các quyền hiện tại dựa vào phiên và sở hữu tài nguyên. Schema User chưa có role độc lập. Kết quả này cần được nhóm đối chiếu yêu cầu môn khi chốt bản nộp.
