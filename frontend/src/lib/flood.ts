import type { FloodReport, Severity } from "./types";
import type { StoredReport } from "./reports";

/* Mức ngập: càng sâu màu càng nóng (xanh trời -> hổ phách -> đỏ).
   Nền badge dùng tông nhạt trong suốt để đọc rõ trên nền sáng.
   `chip` là class pill gradient dùng trên danh sách + thẻ chi tiết. */
export function severityOf(levelCm: number): {
  key: Severity;
  label: string;
  color: string;
  bg: string;
  chip: string;
} {
  if (levelCm < 15)
    return { key: "nhe", label: "Nhẹ", color: "#0ea5e9", bg: "rgba(14, 165, 233, 0.12)", chip: "chip-nhe" };
  if (levelCm <= 30)
    return { key: "vua", label: "Vừa", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)", chip: "chip-vua" };
  return { key: "nang", label: "Nặng", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)", chip: "chip-nang" };
}

/* Dia chi hien thi: bao nhanh co the khong co dia chi (chi co toa do) —
   hien toa do thay vi de trong. */
export function displayAddress(report: Pick<FloodReport, "address" | "latitude" | "longitude">): string {
  const a = report.address?.trim();
  if (a) return a;
  return `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}`;
}

/* Điểm cũ tự mờ dần theo thời gian (độ mờ dùng cho marker trên bản đồ). */
export function ageOpacity(createdAt: string): number {
  const ageH = (Date.now() - new Date(createdAt).getTime()) / 3600000;
  if (ageH < 1) return 1;
  if (ageH < 6) return 0.8;
  if (ageH < 24) return 0.55;
  return 0.35;
}

/* Thời gian tương đối bằng tiếng Việt. */
export function timeAgo(createdAt: string): string {
  const s = Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000);
  if (s < 60) return "vừa xong";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

/* Ngày tháng gọn kiểu Việt Nam (VD: 3/12/2026) — dùng cho "lần ngập
   gần nhất" của vùng hay ngập. Ngày không hợp lệ thì trả chuỗi rỗng. */
export function formatDateVn(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });
}

/* Điểm tin cậy của một báo cáo: xác nhận đúng trừ xác nhận sai.
   AI sẽ dùng số này để ẩn báo cáo bị đánh sai nhiều (xem AI/README.md). */
export function trustScore(r: FloodReport): number {
  return r.confirmCount - r.disputeCount;
}

/* Xac nhan tai cho (05/12/2026): ban kinh chap nhan — nguoi xac nhan
   phai dung trong vong 200 m quanh diem ngap. Nguong nay la lua chon
   thiet ke, khong phai so do; server kiem tra lai truoc khi ghi nhan. */
export const ONSITE_RADIUS_M = 200;

