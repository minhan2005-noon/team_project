-- Áp dụng sau database/security_audit.sql. Bảng sản phẩm đi mưa, điểm lấy đồ và giữ hàng 30 phút.
BEGIN;

DO $$
BEGIN
  CREATE TYPE "ReservationStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'PICKED_UP', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS pickup_point (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  address TEXT NOT NULL CHECK (length(trim(address)) BETWEEN 1 AND 300),
  latitude DOUBLE PRECISION NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude DOUBLE PRECISION NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  hours TEXT NOT NULL CHECK (length(trim(hours)) BETWEEN 1 AND 60),
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS shop_product (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 150),
  description TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 1000),
  "priceVnd" INTEGER NOT NULL CHECK ("priceVnd" >= 0),
  "imageUrl" TEXT NOT NULL DEFAULT '' CHECK (length("imageUrl") <= 2048),
  "imageSource" TEXT NOT NULL DEFAULT '' CHECK (length("imageSource") <= 80),
  "pickupPointId" TEXT NOT NULL REFERENCES pickup_point(id) ON DELETE CASCADE ON UPDATE CASCADE,
  stock INTEGER NOT NULL CHECK (stock >= 0),
  tag TEXT,
  "isActive" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS shop_product_pickup_idx ON shop_product ("pickupPointId");

CREATE TABLE IF NOT EXISTS shop_reservation (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  "userId" TEXT NOT NULL REFERENCES "user"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "productId" TEXT NOT NULL REFERENCES shop_product(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "pickupPointId" TEXT NOT NULL REFERENCES pickup_point(id) ON DELETE CASCADE ON UPDATE CASCADE,
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity BETWEEN 1 AND 5),
  status "ReservationStatus" NOT NULL DEFAULT 'ACTIVE',
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now(),
  "updatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS shop_reservation_active_user_product_idx
  ON shop_reservation ("userId", "productId")
  WHERE status = 'ACTIVE';

CREATE INDEX IF NOT EXISTS shop_reservation_user_status_idx
  ON shop_reservation ("userId", status, "createdAt" DESC);

CREATE INDEX IF NOT EXISTS shop_reservation_expires_idx
  ON shop_reservation ("expiresAt")
  WHERE status = 'ACTIVE';

INSERT INTO pickup_point (id, name, address, latitude, longitude, hours)
VALUES
  ('pp-binh-tay', 'Điểm lấy đồ chợ Bình Tây', 'Hậu Giang, chợ Bình Tây, Quận 6, TP.HCM', 10.7495, 106.652, '6:00–22:00'),
  ('pp-nga-tu-so', 'Điểm lấy đồ ngã tư Sở', 'Nguyễn Trãi, ngã tư Sở, Đống Đa, Hà Nội', 21.0075, 105.826, '6:00–22:00'),
  ('pp-cau-rong', 'Điểm lấy đồ cầu Rồng', 'Nguyễn Văn Linh, cầu Rồng, Đà Nẵng', 16.0615, 108.223, '6:00–22:00')
ON CONFLICT (id) DO NOTHING;

INSERT INTO shop_product (id, name, description, "priceVnd", "imageUrl", "imageSource", "pickupPointId", stock, tag)
VALUES
  ('ao-mua-bo', 'Áo mưa bộ (áo + quần)', 'Vải dù chống thấm, có phản quang sau lưng. Mặc đi xe máy không ướt.', 149000,
   'https://salt.tikicdn.com/ts/product/78/63/4f/a49cc3178e565d09ff5c245497573a2e.jpg', 'Tiki', 'pp-binh-tay', 12, 'Bán chạy'),
  ('o-gap', 'Ô gấp gọn chống UV', 'Gấp gọn bỏ cốp xe, 8 nan chắc chắn, chống nắng mưa.', 119000,
   'https://salt.tikicdn.com/ts/product/5e/94/e3/53100dfc2c86ad91d2501dd2524ac8ad.jpg', 'Tiki', 'pp-nga-tu-so', 20, NULL),
  ('ung-di-mua', 'Ủng đi mưa cao cổ', 'Bọc giày trong suốt cao tới đầu gối, có khóa kéo, đi mưa không ướt giày.', 89000,
   'https://salt.tikicdn.com/ts/product/0d/6c/ca/d8195f1fb82908cf3352291dc420580a.jpg', 'Tiki', 'pp-binh-tay', 8, 'Sắp hết'),
  ('tui-kho-10l', 'Túi khô chống nước 10L', 'Túi PVC cuộn miệng chống nước tuyệt đối, đựng đồ + điện thoại khi đi mưa.', 129000,
   'https://cf.shopee.vn/file/vn-11134207-7qukw-lhdjolnqhpf7b9', 'Shopee', 'pp-cau-rong', 15, NULL),
  ('ao-mua-canh-doi', 'Áo mưa cánh dơi xe máy', 'Choàng trùm cả người lẫn xe, có ô kính trong nhìn đồng hồ xe, xẻ tà xỏ gương.', 95000,
   'https://down-vn.img.susercontent.com/file/vn-11134207-7r98o-lviowr34qj508e', 'Shopee', 'pp-nga-tu-so', 10, 'Cho xe máy'),
  ('tui-dien-thoai', 'Túi chống nước điện thoại', 'Túi trong suốt bấm cảm ứng được, đeo cổ, đi mưa vẫn dùng điện thoại.', 49000,
   'https://salt.tikicdn.com/ts/product/43/cd/71/331514c130b2bfc19a2fd63ab0a5cf97.jpg', 'Tiki', 'pp-cau-rong', 25, NULL)
ON CONFLICT (id) DO NOTHING;

COMMIT;
