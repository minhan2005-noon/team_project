-- Dữ liệu trình diễn tuỳ chọn. Chỉ chạy trên cơ sở dữ liệu phát triển.
BEGIN;
INSERT INTO "user" (id, name, email, "emailVerified", "createdAt", "updatedAt")
VALUES ('demo-q6-author', 'Dữ liệu mẫu Quận 6', 'q6-demo@example.invalid', false, now(), now())
ON CONFLICT (id) DO NOTHING;

INSERT INTO flood_report (id, "userId", latitude, longitude, address, "waterLevelCm", description)
VALUES
('demo-q6-hau-giang', 'demo-q6-author', 10.7475, 106.6413, '[DỮ LIỆU MẪU] Đường Hậu Giang, Quận 6', 15,
 'Tình huống giả lập để thử bản đồ. Không dùng điểm này để đánh giá tình trạng ngập thực tế.'),
('demo-q6-minh-phung', 'demo-q6-author', 10.7516, 106.6436, '[DỮ LIỆU MẪU] Đường Minh Phụng, Quận 6', 30,
 'Tình huống giả lập để thử bản đồ. Không dùng điểm này để đánh giá tình trạng ngập thực tế.'),
('demo-q6-pham-dinh-ho', 'demo-q6-author', 10.7501, 106.6513, '[DỮ LIỆU MẪU] Đường Phạm Đình Hổ, Quận 6', 45,
 'Tình huống giả lập để thử bản đồ. Không dùng điểm này để đánh giá tình trạng ngập thực tế.')
ON CONFLICT (id) DO NOTHING;
COMMIT;
