/* Kẹt xe — Vietmap Traffic, lớp vector cho Việt Nam.
 *
 * NGUỒN ĐÃ CHỐT (02/12 tối): Vietmap là nguồn chính, TomTom chỉ là dự
 * phòng ghi trong tài liệu (xem README trang quản trị) — KHÔNG nối TomTom.
 *
 * Vietmap Traffic KHÔNG phải ảnh tile PNG mà là style vector:
 *   style: https://maps.vietmap.vn/maps/styles/tf/style.json?apikey=...
 *   tile:  https://maps.vietmap.vn/maps/tiles/tf/{z}/{x}/{y}.pbf?apikey=...
 * (nguồn: https://maps.vietmap.vn/docs/map-api/traffic-layer/)
 * Leaflet không vẽ được vector tile nên bản đồ kẹt xe dùng MapLibre GL,
 * nền tối Esri giống bản đồ chính, lớp Vietmap phủ lên trên.
 *
 * LƯU Ý QUAN TRỌNG — KHÓA TRIAL: trên key trial, lớp kẹt xe TẮT mặc định.
 * Phải liên hệ Vietmap để bật lớp này trên khóa (Zalo OA hoặc
 * maps.info@vietmap.vn) thì bản đồ mới có dữ liệu. Chưa bật thì route
 * /api/traffic/style trả lỗi và giao diện hiện hướng dẫn thay vì bản đồ.
 * Tính phí: 25 tile = 1 giao dịch.
 *
 * KHÓA Ở ĐÂU: biến môi trường VIETMAP_API_KEY (server only). Khóa không
 * bao giờ ra trình duyệt: style.json và tile đều đi qua route proxy
 * /api/traffic/*, route này viết lại URL tile thành đường dẫn nội bộ
 * và gỡ glyphs/sprite khỏi style trước khi trả về. */

export interface TrafficVectorSource {
  type: "vector";
  tiles: string[];
  maxzoom?: number;
  attribution?: string;
}

export interface TrafficStyle {
  sources: { traffic: TrafficVectorSource };
  layers: Record<string, unknown>[];
}

export class TrafficError extends Error {
  code: "NO_KEY" | "DISABLED" | "FAILED";
  constructor(code: "NO_KEY" | "DISABLED" | "FAILED", message: string) {
    super(message);
    this.code = code;
  }
}

/* Lấy style lớp kẹt xe qua proxy server (khóa Vietmap không lộ ra ngoài).
   Ném TrafficError: NO_KEY = chưa cấu hình VIETMAP_API_KEY;
   DISABLED = Vietmap chưa bật lớp kẹt xe trên khóa này. */
export async function fetchTrafficStyle(): Promise<TrafficStyle> {
  const res = await fetch("/api/traffic/style", { signal: AbortSignal.timeout(12000) });
  if (res.status === 503) {
    throw new TrafficError("NO_KEY", "Chưa cấu hình khóa Vietmap.");
  }
  if (!res.ok) {
    throw new TrafficError("DISABLED", "Vietmap chưa bật lớp kẹt xe trên khóa này.");
  }
  return (await res.json()) as TrafficStyle;
}
