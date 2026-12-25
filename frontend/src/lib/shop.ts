/* Mua nhanh — đồ đi mưa + điểm lấy đồ trực tiếp (lấy ngay, giữ hàng 30 phút
   lưu thật trong PostgreSQL với khóa hàng FOR UPDATE và tự động hoàn kho khi hết hạn). */

export interface PickupPoint {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  hours: string;
}

export interface ApiPickupPoint {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  hours: string;
}

export interface ShopProduct {
  id: string;
  name: string;
  desc: string;
  price: number; // VND
  imageUrl: string;
  imageSource: string;
  pickupPointId: string;
  stock: number;
  tag?: string | null;
}

export interface ShopReservation {
  id: string;
  code: string;
  productId: string;
  pickupPointId: string;
  quantity: number;
  status: "ACTIVE" | "EXPIRED" | "PICKED_UP" | "CANCELLED";
  expiresAt: string;
  createdAt: string;
  productName?: string;
  pickupPointName?: string;
}

export interface ShopCatalogResponse {
  pickupPoints: ApiPickupPoint[];
  products: ShopProduct[];
  reservations: ShopReservation[];
}

export const PICKUP_POINTS: PickupPoint[] = [
  {
    id: "pp-binh-tay",
    name: "Điểm lấy đồ chợ Bình Tây",
    address: "Hậu Giang, chợ Bình Tây, Quận 6, TP.HCM",
    lat: 10.7495,
    lng: 106.652,
    hours: "6:00–22:00",
  },
  {
    id: "pp-nga-tu-so",
    name: "Điểm lấy đồ ngã tư Sở",
    address: "Nguyễn Trãi, ngã tư Sở, Đống Đa, Hà Nội",
    lat: 21.0075,
    lng: 105.826,
    hours: "6:00–22:00",
  },
  {
    id: "pp-cau-rong",
    name: "Điểm lấy đồ cầu Rồng",
    address: "Nguyễn Văn Linh, cầu Rồng, Đà Nẵng",
    lat: 16.0615,
    lng: 108.223,
    hours: "6:00–22:00",
  },
];

export const SHOP_PRODUCTS: ShopProduct[] = [
  {
    id: "ao-mua-bo",
    name: "Áo mưa bộ (áo + quần)",
    desc: "Vải dù chống thấm, có phản quang sau lưng. Mặc đi xe máy không ướt.",
    price: 149000,
    imageUrl: "https://salt.tikicdn.com/ts/product/78/63/4f/a49cc3178e565d09ff5c245497573a2e.jpg",
    imageSource: "Tiki",
    pickupPointId: "pp-binh-tay",
    stock: 12,
    tag: "Bán chạy",
  },
  {
    id: "o-gap",
    name: "Ô gấp gọn chống UV",
    desc: "Gấp gọn bỏ cốp xe, 8 nan chắc chắn, chống nắng mưa.",
    price: 119000,
    imageUrl: "https://salt.tikicdn.com/ts/product/5e/94/e3/53100dfc2c86ad91d2501dd2524ac8ad.jpg",
    imageSource: "Tiki",
    pickupPointId: "pp-nga-tu-so",
    stock: 20,
  },
  {
    id: "ung-di-mua",
    name: "Ủng đi mưa cao cổ",
    desc: "Bọc giày trong suốt cao tới đầu gối, có khóa kéo, đi mưa không ướt giày.",
    price: 89000,
    imageUrl: "https://salt.tikicdn.com/ts/product/0d/6c/ca/d8195f1fb82908cf3352291dc420580a.jpg",
    imageSource: "Tiki",
    pickupPointId: "pp-binh-tay",
    stock: 8,
    tag: "Sắp hết",
  },
  {
    id: "tui-kho-10l",
    name: "Túi khô chống nước 10L",
    desc: "Túi PVC cuộn miệng chống nước tuyệt đối, đựng đồ + điện thoại khi đi mưa.",
    price: 129000,
    imageUrl: "https://cf.shopee.vn/file/vn-11134207-7qukw-lhdjolnqhpf7b9",
    imageSource: "Shopee",
    pickupPointId: "pp-cau-rong",
    stock: 15,
  },
  {
    id: "ao-mua-canh-doi",
    name: "Áo mưa cánh dơi xe máy",
    desc: "Choàng trùm cả người lẫn xe, có ô kính trong nhìn đồng hồ xe, xẻ tà xỏ gương.",
    price: 95000,
    imageUrl: "https://down-vn.img.susercontent.com/file/vn-11134207-7r98o-lviowr34qj508e",
    imageSource: "Shopee",
    pickupPointId: "pp-nga-tu-so",
    stock: 10,
    tag: "Cho xe máy",
  },
  {
    id: "tui-dien-thoai",
    name: "Túi chống nước điện thoại",
    desc: "Túi trong suốt bấm cảm ứng được, đeo cổ, đi mưa vẫn dùng điện thoại.",
    price: 49000,
    imageUrl: "https://salt.tikicdn.com/ts/product/43/cd/71/331514c130b2bfc19a2fd63ab0a5cf97.jpg",
    imageSource: "Tiki",
    pickupPointId: "pp-cau-rong",
    stock: 25,
  },
];

export function pickupPointById(id: string, list: PickupPoint[] = PICKUP_POINTS): PickupPoint | undefined {
  return list.find((p) => p.id === id);
}

export function formatPrice(vnd: number): string {
  return vnd.toLocaleString("vi-VN") + "đ";
}

async function shopJson<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch("/api/shop" + path, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.error || "Chưa kết nối được dịch vụ giữ hàng.");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export async function fetchShopCatalog(): Promise<{
  pickupPoints: PickupPoint[];
  products: ShopProduct[];
  reservations: ShopReservation[];
}> {
  const data = await shopJson<ShopCatalogResponse>("");
  return {
    pickupPoints: data.pickupPoints.map((pt) => ({
      id: pt.id,
      name: pt.name,
      address: pt.address,
      lat: pt.latitude,
      lng: pt.longitude,
      hours: pt.hours,
    })),
    products: data.products,
    reservations: data.reservations,
  };
}

export function reserveShopProduct(productId: string): Promise<{ reservation: ShopReservation }> {
  return shopJson<{ reservation: ShopReservation }>("/reservations", "POST", { productId });
}

export function cancelShopReservation(reservationId: string): Promise<void> {
  return shopJson<void>("/reservations/" + reservationId, "DELETE");
}
