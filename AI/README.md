# AI — Lọc báo cáo sai

Phần AI của hệ thống bản đồ ngập xếp hạng độ tin cậy của báo cáo do cộng đồng gửi. Backend cung cấp số lượt xác minh thực tế và thời điểm tạo của từng báo cáo.

## Cách tính điểm (v2 — 26/11/2026)

Điểm tin cậy = phiếu có trọng số theo độ mới + điểm mới + cộng hưởng lân cận + uy tín tác giả − phạt lệch mức nước. Phiếu trong 6 giờ gần nhất tính đủ 1, phiếu cũ hơn tính một nửa, nên đồng thuận mới át phiếu cũ và báo cáo từng bị phản đối có thể hồi lại khi có lượt xác nhận mới. Điểm mới giảm tuyến tính từ 1 lúc tạo đến 0 khi đủ 24 giờ.

- **Củng cố lân cận:** báo cáo khác trong bán kính 650 m, tạo cách nhau tối đa 24 giờ, cộng 0,5 điểm; nếu có từ 2 báo cáo lân cận trở lên tạo trong cùng 3 giờ thì cộng thêm 0,5. Báo cáo được củng cố cần phe phản đối mạnh hơn mới bị ẩn (chênh lệch −5 thay vì −3).
- **Nhất quán mức nước:** mức nước lệch quá 25 cm so với trung vị các báo cáo lân cận bị gắn cờ `INCONSISTENT_WATER_LEVEL` và trừ 0,5 điểm.
- **Uy tín tác giả:** từ lịch sử phiếu của các báo cáo trước của cùng tác giả — `TRUSTED` (từ 5 lượt đúng, 0 lượt sai) cộng 0,5; `UNRELIABLE` (từ 3 lượt sai và sai nhiều hơn đúng) trừ 0,5 và gắn cờ; dưới 3 lượt lịch sử là `NEW`, trung tính.
- **Xác nhận tại chỗ (GPS <= 200 m):** `onsiteConfirmCount >= 1` cộng 0,5 và gắn cờ `ONSITE_CONFIRMED`; `onsiteClearedCount >= 2` và lớn hơn lượt xác nhận ngập trừ 0,5 và gắn cờ `ONSITE_CLEARED_SIGNAL`, đồng bộ giữa AI thật (`/score`) và fallback (`localScoreReports`).
- **Giải thích điểm (`scoreBreakdown`) & gom cụm BFS:** `/score` trả thêm `scoreBreakdown` (đóng góp từng đặc trưng `w_j * z_j` của mô hình logistic hoặc từng thành phần luật v2); `/insights` dùng gom cụm BFS liên thông trong bán kính 650 m để kết quả không phụ thuộc thứ tự mảng đầu vào.
- Kết quả mỗi báo cáo có thêm `nearbyCount` và `authorReputation`. Các trường mới đều tuỳ chọn: caller cũ chỉ gửi phiếu + thời gian vẫn nhận đúng kết quả v1.

Dịch vụ ẩn báo cáo khi chênh lệch phiếu (có trọng số) xuống dưới ngưỡng ẩn, bất kể tuổi báo cáo. Nếu người dùng đổi hoặc thu hồi lượt xác minh, backend gửi tổng lượt mới. Khi chênh lệch tăng trở lại trên ngưỡng, báo cáo có thể xuất hiện lại.

## Mô hình huấn luyện (v3 — 26/11/2026)

Đường `/score` giờ dùng mô hình huấn luyện thật thay cho công thức viết tay: 2 hồi quy logistic (Python thuần, không thêm thư viện) trên cùng 10 tín hiệu như v2 nhưng ở dạng liên tục — củng cố lân cận giảm dần theo khoảng cách và thời gian thay vì bật/tắt ở 650 m / 24 h, lệch mức nước là tỉ lệ thay vì ngưỡng cứng 25 cm. Mô hình thứ nhất dự đoán độ tin cậy (xác suất này đổi ra `trustScore` theo thang −5..+5), mô hình thứ hai dự đoán có nên ẩn báo cáo hay không (ngưỡng đã chỉnh trên tập train để F1 cao nhất).