/* Khoang cach giua 2 toa do theo cong thuc haversine (met). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/* Hien khoang cach gon cho nguoi doc: duoi 1 km thi "123 m", tren thi "1,2 km". */
export function formatDistanceM(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} km`;
  return `${Math.round(meters)} m`;
}

/* Du bao rut nuoc (05/12/2026): dong hien thi uoc luong thoi gian rut
   nuoc. Tra ve null khi khong co uoc luong — giao dien khong hien gi,
   khong hien chu "chua ro". So gio lam tron 0,5 o server; hien theo
   dinh dang Viet Nam (dau phay thap phan). */
export function drainEstimateLine(hours: number | null | undefined): string | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return null;
  return `Dự kiến rút trong ~${hours.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ (ước lượng)`;
}

/* Dong hien thi so luot xac nhan tai cho (chi dem so luong). Tra ve mang
   rong khi chua co ai xac nhan — giao dien khong hien gi. */
export function onsiteCountLines(
  report: Pick<FloodReport, "onsiteConfirmCount" | "onsiteClearedCount">,
): string[] {
  const lines: string[] = [];
  if ((report.onsiteConfirmCount ?? 0) > 0) {
    lines.push(`✓ ${report.onsiteConfirmCount} người xác nhận đang ngập tại chỗ`);
  }
  if ((report.onsiteClearedCount ?? 0) > 0) {
    lines.push(`${report.onsiteClearedCount} người báo đã rút nước`);
  }
  return lines;
}

/* Mau ghim tron co so cm (05/12/2026, theo mau thiet ke giao dien moi):
   nhe #0EA5E9, vua #EA580C (cam), nang #C45151 (do), da rut #328A7B
   (xanh ngoc, hien dau ✓ thay so). Khac mau cua severityOf (dung cho
   chip/bo dem) — chi dung cho ghim tren ban do + vien muc nuoc tren
   danh sach. Logic muc (nguong 15/30 cm) giu nguyen nhu severityOf. */
export function pinSeverityColor(levelCm: number, resolved: boolean): string {
  if (resolved) return "#328A7B";
  const key = severityOf(levelCm).key;
  if (key === "vua") return "#EA580C";
  if (key === "nang") return "#C45151";
  return "#0EA5E9";
}

/* Loi khuyen ngan theo muc ngap (05/12/2026): chu UI hien cung muc nuoc
   tren popup ban do + the chi tiet — khong phai so lieu, khong doi theo
   bao cao cu the. */
export function floodAdvice(levelCm: number, resolved: boolean): string {
  if (resolved) return "đã rút, đi được";
  const key = severityOf(levelCm).key;
  if (key === "nhe") return "xe máy đi được, đi chậm";
  if (key === "vua") return "xe máy nên đi chậm";
  return "không nên đi qua";
}

/* Loc danh sach bao cao cho chip loc + o tim kiem (05/12/2026, giao
   dien moi theo mau): ham thuan, logic y het khoi `filtered` cu trong
   FloodApp — tach ra de test duoc chip "Tat ca / Dang ngap / Da rut"
   va tim theo ten duong. */
export type ReportStatusFilter = "ALL" | "ACTIVE" | "RESOLVED" | "DISPUTED";

export interface ReportListFilter {
  statusFilter: ReportStatusFilter;
  severityFilter: "all" | Severity;
  query: string;
  isAdmin: boolean;
}

export function filterReportForList(
  r: StoredReport,
  f: ReportListFilter,
): boolean {
  // Hang doi duyet: bao cao cho duyet / bi tu choi khong hien trong danh
  // sach cong khai (ke ca voi quan tri vien — hang doi nam o /admin).
  if (r.status === "PENDING" || r.status === "REJECTED") return false;
  if (f.statusFilter === "DISPUTED") {
    if (!r.hidden) return false;
  } else {
    if (r.hidden && !r.isOwner && r.myVerdict === null && !f.isAdmin) return false;
    if (f.statusFilter !== "ALL" && (r.status ?? "ACTIVE") !== f.statusFilter) return false;
  }
  if (f.severityFilter !== "all" && severityOf(r.waterLevelCm).key !== f.severityFilter) return false;
  const q = f.query.trim().toLowerCase();
  if (q !== "" && !r.address.toLowerCase().includes(q)) return false;
  return true;
}

/* Khung ban do dang hien [[nam, tay], [bac, dong]] (vi do, kinh do).
   Bao cao co nam trong khung dang xem khong — dung cho the "Quanh ban
   luc nay" chi hien bao cao cua khu vuc dang xem (loi 08/12/2026:
   xem Da Nang van hien bao cao o phia Nam). Chua co khung (ban do
   chua gan xong) thi coi nhu trong khung de khoi an het danh sach. */
export type MapBounds = [[number, number], [number, number]];

/* Ban kinh toi thieu quanh tam ban do van tinh la "khu vuc dang xem"
   (05/12/2026: chon 1 dia diem thi ban do bay toi zoom 16 — tren man
   hinh hep khung nhin chi rong ~1 km, bao cao cung thanh pho cach tam
   1-2 km se roi ngoai khung neu chi tinh theo khung). */
export const VIEW_MIN_RADIUS_M = 5000;

export function inMapBounds(
  r: Pick<StoredReport, "latitude" | "longitude">,
  bounds: MapBounds | null,
  center?: { lat: number; lng: number } | null,
): boolean {
  if (!bounds) return true;
  const [[south, west], [north, east]] = bounds;
  if (r.latitude >= south && r.latitude <= north && r.longitude >= west && r.longitude <= east) return true;
  // Gan tam dang xem thi van tinh, du khung nhin hep.
  if (center) return distanceM(r.latitude, r.longitude, center.lat, center.lng) <= VIEW_MIN_RADIUS_M;
  return false;
}
