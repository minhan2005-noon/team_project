# Mô tả dự án: Bản đồ điểm ngập do người dân báo

## 1. Thông tin chung

- **Tên dự án:** Bản đồ điểm ngập do người dân báo
- **Nhóm thực hiện:** 5 thành viên
- **Công nghệ chính:** Next.js 16, React 19, Tailwind CSS, Leaflet + OpenStreetMap, Better Auth, Prisma ORM 7, PostgreSQL trên Neon, deploy trên Vercel.

## 2. Bối cảnh và vấn đề

Vào mùa mưa, nhiều tuyến đường ở các thành phố lớn của Việt Nam thường xuyên bị ngập. Có những đoạn ngập sâu tới nửa bánh xe, xe máy chết máy giữa đường, ô tô phải quay đầu, giao thông ùn tắc kéo dài. Người đi đường thường chỉ phát hiện ra khi đã tới nơi, lúc đó đã muộn: hoặc là liều đi qua chỗ ngập sâu, hoặc là mất thời gian tìm đường vòng.

Thông tin về ngập hiện nay chủ yếu đến từ báo chí và mạng xã hội, nhưng cập nhật chậm và ít khi chi tiết tới từng con đường, con hẻm. Một đoạn đường có thể ngập lúc 5 giờ chiều nhưng tới 7 giờ tối nước đã rút, hoặc ngược lại, nước đang dâng lên từng phút mà không ai báo. Người dân cần một nguồn thông tin nhanh, đúng vị trí và đúng thời điểm.

Trong khi đó, chính những người đang đi trên đường là người nhìn thấy ngập đầu tiên và rõ nhất. Họ biết chỗ nào ngập, ngập sâu bao nhiêu, nước đang lên hay đang rút. Vấn đề là thông tin đó không có chỗ nào để chia sẻ cho người khác một cách có tổ chức. Dự án này ra đời để lấp khoảng trống đó: biến mỗi người đi đường thành một nguồn tin báo ngập, và gom tất cả báo cáo lại thành một bản đồ chung mà ai cũng xem được.

Ba chỗ khó nhất của đề tài này là dữ liệu vị trí, bản đồ và việc lọc báo cáo sai. Vị trí phải chính xác tới từng con đường, bản đồ phải hiển thị rõ ràng và cập nhật liên tục, còn báo cáo sai thì phải có cơ chế phát hiện và loại bỏ, nếu không bản đồ sẽ nhanh chóng trở nên không đáng tin.

## 3. Mục tiêu

- Xây dựng ứng dụng web cho phép người dân báo điểm ngập kèm ảnh chụp và mức nước ước lượng, hiển thị trên bản đồ theo thời gian thực.
- Giúp người đi đường tra cứu tình hình ngập trước khi ra ngoài và tìm đường đi tránh ngập.
- Xây dựng cơ chế xác minh để lọc báo cáo sai, giữ cho dữ liệu trên bản đồ đáng tin cậy.
- Hoàn thành đăng nhập và 2 chức năng CRUD chính, deploy lên production đúng hạn M2 (26/11/2026), làm nền tảng để hoàn thiện ở M3 (30/11/2026).

## 4. Đối tượng sử dụng

- **Người đi đường và người dân sống ở khu vực hay ngập:** xem bản đồ để biết đoạn đường mình sắp đi có ngập không, và báo điểm ngập khi trực tiếp gặp phải.
- **Người cần di chuyển trong mùa mưa (đi làm, đi học, giao hàng):** tìm đường tránh ngập trước khi khởi hành, so sánh tuyến đi xe và đi bộ.
- **Cộng đồng dân cư và người quản lý khu vực:** theo dõi các điểm ngập xuất hiện thường xuyên để có phương án ứng phó và cảnh báo cho nhau.

## 5. Giải pháp tổng thể

