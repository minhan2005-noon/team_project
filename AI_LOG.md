# Nhật ký sử dụng AI

Mức AI của dự án được nhóm khai báo là Mức 4 trong PHAN_CONG.md. Bảng này ghi phần hỗ trợ có bằng chứng trong phiên chuẩn bị M3 ngày 26/11/2026. Mỗi thành viên cần bổ sung phần sử dụng riêng để đối chiếu PR và vấn đáp.

| Ngày | Công cụ | Việc nhờ AI | Yêu cầu tóm tắt | Kết quả sử dụng | Đã kiểm chứng / sửa | Commit / PR |
| --- | --- | --- | --- | --- | --- | --- |
| 26/11/2026 | Codex | Rà M3 và bổ sung chất lượng | Đối chiếu yêu cầu, rà CI, Lighthouse, test và lập báo cáo | Cấu hình lint, Vitest, Playwright, CI, hồ sơ M3 và báo cáo PDF | Chạy trên Docker QA riêng, so sánh GitHub Actions và đo Lighthouse | Nhánh codex/m3-quality, chờ commit/PR |
| 26/11/2026 | Codex | Sửa lỗi audit log | Tìm nguyên nhân test PostgreSQL xóa user thất bại | actorUserId là định danh lịch sử, bỏ FK SET NULL xung đột trigger bất biến | Test xóa tài khoản giữ nguyên log, sửa/xóa log bị từ chối; test tích hợp dùng PostgreSQL thật | Chờ commit/PR |
| 26/11/2026 | Codex | Khả năng tiếp cận | Kiểm tra nhãn input và nút lọc trên màn hình nhỏ | Liên kết nhãn auth, autocomplete, main, cảnh báo lỗi; đổi màu chữ nút lọc đang chọn | Playwright bàn phím/desktop/mobile và báo cáo Lighthouse HTML/JSON | Chờ commit/PR |
| 21/12/2026 | Muse (Ân AI) | Làm lại chỉ giao diện web bản đồ theo hướng animation + 3D | Giữ nguyên 100% tính năng/logic/API/auth/dữ liệu, chỉ đổi giao diện/bố cục/animation, nhánh riêng từ dev, PR vào dev, không tự merge bản chính | CSS giao diện trong globals.css + component UiMotion gắn hiệu ứng nghiêng thẻ/sóng lan nút + ghi README/AI_LOG | Chạy test + build frontend, xem bằng mắt desktop + điện thoại, kiểm tra diff chỉ gồm file giao diện/README/AI_LOG | Nhánh feature/giao-dien-3d-animation, PR vào dev (số PR ghi trong PR) |
| 21/12/2026 | Muse (Ân AI) | Sửa tiếp giao diện bản 2 trên cùng nhánh theo phán xét của trưởng nhóm (animation/3D còn yếu, bố cục chưa đẹp) | Xếp lại bố cục bản đồ tràn màn + cụm thẻ kính nổi + dock hành động, tăng mạnh animation/3D; giữ nguyên tính năng/logic/API/auth/dữ liệu, không merge bản chính | CSS bản 2 trong globals.css + UiMotion (nghiêng thẻ biên độ lớn, parallax nhiều lớp, hạt sáng) + thêm class giao diện ở FloodApp/Header/FloodMap + ghi README/AI_LOG | Test frontend 216/216, typecheck, build Next, chụp desktop 1440×900 + điện thoại 390×667 kiểm tra tràn ngang/nút bấm/hover thẻ | Nhánh feature/giao-dien-3d-animation, PR #105 vào dev, chờ trưởng nhóm xem trước |

