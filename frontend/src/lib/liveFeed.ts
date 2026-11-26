import type { FloodReport } from "./types";

/* Luong du lieu TRUC TIEP (live) cho phan giao dien — giong Google Maps hien
   tinh hinh giao thong lien tuc:
   - Cu vai giay lai co su kien moi: them bao cao moi, muc nuoc thay doi,
     them luot xac minh dung/sai.
   - DAY LA MO PHONG O PHIA GIAO DIEN (demo), de ban do song dong nhu that
     trong khi backend chua xong. Khi Phat lam xong API, chi can thay cho
     randomLiveEvent() bang 1 ham poll API / WebSocket tra ve cung kieu
     LiveEvent roi goi applyLiveEvent() — giao dien khong doi gi ca.
   - Khong dung database, khong dung AI, khong doi backend: chi cap nhat
     state reports o client. */

export type LiveEvent =
  | { type: "new"; report: FloodReport }
  | { type: "update"; id: string; waterLevelCm?: number; confirmDelta?: number; disputeDelta?: number };

/* Ap 1 su kien live vao danh sach bao cao hien co (giong nhu nhan duoc tu
   server). Tra ve danh sach moi; bao cao moi chen len dau, toi da 20 muc. */
export function applyLiveEvent(reports: FloodReport[], ev: LiveEvent): FloodReport[] {
  if (ev.type === "new") return [ev.report, ...reports].slice(0, 20);
  return reports.map((r) =>
    r.id === ev.id
      ? {
          ...r,
          waterLevelCm: ev.waterLevelCm ?? r.waterLevelCm,
          confirmCount: r.confirmCount + (ev.confirmDelta ?? 0),
          disputeCount: r.disputeCount + (ev.disputeDelta ?? 0),
        }
      : r,
  );
}

const LIVE_SPOTS: { city: string; street: string; lat: number; lng: number }[] = [
  { city: "Ha Noi", street: "Nguyen Trai", lat: 21.007, lng: 105.825 },
  { city: "Ha Noi", street: "Giai Phong", lat: 21.004, lng: 105.845 },
  { city: "Da Nang", street: "Nguyen Van Linh", lat: 16.061, lng: 108.222 },
  { city: "TP.HCM", street: "Hau Giang", lat: 10.7495, lng: 106.65 },
  { city: "TP.HCM", street: "Nguyen Van Luong", lat: 10.755, lng: 106.64 },
  { city: "Can Tho", street: "Nguyen Van Cu", lat: 10.033, lng: 105.772 },
  { city: "Hue", street: "Le Loi", lat: 16.469, lng: 107.587 },
  { city: "Nha Trang", street: "Tran Phu", lat: 12.245, lng: 109.191 },
  { city: "Vinh", street: "Quang Trung", lat: 18.679, lng: 105.681 },
];

const LIVE_LANDMARKS = [
  "gan cho",
  "doan qua nga tu",
  "gan cau",
  "gan truong hoc",
  "doan qua benh vien",
  "gan ben xe",
];

function jitter(v: number, amt: number): number {
  return v + (Math.random() - 0.5) * 2 * amt;
}

function randomNewReport(): FloodReport {
  const spot = LIVE_SPOTS[Math.floor(Math.random() * LIVE_SPOTS.length)];
  const mark = LIVE_LANDMARKS[Math.floor(Math.random() * LIVE_LANDMARKS.length)];
  return {
    id: "live-" + Date.now() + "-" + Math.floor(Math.random() * 1000),
    latitude: jitter(spot.lat, 0.008),
    longitude: jitter(spot.lng, 0.008),
    address: spot.street + ", " + mark + ", " + spot.city,
    waterLevelCm: 8 + Math.floor(Math.random() * 45),
    photoUrl: "",
    description: "Mua lon, nuoc dang dang.",
    createdAt: new Date().toISOString(),
    authorName: "Nguoi di duong",
    confirmCount: Math.floor(Math.random() * 3),
    disputeCount: 0,
  };
}

/* Sinh ngau nhien 1 su kien live tu danh sach hien co: khoang 45% la bao
   cao moi (neu tong so diem < 15), con lai la cap nhat muc nuoc / luot
   xac minh cua 1 diem co san. */
export function randomLiveEvent(reports: FloodReport[]): LiveEvent {
  const canAdd = reports.length < 15;
  if ((canAdd && Math.random() < 0.45) || reports.length === 0) {
    return { type: "new", report: randomNewReport() };
  }
  const target = reports[Math.floor(Math.random() * reports.length)];
  if (Math.random() < 0.6) {
    const delta = Math.floor(Math.random() * 7) - 3;
    const next = Math.max(5, Math.min(80, target.waterLevelCm + delta));
    return { type: "update", id: target.id, waterLevelCm: next };
  }
  return {
    type: "update",
    id: target.id,
    confirmDelta: Math.random() < 0.8 ? 1 : 0,
    disputeDelta: Math.random() < 0.8 ? 0 : 1,
  };
}