Ứng dụng là một bản đồ trực tuyến bao quát toàn quốc. Người dùng đăng nhập rồi thấy bản đồ Việt Nam với các điểm ngập được đánh dấu theo mức độ: Nhẹ, Vừa, Nặng. Muốn báo ngập, người dùng bấm nút báo cáo, chạm vào đúng vị trí ngập trên bản đồ, nhập mức nước ước lượng và đính kèm ảnh chụp. Báo cáo hiện ngay lên bản đồ cho mọi người cùng xem.

Người dùng khác có thể xác minh từng báo cáo là đúng hay sai. Báo cáo bị nhiều người đánh dấu sai sẽ bị hạ độ tin cậy và mờ đi, thậm chí ẩn khỏi bản đồ. Điểm ngập cũ cũng tự mờ dần theo thời gian để bản đồ luôn phản ánh tình hình hiện tại chứ không giữ mãi dữ liệu đã lỗi thời.

Ngoài hai chức năng chính, ứng dụng còn giúp tìm đường tránh ngập (gợi ý tuyến đường ít ngập nhất, có cả đi xe và đi bộ), tra cứu quán ăn quanh khu vực và xem thông tin chi tiết từng khu vực (tên đường, hẻm, phường, quận) khi rê chuột vào điểm ngập.

## 6. Tính năng chính

### 6.1. Báo cáo điểm ngập (CRUD 1 - chức năng chính thứ nhất)

Người dùng bấm nút báo cáo rồi chọn trực tiếp vị trí ngập trên bản đồ, giống cách ghim vị trí trên Google Maps. Form báo cáo mở ra với tọa độ đã điền sẵn và địa chỉ tự tra cứu từ tọa độ thật. Người dùng nhập mức nước ước lượng (theo cm, có sẵn các mức gợi ý 10, 25, 45 cm), mô tả ngắn và đính kèm ảnh chụp hoặc đường dẫn ảnh. Hệ thống chặn gửi báo cáo khi người dùng chưa chọn vị trí trên bản đồ, tránh báo cáo rơi sai chỗ. Sau khi gửi, điểm ngập xuất hiện ngay trên bản đồ và trong danh sách.

### 6.2. Xác minh báo cáo (CRUD 2 - chức năng chính thứ hai)

Mỗi báo cáo đều có nút xác minh Đúng và Sai. Mỗi người chỉ được xác minh một lần cho mỗi báo cáo. Hệ thống tính điểm tin cậy từ số lượt Đúng và Sai: báo cáo càng nhiều lượt Đúng thì càng đáng tin, báo cáo bị nhiều lượt Sai thì bị hạ độ tin cậy và mờ đi. Đây là cơ chế chính để lọc báo cáo sai, kết hợp với phân tích AI ở giai đoạn sau để phát hiện các báo cáo bất thường.

### 6.3. Bản đồ toàn quốc và làm mờ điểm cũ

Bản đồ bao quát toàn bộ Việt Nam, từ Móng Cái tới Cà Mau, hiển thị điểm ngập theo mức độ bằng màu sắc: Nhẹ màu xanh cyan, Vừa màu cam, Nặng màu đỏ. Điểm ngập có vòng pulse nhấp nháy theo mức độ. Độ rõ của điểm giảm dần theo tuổi: mới báo thì rõ nhất, sau 1 giờ, 6 giờ, 24 giờ thì mờ dần. Bấm vào một điểm trong danh sách, bản đồ bay tới đúng vị trí đó và mở chi tiết.

### 6.4. Tìm đường tránh ngập

Người dùng nhập điểm đi và điểm đến bằng cách gõ địa chỉ (có gợi ý), bấm chọn trên bản đồ hoặc dùng vị trí hiện tại. Hệ thống tra cứu tọa độ, lấy các tuyến đường từ dịch vụ định tuyến, kiểm tra từng tuyến có đi qua điểm ngập nào không rồi xếp hạng: tuyến nào ít ngập nhất thì tốt nhất, điểm ngập Nặng tính nặng hơn điểm Nhẹ. Kết quả hiển thị cả hai chế độ đi xe và đi bộ, mỗi chế độ có quãng đường, thời gian và nhãn tránh được ngập hay đi qua bao nhiêu điểm ngập, kèm danh sách các tuyến thay thế để đổi. Lưu ý trung thực: hệ thống chỉ chọn tuyến tốt nhất trong các tuyến dịch vụ định tuyến trả về, nếu mọi tuyến đều qua ngập thì báo rõ chứ không bịa ra đường vòng.