| 21/12/2026 | Muse (Ân AI) | Làm bản 3 giao diện trên cùng nhánh theo phán xét của trưởng nhóm (bản 2 cột trái vỡ thẻ rời, tìm kiếm trùng, chữ bị bóp) và mở rộng sang đăng nhập/quên mật khẩu/quản trị/giới thiệu | Apple Maps sheet một tấm kính + Giọt Nhỏ 3D + bento điều hành số thật; đăng ký công khai vẫn đóng, chỉ làm đẹp form tạo tài khoản trong /admin; giữ nguyên tính năng/logic/API/auth/dữ liệu, không merge bản chính | CSS bản 3 trong globals.css + bento trình bày dùng dữ liệu sẵn ở FloodApp/AdminPanel + class giao diện ở Header/auth/InsightsPanel/giới thiệu + UiMotion mở rộng nghiêng thẻ/sóng lan + ghi README/AI_LOG | Test frontend 216/216, typecheck, build Next, chụp desktop 1440×900 + điện thoại 390×667 (kể cả đăng nhập/quên mật khẩu/giới thiệu/quản trị mẫu local), kiểm tra tràn ngang/nút bấm | Nhánh feature/giao-dien-3d-animation, PR #105 vào dev, chờ trưởng nhóm xem trước |
| 21/12/2026 | Muse (Ân AI) | Làm bản 4 chỉ trang quản trị trên cùng nhánh theo chốt của trưởng nhóm (radar tối + bản đồ trung tâm + Stripe số liệu/biểu đồ + kính aurora + Giọt Nhỏ dẫn dắt) | Chỉ giao diện /admin, giữ nguyên duyệt/từ chối/tài khoản/PDF/lá chắn bảo mật + nhật ký và giao diện bản 3 các trang còn lại; đăng ký công khai vẫn đóng; không merge bản chính | CSS bản 4 trong globals.css + AdminPanel xếp lại bố cục/trình bày số liệu-biểu đồ dữ liệu sẵn có + component AdminRadarMap (bản đồ radar ghim theo trạng thái) + ghi README/AI_LOG | Test frontend 216/216, typecheck, build Next, chụp desktop 1440×900 + điện thoại 390×667 quản trị dữ liệu mẫu chặn local (route mẫu tạm đã xóa), kiểm tra tràn ngang/nút Duyệt bấm trúng/trang chủ không đổi | Nhánh feature/giao-dien-3d-animation, PR #105 vào dev, chờ trưởng nhóm xem trước |

| 21/12/2026 | Muse (Ân AI) | Bỏ đoạn chữ giới thiệu ở cột trái trang đăng nhập theo yêu cầu trưởng nhóm | Chỉ bỏ đúng đoạn chữ đó ở đăng nhập, giữ nguyên bố cục/Giọt Nhỏ/thẻ điểm nổi bật/form và logic auth; quên mật khẩu và giới thiệu giữ nguyên đoạn chữ; không merge bản chính | AuthWelcomePanel thêm tùy chọn ẩn đoạn giới thiệu, trang đăng nhập bật tùy chọn đó + ghi AI_LOG | Test frontend, typecheck, build Next, chụp desktop + điện thoại trang đăng nhập kiểm tra đoạn chữ không còn/tràn ngang/form bấm được | Nhánh feature/giao-dien-3d-animation, PR #105 vào dev, chờ trưởng nhóm xem trước |

| 21/12/2026 | Muse (Ân AI) | Làm bản 6 tăng mạnh animation trên cùng nhánh theo chốt của trưởng nhóm (giữ nguyên bố cục/màu bản 3 + quản trị bản 4, "animation chưa đã, tăng nữa") | Chỉ thêm/tăng animation + hiệu ứng tương tác ở bản đồ/đăng nhập/quên mật khẩu/quản trị/giới thiệu/form tạo tài khoản; giữ nguyên tính năng/logic/API/auth/dữ liệu, lá chắn bảo mật + nhật ký nguyên nội dung, đăng ký công khai vẫn đóng, đoạn chữ giới thiệu vẫn không hiện ở đăng nhập; không merge bản chính | Lớp CSS bản 6 cuối globals.css + UiMotion mở rộng (nghiêng thẻ biên độ lớn hơn, sóng lan mọi nút, hiện so le khi cuộn, số thật đếm tăng, hạt sáng mọi trang, parallax mọi trang) + ghi README/AI_LOG | Test frontend, typecheck, lint file sửa, build Next, chụp desktop 1440×900 + điện thoại 390×667 các trang (quản trị dữ liệu mẫu chặn local), đo biên độ nghiêng thẻ, kiểm tra tràn ngang/nút bấm/đoạn chữ đã bỏ | Nhánh feature/giao-dien-3d-animation, PR #105 vào dev, chờ trưởng nhóm xem trước |

