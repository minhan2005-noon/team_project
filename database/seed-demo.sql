-- Du lieu mau Quan 6 — MAC DINH TAT (opt-in).
-- File nay CHI chay khi chu dong bat: muon chen 3 diem mau thi trong
-- Neon Console (SQL Editor) chay truoc 1 dong nay roi chay toan bo file:
--   SET app.seed_demo = 'on';
-- Khong SET thi khoi DO ben duoi khong chen gi ca. Ly do: ban do live
-- dang dung diem mau thi nguoi dung tuong la ngap that; chi bat seed
-- khi can thu ban do tren DB phat trien.
--
-- XOA 3 DIEM MAU (chay tren Neon Console, SAU KHI da co it nhat 1 bao
-- cao that — N3 chua xong luc viet file nay, tuyet doi khong xoa khi
-- ban do live con trong):
--   DELETE FROM flood_report WHERE id IN ('demo-q6-hau-giang', 'demo-q6-minh-phung', 'demo-q6-pham-dinh-ho');
--   DELETE FROM "user" WHERE id = 'demo-q6-author';
-- Chi chay 2 lenh tren khi ban do da co bao cao that, de ban do khong
-- trong tron sau khi xoa diem mau.
--
-- Chu y: compose.yaml KHONG tu chay file nay (service migrate chi chay
-- cac migration trong frontend/prisma/migrations + database/*.sql duoc
-- mount ro rang); muon seed thi chay tay nhu tren.
DO $$
BEGIN
  IF current_setting('app.seed_demo', true) = 'on' THEN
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
  ELSE
    RAISE NOTICE 'Seed mau dang TAT (opt-in). Muon chen diem mau thi chay SET app.seed_demo = ''on'' truoc roi chay lai file nay.';
  END IF;
END $$;