### 6.5. Thông tin khu vực và quán ăn

Rê chuột vào một điểm ngập sẽ hiện đầy đủ thông tin khu vực đó: địa chỉ báo cáo, tên đường, hẻm hoặc khu phố, phường, quận, thành phố hoặc tỉnh, kèm mức nước, mức độ, thời gian báo, người báo, số lượt xác minh đúng/sai và ảnh thu nhỏ. Quán ăn, quán cà phê và quán ăn nhanh quanh khu vực bản đồ đang xem cũng được hiển thị, bấm vào quán có thể chỉ đường tới đó ngay.

### 6.6. Cập nhật trực tiếp

Giao diện cập nhật liên tục mà không cần tải lại trang: báo cáo mới xuất hiện, mực nước thay đổi, lượt xác minh mới được cộng vào. Thanh trạng thái trực tiếp ở đầu danh sách cho biết lần cập nhật gần nhất và cho phép tạm dừng hoặc bật lại luồng cập nhật. Hiện tại luồng này chạy ở phía giao diện để demo, khi backend xong sẽ thay bằng việc gọi API thật mà không đổi giao diện.

### 6.7. Đăng nhập, đăng ký, quên mật khẩu

Người dùng phải đăng nhập mới vào được bản đồ. Đăng ký bằng email và mật khẩu. Quên mật khẩu thì nhận mã OTP 6 số qua email (mã hết hạn sau 5 phút, nhập sai 3 lần thì vô hiệu), nhập đúng mã rồi đặt mật khẩu mới. Mật khẩu được mã hóa trước khi lưu, phiên đăng nhập dùng cookie an toàn. Trang đăng nhập, đăng ký và quên mật khẩu dùng chung một nền vũ trụ với hạc giấy và lồng đèn, chuyển trang có hiệu ứng thu và nổ lan tỏa.

## 7. Cấu trúc hệ thống

### 7.1. Kiến trúc tổng thể

Hệ thống gồm 4 tầng:

```
Người dùng (trình duyệt)
    |
    v
Giao diện - Next.js 16 + React 19 + Tailwind CSS + Leaflet
(Bản đồ, form báo cáo, xác minh, tìm đường, trang đăng nhập)
    |
    v
Tầng xử lý - Server Actions và API Routes
(Better Auth, kiểm tra đăng nhập, kiểm tra dữ liệu đầu vào bằng Zod)
    |
    v
Prisma ORM 7
    |
    v
PostgreSQL trên Neon (dữ liệu người dùng, báo cáo, xác minh)
```

Các dịch vụ bản đồ bên ngoài: OpenStreetMap (nền bản đồ), Nominatim (tra cứu địa chỉ và tọa độ), OSRM (tìm đường), Overpass API (quán ăn). Các dịch vụ này đều miễn phí và không cần khóa API, phù hợp cho đồ án và bản demo; khi đưa vào sử dụng thật thì nên tự host hoặc dùng dịch vụ trả phí.

### 7.2. Công nghệ sử dụng