Chưa có dữ liệu thật có nhãn nên dữ liệu train là tổng hợp: 3.000 tình huống ngẫu nhiên (số phiếu, độ mới, vị trí, mức nước, lịch sử tác giả) rồi gán nhãn bằng luật v2. Vì vậy mô hình học lại biên quyết định của luật dưới dạng mềm — nó không giỏi hơn luật, chỉ hết ngưỡng cứng. Kết quả trên tập kiểm tra riêng (600 mẫu): độ chính xác độ tin cậy 87,8%, độ chính xác quyết định ẩn 98,3%. Khi cộng đồng đã bỏ đủ phiếu thật, train lại trên nhãn thật để mô hình học từ dữ liệu thực tế.

Chạy `python3 train_model.py` trong thư mục `AI/` để train lại và ghi đè `model.json` (mặc định 3.000 mẫu, hạt giống 42 nên kết quả lặp lại được). `GET /health` báo `"scoring": "ml"` khi model load được, `"rules"` khi không. Nếu `model.json` thiếu hoặc hỏng, server tự dùng lại luật v2 nên chấm điểm không bao giờ gãy; cờ rủi ro và gom cụm `/insights` vẫn dùng luật v2. Fallback `localScoreReports` ở backend cũng vẫn là luật v2.

## Train lại trên phiếu thật (retrain — 27/11/2026)

`retrain.py` train lại mô hình chấm điểm trên phiếu xác minh thật do cộng đồng bỏ, thay vì tình huống tổng hợp gán nhãn bằng luật v2 như `train_model.py`. Đầu vào là file JSON do backend export (định dạng này do worker backend làm; script chỉ đọc FILE, không gọi endpoint trực tiếp):

```json
{"exportedAt": "...", "reports": [{"id", "latitude", "longitude", "waterLevelCm", "createdAt", "hidden"}], "votes": [{"reportId", "userId", "verdict", "createdAt"}], "labels": [{"reportId", "photoId", "reportedWaterLevelCm", "createdAt"}]}
```

`verdict` chỉ có 2 giá trị: `"DUNG"` hoặc `"SAI"`. Mỗi cặp (reportId, userId) chỉ tính 1 phiếu mới nhất (đổi phiếu thì phiếu cũ bỏ); phiếu hòa (số DUNG bằng số SAI) bị bỏ qua vì không cho nhãn rõ ràng. Nhãn học trực tiếp từ phiếu: credibility = 1 khi DUNG nhiều hơn SAI, 0 khi ngược lại; nhãn hidden theo đúng luật ẩn của dịch vụ (chênh lệch phiếu <= -3, hoặc <= -5 nếu có từ 2 báo cáo lân cận). Đặc trưng dùng đúng hàm `ml_features` trong `scoring.py`, thuật toán dùng đúng `train_logreg` / `tune_threshold` trong `train_model.py`.

Chạy từ thư mục `AI/`:

```bash
python3 retrain.py export.json
python3 retrain.py export.json --model model.json --report retrain_report.json
```

Script ghi `retrain_report.json` gồm: số mẫu thật dùng để train, độ chính xác held-out, quyết định GIỮ hay THAY model. Quy tắc: GIỮ model cũ nếu mẫu thật có nhãn dưới 100 (hiện tại chưa có phiếu thật nào nên luôn rơi vào trường hợp này, và `model.json` không bị ghi đè); khi đủ 100 mẫu thì chia **stratified 80/20** (bảo toàn lớp `hidden` thiểu số ~7%), đánh giá trên 20% còn lại, và chỉ THAY model mới khi đạt đủ ngưỡng **Accuracy >= 0,70, F1 >= 0,65 (credibility >= 0,70), và Recall lớp `hidden` >= 0,60** (tránh model đoán toàn 0 đạt accuracy giả tạo). File `evaluate_model.py` chạy đánh giá độc lập gồm 5-fold Stratified Cross-Validation, ROC-AUC, Brier Score, Expected Calibration Error (ECE) và Ablation Study theo từng nhóm đặc trưng. File `export_sample_empty.json` là file export mẫu (3 báo cáo mẫu, 0 phiếu thật, 3 nhãn ảnh mẫu) để chạy thử đường này; file `test_fixtures/synthetic_export.json` là dữ liệu test tổng hợp (120 mẫu, ghi rõ không phải phiếu thật) để kiểm tra đường code train khi đủ mẫu. Trạng thái hiện tại: 0 mẫu thật, quyết định GIỮ model cũ (v3, train trên 3.000 mẫu tổng hợp).

