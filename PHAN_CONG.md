

## 5 vai trò

| # | Vai trò | Người phụ trách | Thư mục | Việc chính |
|---|---------|----------------|---------|-----------|
| 1 | Frontend | Ân | `frontend/` | Bản đồ, form báo cáo, xác minh, login/register UI |
| 2 | Auth + Backend | Phát | `backend/` | Better Auth, requireUser, Server Actions, API |
| 3 | Database | Quân (tk sv) | `database/` | Prisma schema, migration, seed |
| 4 | AI — lọc báo cáo sai | Tuấn | `AI/` | Chấm điểm tin cậy, ẩn báo cáo sai (stretch M2, chính M3) |
| 5 | Deploy + Môi trường | Ngọc | `docker/` + `he_thong_moi_truong/` | Vercel deploy, CI, biến môi trường |


## 2 CRUD chính của M2

- **CRUD 1 — Báo cáo điểm ngập:** vị trí (lat/lng + tên đường), mức nước ước lượng (cm), ảnh, thời gian.
- **CRUD 2 — Xác minh báo cáo:** người khác xác nhận đúng/sai 1 báo cáo, 1 người chỉ xác minh 1 lần cho 1 báo cáo.
- Đăng nhập: Better Auth email + mật khẩu, mọi thao tác lọc theo userId.


## Quy tắc nhóm (theo mô_tả_chung_cả_nhóm.md)

- Làm việc trên nhánh riêng, xong push lên nhánh dev, check dev ok thì lên main. Tuyệt đối KHÔNG push thẳng lên main (main là nhánh demo).
- Tuyệt đối KHÔNG push 2 folder `he_thong_moi_truong/` và `tài_liệu_dự_án/` lên bất kỳ nhánh nào. Chỉ push file có example, mô tả website, các chức năng.
- Mỗi người 5 PR đã merge + 5 lần review. Dưới 3 PR thì hệ số đóng góp tối đa 0,8.
- Ai phụ trách phần nào thì viết mô tả trong README của folder đó: làm gì, chức năng gì, vì sao, kiểm thử giao diện có bể không, thiếu gì thì ghi ra.
- Mỗi người tự ghi phần của mình trong AI_LOG.md (đồ án nhóm là Mức AI 4).