| Hạng mục | Công nghệ | Ghi chú |
|---|---|---|
| Giao diện | Next.js 16, React 19, Tailwind CSS v4 | App Router, Server Components |
| Bản đồ | Leaflet 1.9.4, react-leaflet 5, OpenStreetMap | Miễn phí, không cần API key |
| Xác thực | Better Auth 1.7, plugin emailOTP | Đăng nhập, session cookie, OTP quên mật khẩu |
| Cơ sở dữ liệu | PostgreSQL trên Neon, Prisma ORM 7 | Prisma Client tạo bằng Prisma 7 |
| Kiểm tra dữ liệu | Zod 4 | Kiểm tra ở phía server cho mọi thao tác |
| Tìm đường | OSRM, Nominatim | Server demo công cộng, miễn phí |
| Quán ăn | Overpass API | Dữ liệu cộng đồng OpenStreetMap |
| Triển khai | Vercel | Root Directory là thư mục frontend |
| Kiểm thử | Vitest | Kiểm thử đơn vị cho hàm thuần |
| Quản lý mã nguồn | GitHub, GitHub Actions (CI) | Nhánh main được bảo vệ, làm việc qua pull request |

### 7.3. Mô hình dữ liệu

Bốn bảng xác thực do Better Auth quản lý: user (thông tin người dùng), session (phiên đăng nhập), account (tài khoản đăng nhập, gồm mật khẩu đã mã hóa), verification (mã OTP và mã xác minh). Hai bảng nghiệp vụ chính:

**FloodReport (báo cáo điểm ngập):** id, userId (người báo), latitude, longitude (tọa độ), address (địa chỉ), waterLevelCm (mức nước theo cm), photoUrl (ảnh minh họa), description (mô tả), createdAt (thời gian báo). Mỗi báo cáo thuộc về một người dùng, xóa người dùng thì báo cáo của người đó cũng bị xóa theo.

**ReportVerification (xác minh báo cáo):** id, reportId (báo cáo được xác minh), userId (người xác minh), verdict (DUNG hoặc SAI), createdAt. Mỗi người chỉ xác minh một lần cho mỗi báo cáo (ràng buộc duy nhất trên cặp reportId và userId). Lưu ý: bảng này không đặt tên là Verification vì Better Auth đã dùng tên đó cho bảng mã OTP.

## 8. Luồng xử lý

### 8.1. Luồng đăng nhập

1. Người dùng mở ứng dụng, hệ thống kiểm tra cookie phiên đăng nhập.
2. Chưa có cookie hợp lệ thì chuyển về trang đăng nhập.
3. Người dùng nhập email và mật khẩu, hệ thống kiểm tra trong cơ sở dữ liệu.
4. Đúng thông tin thì tạo phiên đăng nhập, lưu cookie an toàn rồi chuyển vào bản đồ.
5. Sai thông tin thì báo lỗi, không cho vào.

### 8.2. Luồng báo cáo điểm ngập

1. Người dùng đã đăng nhập bấm nút Báo điểm ngập.
2. Ứng dụng chuyển sang chế độ chọn vị trí trên bản đồ, chưa mở form vội.
3. Người dùng bấm vào vị trí ngập, ghim đỏ rơi đúng chỗ đó, hệ thống tự tra tên đường và khu vực từ tọa độ thật.
4. Form báo cáo mở ra với tọa độ và địa chỉ đã điền sẵn; người dùng nhập mức nước, mô tả và ảnh.
5. Người dùng bấm gửi, hệ thống kiểm tra dữ liệu rồi lưu báo cáo vào cơ sở dữ liệu.
6. Điểm ngập xuất hiện ngay trên bản đồ và trong danh sách, kèm mức độ và thời gian báo.
7. Nếu người dùng chưa chọn vị trí trên bản đồ thì hệ thống chặn không cho gửi, tránh báo cáo rơi sai chỗ.

### 8.3. Luồng xác minh báo cáo (lọc báo cáo sai)

1. Người dùng xem một điểm ngập trên bản đồ hoặc trong danh sách.
2. Người dùng bấm Đúng hoặc Sai để xác minh báo cáo đó.
3. Hệ thống kiểm tra người này đã xác minh báo cáo này chưa, nếu rồi thì không cho xác minh lại.
4. Lượt xác minh được lưu vào cơ sở dữ liệu, số lượt Đúng và Sai của báo cáo được cập nhật.
5. Hệ thống tính lại điểm tin cậy: báo cáo càng nhiều lượt Đúng thì càng rõ, báo cáo bị nhiều lượt Sai thì mờ đi và có thể bị ẩn khỏi bản đồ.
6. Ở giai đoạn sau, AI phân tích thêm các dấu hiệu bất thường (ví dụ: báo cáo ở vị trí không thể ngập, ảnh không khớp) để hỗ trợ lọc.

