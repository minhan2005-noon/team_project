# Kết quả kiểm chứng M3

Kết quả được ghi ngày 26/11/2026 cho lượt kiểm chứng M3 dựa trên commit `faa37eeb4866ca916320bb79e75b31de78114207`. Các số liệu dưới đây được trích từ bản tổng hợp M3 và ba lượt Lighthouse cùng ngày. Đây là mốc lịch sử của M3. Lượt CI cũ để đối chiếu là [GitHub Actions #45772807279](https://github.com/minhan2005-noon/team_project/actions/runs/45772807279).

| Hạng mục | Kết quả ghi nhận |
| --- | --- |
| AI | 14 bài đạt |
| Frontend | 15 bài đạt |
| Backend trên PostgreSQL | 10 bài đạt, 0 bài bỏ qua |
| Playwright desktop và mobile | 4 bài đạt |
| Smoke HTTP | 5 nhóm đạt |
| Lint | 0 lỗi, 24 cảnh báo |
| TypeScript | Đạt |
| Build production | Đạt trong Docker |
| Review chéo | Chờ minh chứng tại thời điểm ghi |

## Lighthouse mobile

| Môi trường và màn hình | Giờ đo UTC | Hiệu năng | Trợ năng | Thực hành tốt | SEO |
| --- | --- | ---: | ---: | ---: | ---: |
| Bản triển khai, đăng nhập | 08:30 | 91 | 98 | 100 | 91 |
| QA cục bộ, đăng nhập | 08:31 | 86 | 100 | 100 | 91 |
| QA cục bộ, bản đồ có phiên thử nghiệm | 08:35 | 78 | 100 | 96 | 100 |

Điểm phụ thuộc kết nối mạng, CPU và ảnh nền bản đồ. Để kiểm chứng một commit mới, chạy lại theo [hướng dẫn M3](kiem-chung.md) và đối chiếu [workflow của repository](https://github.com/minhan2005-noon/team_project/actions/workflows/ci.yml).

## Lưu giữ minh chứng

Có thể chia sẻ bảng kết quả này cùng đường dẫn đến lượt CI của commit được chọn. Báo cáo thô được lưu cục bộ trong thư mục Git bỏ qua hoặc trong artifact CI 14 ngày từ môi trường QA dùng tài khoản thử nghiệm. Bản báo cáo thô từng công khai vẫn có thể xuất hiện trong commit cũ, fork hoặc bản sao đã tải xuống.
