# Hồ sơ review chéo M3

## Trạng thái ngày 26/11/2026

Chưa nhận được tên nhóm review, link nhận xét hay nội dung review chéo. GitHub API trả danh sách review rỗng cho PR #1 và #2 tại thời điểm kiểm tra. Hai PR đã merge và CI hiện hữu thành công là minh chứng quy trình riêng, chưa xác định được review đến từ nhóm khác.

## Phiếu gửi cho nhóm reviewer

- Repository https://github.com/minhan2005-noon/team_project
- Production https://teamproject-sand.vercel.app
- Phạm vi gồm auth, hai CRUD báo cáo/xác minh, quyền sở hữu, ảnh và trải nghiệm mobile.
- Đầu ra cần nhận gồm tên nhóm/người review, ngày, link issue/PR, bước tái hiện, mức ảnh hưởng và kết quả mong đợi.
- Đối chiếu phiên hết hạn, sửa/xóa báo cáo người khác, phiếu trùng, upload ảnh sai định dạng, mất mạng và sử dụng bằng bàn phím.

| ID | Nhóm / reviewer | Link nhận xét | Vấn đề / cách tái hiện | Cách xử lý | Commit / test | Xác nhận lại |
| --- | --- | --- | --- | --- | --- | --- |
| Chờ review | Chưa cung cấp | Chưa cung cấp | Chưa nhận nội dung | Chờ nhận xét thật | Chờ PR | Chưa thực hiện |

## Những lỗi tìm được khi tự rà M3

| Mục | Nguyên nhân | Sửa và minh chứng |
| --- | --- | --- |
| Xóa user thất bại | FK audit SET NULL tạo UPDATE, bị trigger append-only từ chối | Bỏ FK, giữ định danh lịch sử; kiểm tra PostgreSQL giữ log nguyên vẹn và vẫn chặn UPDATE/DELETE |
| Kiểm tra trigger có thể nhầm schema | Tra pg_trigger chỉ bằng tên | Bổ sung tgrelid theo bảng audit_log của schema hiện tại |
| Constraint có thể bị bỏ qua ở schema QA | Tra pg_constraint chỉ bằng tên | Bổ sung conrelid của flood_report |
| Nhãn auth và main landmark | Label chưa có htmlFor/id, màn hình auth chưa có main | Bổ sung markup và Playwright kiểm tra bàn phím |
| Chữ trắng trên nút lọc cyan | Tương phản dưới chuẩn 4.5:1 trong Lighthouse | Dùng chữ tối trên nút đang chọn, đo lại Lighthouse |
| Ref bản đồ cập nhật trong render | cbRef.current được ghi ngay khi render | Chuyển cập nhật ref vào effect |

Những phát hiện này thuộc tự rà mã nguồn. Sau khi có review chéo, ghi nhận xét thật vào bảng, sửa lỗi và dẫn commit/PR cùng kết quả xác nhận của reviewer.