### 8.4. Luồng tìm đường tránh ngập

1. Người dùng nhập điểm đi và điểm đến bằng cách gõ địa chỉ, bấm chọn trên bản đồ hoặc dùng vị trí hiện tại.
2. Hệ thống tra tọa độ hai điểm qua Nominatim.
3. Hệ thống gọi OSRM lấy các tuyến đường, làm song song cả hai chế độ đi xe và đi bộ.
4. Với mỗi tuyến, hệ thống kiểm tra tuyến có đi qua điểm ngập nào không, dùng vùng đệm theo mức độ: Nhẹ 60m, Vừa 100m, Nặng 150m.
5. Hệ thống xếp hạng các tuyến: tuyến nào ít ngập nhất thì tốt nhất, điểm ngập Nặng tính nặng hơn điểm Nhẹ, rồi mới xét tới quãng đường.
6. Kết quả hiển thị quãng đường, thời gian và nhãn tránh được ngập hoặc đi qua bao nhiêu điểm ngập, kèm danh sách tuyến thay thế. Tuyến đang chọn được vẽ lên bản đồ, các điểm ngập mà tuyến đi qua được khoanh tròn đỏ.

### 8.5. Luồng quên mật khẩu bằng OTP

1. Người dùng nhập email đã đăng ký.
2. Hệ thống kiểm tra email có trong cơ sở dữ liệu không (dù có hay không cũng trả về cùng một thông báo chung để không lộ email nào đã đăng ký).
3. Nếu email tồn tại, hệ thống tạo mã OTP 6 số, lưu kèm thời hạn 5 phút rồi gửi mã qua email.
4. Người dùng nhập mã, hệ thống kiểm tra mã đúng, còn hạn và chưa quá 3 lần nhập sai.
5. Nhập đúng mã thì người dùng được đặt mật khẩu mới (nhập 2 lần để xác nhận).
6. Hệ thống tạo muối mới, mã hóa mật khẩu mới rồi ghi đè mật khẩu cũ; mã OTP bị vô hiệu sau khi dùng; các phiên đăng nhập khác bị đăng xuất.

### 8.6. Luồng hiển thị và làm mờ điểm cũ

1. Báo cáo mới được lưu sẽ hiện rõ nhất trên bản đồ và đầu danh sách.
2. Theo thời gian, độ rõ của điểm giảm dần: dưới 1 giờ thì rõ hoàn toàn, 1 đến 6 giờ thì hơi mờ, 6 đến 24 giờ thì mờ hơn, trên 24 giờ thì mờ nhất.
3. Điểm quá cũ hoặc bị nhiều lượt xác minh Sai sẽ biến mất khỏi bản đồ, chỉ còn trong dữ liệu lịch sử.
4. Luồng cập nhật trực tiếp đẩy báo cáo mới và thay đổi mực nước lên giao diện ngay mà không cần tải lại trang.

## 9. Bảng nhiệm vụ chi tiết