## Ước lượng mức nước từ ảnh (khung — 27/11/2026)

Chưa có ảnh nào có nhãn nên chưa train được mô hình thật. Phần này chỉ là khung trung thực, ghi rõ giới hạn:

- `water_estimator.py`: hàm `estimate_water_level()` hiện chỉ trả lại mức do người dùng nhập (`method` là `"user_reported"`, `confidence` luôn `"LOW"`); đây không phải kết quả AI. Hàm `estimate_from_photo()` chưa dùng được và báo `NotImplementedError` cho tới khi có mô hình thật.
- `build_photo_dataset.py`: gom trường `labels` trong file export thành tập train (`photo_dataset.json`) và in số lượng mẫu. Hiện tại chỉ đếm được 0-3 mẫu (ảnh mẫu), chưa đủ train (cần tối thiểu 200 ảnh có nhãn). Chạy: `python3 build_photo_dataset.py export.json`.
- Endpoint `POST /estimate-water` trong `server.py`: fail-closed, yêu cầu header `X-Internal-Auth` như các endpoint khác; khi chưa có mô hình thật thì trả 503 kèm thông báo "chưa có mô hình ước lượng, dùng mức người báo", không trả số bịa.

Vì sao chưa train được: chưa có ảnh thật nào kèm mức nước đã xác minh; mức nước người báo chưa được kiểm chứng bằng ảnh hay cảm biến nên chỉ dùng làm nhãn tạm, chưa đủ tin để train mô hình đo từ ảnh.

## Chạy và kiểm thử

Từ thư mục `AI/`, chạy `python3 server.py` để mở dịch vụ tại `127.0.0.1:8000`. Có thể đặt `HOST` và `PORT` khi chạy. Chỉ cần Python 3.9 trở lên. **Fail-closed:** từ 26/11/2026, nếu không đặt `INTERNAL_API_SECRET` thì `POST /score` và `/insights` trả 401 với mọi yêu cầu (chỉ `GET /health` còn mở); đặt secret rồi gửi kèm header `X-Internal-Auth` thì mới chấm được. Trong Compose secret là biến bắt buộc nên Docker không bị ảnh hưởng. Chạy `python3 -B -m unittest -v` trong cùng thư mục để kiểm tra các mốc thời gian, ngưỡng ẩn, đổi phiếu, củng cố lân cận, lệch mức nước, uy tín tác giả, trọng số phiếu theo độ mới, dữ liệu không hợp lệ và mô hình huấn luyện (14 test). `test_retrain.py` thêm 12 test cho pipeline train lại, khung ước lượng mức nước, dataset ảnh và endpoint `/estimate-water`; chạy `python3 -B -m unittest test_retrain -v` để chạy riêng nhóm này.

Dockerfile chỉ COPY đúng những file `server.py` import (hiện tại: scoring.py, server.py, water_estimator.py, model.json). Ngày 27/11/2026 `server.py` thêm `from water_estimator import ...` nhưng Dockerfile không copy `water_estimator.py` nên image build vẫn đậu mà container ai thoát ngay khi chạy (`ModuleNotFoundError`, exit 1), làm CI đỏ cả 2 run — unit test không bắt được lỗi này vì test chạy trong thư mục AI/ đầy đủ file. Mỗi lần `server.py` import thêm module mới thì phải thêm file đó vào COPY trong Dockerfile.