## Ví dụ AI sai và cách phát hiện

Lượt ghép kiểm tra đầu tiên chạy test PostgreSQL trước khi Docker QA sẵn sàng và chạy signup browser đồng thời với smoke HTTP. Kết quả báo ECONNREFUSED và 429 do thứ tự chạy. Đã kiểm tra log, chờ healthcheck, chạy smoke trước browser và chỉ thử lại signup khi nhận 429 theo cửa sổ rate limit thật. Sau đó test PostgreSQL phát hiện lỗi riêng ở audit log, được sửa bằng migration và kiểm thử hồi quy.

## Việc thành viên cần tự điền

- Phần tự thực hiện hoàn toàn và PR tương ứng.
- Phần AI hỗ trợ nhiều nhất và cách giải thích được mã nguồn.
- Nhận xét của reviewer và thay đổi đã thực hiện sau review.

Lịch sử công việc trước M3 nằm trong NHAT_KY_TIEN_DO.md. Số lượng mẫu huấn luyện tổng hợp và điểm test AI cần được trình bày cùng nguồn dữ liệu và giới hạn, tránh dùng để suy ra độ chính xác ngoài thực địa.

## Khai báo cá nhân — Hoàng Minh Ân (23137001)

Tôi là Hoàng Minh Ân, MSSV 23137001, phụ trách frontend và điều hành nhóm trong đồ án Bản đồ điểm ngập. Tôi khai báo trung thực việc sử dụng AI trong phần việc của mình như sau.

Tôi sử dụng AI ở mức hỗ trợ toàn phần có kiểm soát. AI tham gia viết và sửa mã frontend, gồm giao diện bản đồ, lớp proxy phía server, luồng báo ngập, tìm kiếm và tìm đường, chatbot, trang quản trị và giao diện mobile. AI cũng hỗ trợ soạn báo cáo, slide, tài liệu kỹ thuật, bản dịch tiếng Anh và video demo dự phòng. Tôi không tự viết toàn bộ mã nguồn frontend bằng tay.

Phần tôi trực tiếp làm và chịu trách nhiệm: xác định yêu cầu và phạm vi tính năng, quyết định giữ hay bỏ từng hướng phát triển, kiểm tra sản phẩm trên bản live và trên điện thoại thật, phát hiện lỗi qua thao tác thực tế, yêu cầu sửa đúng trường hợp lỗi, duyệt kết quả trước khi merge và nộp bài. Mọi quyết định về tính năng, giao diện và nội dung nộp đều do tôi chốt.

Cách tôi kiểm soát AI: chia việc thành từng hạng mục nhỏ, mỗi hạng mục một nhánh và một pull request riêng, chỉ merge khi kiểm tra tự động xanh, sau merge kiểm tra lại trên production bằng đúng thao tác đã từng lỗi. Ví dụ lỗi AI gây ra mà tôi phát hiện qua kiểm tra thực tế: nút báo nhanh bị cắt hiển thị trên mobile do xung đột thuộc tính vị trí, và tọa độ xác nhận tại chỗ từng bị lưu trái với thiết kế, sau đó đã sửa và loại bỏ cột lưu tọa độ.

Tôi không đưa mật khẩu, khóa bí mật hay dữ liệu cá nhân của người dùng vào AI để nộp bài. Các thông tin đăng nhập demo được nộp riêng theo yêu cầu môn học, không ghi trong mã nguồn.

Tôi hiểu và giải thích được phần frontend mình phụ trách, gồm luồng yêu cầu từ trình duyệt qua router và proxy tới backend và cơ sở dữ liệu, cơ chế phân quyền, và các giới hạn hiện tại của hệ thống. Tôi chịu trách nhiệm về tính đúng đắn của phần việc mang tên mình.