| STT | Hạng mục | Nhiệm vụ | Người phụ trách | Nội dung chi tiết | Trạng thái (25/11) |
|---|---|---|---|---|---|
| 1 | Giao diện | Bản đồ chính | Hoàng Minh Ân | Bản đồ Leaflet toàn quốc, la bàn về toàn cảnh, điểm ngập theo mức độ, vòng pulse, popup chi tiết | Đã xong |
| 2 | Giao diện | Danh sách và lọc điểm ngập | Hoàng Minh Ân | Tìm kiếm theo đường, lọc theo mức độ, sắp xếp mới nhất, thẻ chi tiết, giao diện 2 tab | Đã xong |
| 3 | Giao diện | Form báo cáo điểm ngập | Hoàng Minh Ân | Chọn vị trí trên bản đồ kiểu Google Maps, ghim xem trước, địa chỉ tự điền, mức nước, ảnh, chặn gửi khi chưa chọn vị trí | Đã xong |
| 4 | Giao diện | Xác minh báo cáo | Hoàng Minh Ân | Nút Đúng/Sai, một người một lượt cho mỗi báo cáo, hiển thị số lượt đúng/sai | Đã xong |
| 5 | Giao diện | Tìm đường tránh ngập | Hoàng Minh Ân | Hai chế độ đi xe và đi bộ, tuyến thay thế, vẽ đường và khoanh điểm ngập đi qua | Đã xong |
| 6 | Giao diện | Quán ăn và tooltip khu vực | Hoàng Minh Ân | Quán ăn qua Overpass API, chỉ đường tới quán, tooltip hiện đường, hẻm, phường, quận khi rê chuột | Đã xong |
| 7 | Giao diện | Luồng live trực tiếp | Hoàng Minh Ân | Báo cáo mới, mực nước đổi, lượt xác minh cập nhật liên tục, thanh trực tiếp, thông báo mới | Đã xong (mô phỏng ở giao diện) |
| 8 | Giao diện | Trang đăng nhập, đăng ký, quên mật khẩu | Hoàng Minh Ân | Nền vũ trụ hạc giấy và lồng đèn, hiệu ứng chuyển trang, âm thanh tùy chọn | Đã xong |
| 9 | Auth + Backend | Cài đặt Better Auth | Phát | Cấu hình Better Auth, Prisma adapter, session cookie | chưa xong (Phát cần đọc lại code để giải thích khi vấn đáp) |
| 10 | Auth + Backend | Đăng nhập và đăng ký | Phát | Đăng nhập bằng email và mật khẩu, đăng ký tài khoản mới, báo lỗi khi sai | chưa xong |
| 11 | Auth + Backend | Quên mật khẩu bằng OTP | Phát | Plugin emailOTP, gửi mã qua Gmail SMTP, 3 bước nhập email, nhập mã, đặt mật khẩu mới | chưa xong (gửi mail thật cần App Password) |
| 12 | Auth + Backend | Chặn chưa đăng nhập | Phát | Middleware kiểm tra cookie, chưa đăng nhập thì chuyển về trang đăng nhập | chưa xong |
| 13 | Auth + Backend | CRUD báo cáo điểm ngập (Server Actions) | Phát | Tạo, sửa, xóa báo cáo, kiểm tra đăng nhập bằng requireUser, lọc theo userId, kiểm tra dữ liệu bằng Zod, API trả 401 khi chưa đăng nhập | Chưa làm |
| 14 | Auth + Backend | CRUD xác minh báo cáo (Server Actions) | Phát | Tạo và hủy xác minh, ràng buộc một người một lượt, tính điểm tin cậy | Chưa làm |
| 15 | Database | Tạo project Neon và DATABASE_URL | Quân | Tạo project Neon PostgreSQL mới, chạy migration, gửi chuỗi kết nối cho nhóm | Đã tạo project và migration, chưa gửi DATABASE_URL |
| 16 | Database | Prisma schema bảng xác thực | Quân | 4 bảng user, session, account, verification | Đã push nhánh feat/db-schema |
| 17 | Database | Prisma schema FloodReport và ReportVerification | Quân | Thêm 2 bảng nghiệp vụ vào schema, kèm quan hệ và ràng buộc duy nhất | Đã push nhánh feat/db-migration |
| 18 | Database | Migration SQL và dữ liệu mẫu | Quân | File SQL chạy trên Neon Console, dữ liệu mẫu rải khắp cả nước | Đã push, chờ chạy trên Neon thật |
| 19 | AI | Cơ chế xác minh và điểm tin cậy | Tuấn | Tính điểm tin cậy từ lượt Đúng/Sai, hạ độ tin cậy báo cáo sai | Chưa làm |
| 20 | AI | AI phát hiện báo cáo bất thường | Tuấn | Phân tích vị trí, ảnh và lịch sử báo cáo để phát hiện báo cáo sai | Chưa làm |
| 21 | Deploy | Deploy lên Vercel | Ngọc | Import repo, Root Directory là frontend, deploy từ nhánh được chỉ định | Chưa xong (đã thử, đang dừng) |
| 22 | Deploy | Biến môi trường và CI | Ngọc | Nhập DATABASE_URL, BETTER_AUTH_SECRET, BETTER_AUTH_URL lên Vercel; CI chạy test ở thư mục gốc repo | Chưa xong |