Backend dùng `GET /health` để kiểm tra dịch vụ, gửi `POST /score` để chấm điểm tin cậy + mức độ tin cậy (`confidenceLevel`) + cờ rủi ro (`riskFlags`), và gửi `POST /insights` để gom cụm điểm nóng ngập (bán kính 650m) cùng khuyến nghị an toàn. Khi khai báo `INTERNAL_API_SECRET`, mọi endpoint phân tích yêu cầu header `X-Internal-Auth` khớp theo constant-time (`hmac.compare_digest`). Mỗi lần chấm tối đa 1.000 báo cáo và 512 KiB. `createdAt` phải chứa múi giờ. Số lượt xác minh là số nguyên không âm.

```json
{"reports":[{"id":"report-1","confirmCount":2,"disputeCount":5,"createdAt":"2020-01-01T00:00:00Z"}]}
```

Kết quả sau khi báo cáo trên đã quá 24 giờ

```json
{"results":[{"id":"report-1","trustScore":-3.0,"hidden":true}]}
```

Dịch vụ trả kết quả theo đúng thứ tự đầu vào. JSON lỗi cú pháp trả HTTP 400, dữ liệu sai kiểu trả 422, dữ liệu quá lớn trả 413.

## Cảnh báo ảnh trùng

Khi người dùng chọn ảnh trên máy, frontend gửi `photoData` dạng `data:image/png;base64,…` (hoặc JPEG, WebP) trong JSON tạo hoặc sửa báo cáo. Mỗi tệp tối đa 2 MiB. Backend kiểm tra chữ ký định dạng, tính SHA-256 trên byte gốc rồi lưu ảnh trong PostgreSQL cùng giao dịch với báo cáo. Xóa báo cáo cũng xóa ảnh đính kèm.

Trình duyệt đọc ảnh tại `GET /api/reports/{id}/photo` với cùng quyền xem như báo cáo. Nếu hai báo cáo có cùng SHA-256, cả hai nhận `duplicatePhoto: true`. Khi ảnh được thay hoặc báo cáo bị xóa, kết quả được tính lại ở lần đọc kế tiếp. Chỉ số này giúp người đọc đối chiếu, điểm tin cậy vẫn được tính từ các lượt xác minh và thời gian. Ảnh nén lại hoặc cắt xén có thể có mã khác. Dịch vụ chỉ đối chiếu tệp đã tải lên, các liên kết ảnh bên ngoài được giữ dưới dạng URL.

## Đánh giá thực nghiệm (`evaluate_model.py`, dữ liệu tổng hợp từ luật v2 — không phải ground truth thực địa)

Chạy `python3 evaluate_model.py --samples 1000 --valid-samples 300 --folds 3` trên `model.json` (v3):
- **Held-out (300 mẫu, seed 999):** Credibility Accuracy `0.8967`, F1 `0.9146`, ROC-AUC `0.9685`, ECE `0.0274`; Hidden Accuracy `0.9833` (so với majority baseline `0.9333` ở tỉ lệ `hidden = 6.67%`), Precision `0.8571`, Recall `0.9000`, F1 `0.8780`, ROC-AUC `0.9970`, ECE `0.0225`.
- **3-fold Stratified CV (1.000 mẫu):** Credibility F1 `0.9031 ± 0.0214`, AUC `0.9658 ± 0.0108`; Hidden F1 `0.8660 ± 0.0474`, Recall `0.8485 ± 0.0857`, AUC `0.9971 ± 0.0007`.
- **Ablation Study:** bỏ nhóm phiếu (`votes`: `balance`, `log_confirm`, `log_dispute`) làm Credibility F1 giảm `0.1976` và Hidden F1 giảm `0.7142`; bỏ `freshness` làm Credibility F1 giảm `0.0711`.

## Giới hạn

Điểm thể hiện mức đồng thuận và độ mới của tin do người dùng gửi. Đây là quy tắc xác định và chưa được hiệu chuẩn với số đo ngập thực địa. Các ví dụ và dữ liệu unit test đều là dữ liệu giả lập. Kho dự án hiện chưa có bộ ảnh gán nhãn để huấn luyện hoặc đánh giá việc đo độ sâu từ ảnh. Gợi ý mức nước từ ảnh nằm trong kế hoạch M3.