## 10. Kế hoạch thực hiện

- **24/11:** chốt đề tài, phân công, dựng khung project, làm xong giao diện và đăng nhập.
- **25/11:** làm xong 2 chức năng CRUD ở giao diện, tìm đường tránh ngập, deploy thử.
- **26/11:** đệm và nộp M2 trước 23:59 (đăng nhập + 2 CRUD chính đã deploy lên production).
- **27-30/11:** hoàn thiện M3: nối giao diện với dữ liệu thật, AI lọc báo cáo sai, sửa lỗi, nộp bản cuối ngày 30/11.
- **Tháng 12:** showcase, mỗi người trình bày phần mình làm và trả lời vấn đáp cá nhân.

Quy tắc làm việc: mỗi người cần ít nhất 5 pull request đã gộp và 5 lượt review; nhánh main được bảo vệ, luôn tạo nhánh mới, tuyệt đối không push thẳng lên main; công việc xong thì đưa về nhánh dev, kiểm tra ổn rồi mới đưa lên main.

## 11. Khó khăn và cách xử lý

- **Dữ liệu vị trí:** tọa độ phải chính xác tới từng con đường. Cách xử lý: người dùng chọn trực tiếp trên bản đồ thay vì gõ tay, hệ thống tự tra tên đường từ tọa độ thật.
- **Bản đồ:** bản đồ phải bao quát cả nước mà vẫn xem rõ từng điểm. Cách xử lý: dùng Leaflet với OpenStreetMap, mặc định vừa khung Việt Nam, bấm vào điểm thì bay tới và phóng to.
- **Lọc báo cáo sai:** ai cũng có thể báo, báo cáo sai sẽ làm bản đồ mất tin cậy. Cách xử lý: cơ chế xác minh Đúng/Sai của cộng đồng kết hợp với phân tích AI, báo cáo sai bị hạ độ tin cậy và ẩn dần.
- **Mạng máy chặn cổng 5432:** máy thành viên không kết nối trực tiếp được tới Neon qua cổng 5432. Cách xử lý: mọi thay đổi schema đều chạy bằng SQL trực tiếp trên Neon Console qua HTTPS, đăng nhập và luồng cần database thật đều test trên bản deploy Vercel.
- **Chưa có DATABASE_URL thật:** đăng nhập thật chưa test được ở local. Cách xử lý: đường tạm chỉ chạy ở dev server để xem trước giao diện bản đồ, khi nào có DATABASE_URL thật thì xóa đường tạm và test đủ vòng đăng ký, đăng nhập, quên mật khẩu trên bản deploy.

## 12. Hướng phát triển

- **M3:** tìm đường vòng thật sự tránh ngập (thêm điểm trung gian để tuyến đường né hẳn vùng ngập), thay luồng live mô phỏng bằng API thật hoặc WebSocket.
- **Sau M3:** tích hợp dữ liệu ngập chính thức (cảm biến, dự báo thời tiết), gửi cảnh báo khi khu vực người dùng hay đi bị ngập, thống kê các điểm ngập thường xuyên theo mùa.
- **Mở rộng:** cho phép báo cáo kèm video ngắn, xem lịch sử ngập của một đoạn đường theo ngày, xuất báo cáo tổng hợp cho chính quyền địa phương.
