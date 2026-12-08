import type { FloodReport } from "./types";
import { severityOf } from "./flood";
import type { PlaceSuggestion } from "./placeSearch";

/* Tim duong tranh ngap:
   - Dinh tuyen bang OSRM (mien phi, khong can key) - server demo cong cong.
     Dung cho do an/demo thi on; len production nhom nen tu host OSRM hoac
     dung dich vu tra phi.
   - Tra dia chi bang Nominatim (OpenStreetMap, mien phi) qua proxy server
     /api/geocode (cong khai, khong can dang nhap): thien vi TP.HCM, xep
     hang lai de duong/dia diem trung khop chinh xac len dau.
   - OSRM khong biet cho nao ngap, nen app tu kiem tra: lay duong di + cac
     duong thay the cua OSRM, do xem duong nao di qua diem ngap (trong vung
     dem quanh diem), roi chon duong tranh ngap tot nhat. Neu moi duong deu
     di qua ngap thi bao ro cho nguoi dung biet. */

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
  /** Ten ngan cua dia diem ("Đường Hậu Giang"), neu co. */
  name?: string;
  /** Dia chi day du, neu co. */
  detail?: string;
}

export interface RouteResult {
  geometry: [number, number][]; // [lat, lng][]
  distanceM: number;
  durationS: number;
  crossed: FloodReport[]; // diem ngap ma duong nay di qua
  isBest: boolean;
}

/* Tim dia diem: goi proxy cong khai /api/geocode (khong can dang nhap).
   Tra ve toi da 5 goi y da xep hang chinh xac (duong/dia diem trung khop
   len dau, kem dia chi day du + toa do chinh xac cua chinh dia diem).
   `center` la tam ban do dang xem (neu co) de pha the hoa giua cac
   duong trung ten. */
export async function geocode(
  query: string,
  center?: { lat: number; lng: number } | null,
): Promise<GeoPoint[]> {
  const params = new URLSearchParams({ q: query });
  if (center) {
    params.set("lat", String(center.lat));
    params.set("lng", String(center.lng));
  }
  const res = await fetch("/api/geocode?" + params.toString(), {
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error("Chưa tra được địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
  const data: PlaceSuggestion[] = await res.json();
  return data.map((d) => ({ lat: d.lat, lng: d.lng, label: d.displayName, name: d.name, detail: d.detail }));
}

export async function reverseGeocode(lat: number, lng: number): Promise<string> {
  const detail = await reverseGeocodeDetail(lat, lng);
  return detail?.displayName || lat.toFixed(5) + ", " + lng.toFixed(5);
}

/* Thong tin khu vuc day du cua 1 toa do: duong, hem/khu pho, phuong, quan,
   thanh pho, tinh — de tooltip khi re chuot vao diem ngap hien day du ve
   vung do. Tra null khi Nominatim loi (tooltip dung dia chi bao cao). */
export interface AreaDetail {
  place?: string;
  road?: string;
  neighbourhood?: string;
  suburb?: string;
  cityDistrict?: string;
  city?: string;
  state?: string;
  displayName: string;
}

export async function reverseGeocodeDetail(lat: number, lng: number): Promise<AreaDetail | null> {
  try {
    const params = new URLSearchParams({ lat: String(lat), lng: String(lng) });
    const res = await fetch("/api/map/reverse?" + params, { signal: AbortSignal.timeout(12_000) });
    if (!res.ok) return null;
    const data = await res.json();
    const a = data.address ?? {};
    return {
      place: a.amenity ?? a.shop ?? a.building,
      road: a.road,
      neighbourhood: a.neighbourhood ?? a.quarter,
      suburb: a.suburb,
      cityDistrict: a.city_district ?? a.county ?? a.district,
      city: a.city ?? a.town ?? a.municipality,
      state: a.state,
      displayName: data.display_name ?? "",
    };
  } catch {
    return null;
  }
}

/* Lay duong di + cac duong thay the tu OSRM. */
export async function getRoutes(
  from: GeoPoint,
  to: GeoPoint,
  profile: "driving" | "foot" = "driving",
): Promise<Omit<RouteResult, "crossed" | "isBest">[]> {
  const params = new URLSearchParams({
    profile, fromLng: String(from.lng), fromLat: String(from.lat), toLng: String(to.lng), toLat: String(to.lat),
  });
  const res = await fetch("/api/map/route?" + params, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error("Không lấy được đường đi, thử lại sau.");
  const data = await res.json();
  if (!data.routes || data.routes.length === 0) throw new Error("Không tìm thấy đường đi.");
  return (data.routes as { geometry: { coordinates: [number, number][] }; distance: number; duration: number }[]).map(
    (r) => ({
      geometry: r.geometry.coordinates.map(
        ([lng, lat]) => [lat, lng] as [number, number],
      ),
      distanceM: r.distance,
      durationS: r.duration,
    }),
  );
}

/* Ban kinh vung ngap theo muc do: diem ngap la 1 diem, nhung doan duong ngap
   la ca mot doan - lay dem quanh diem de tinh "di qua". */
export function floodBufferM(report: FloodReport): number {
  const sev = severityOf(report.waterLevelCm);
  return sev.key === "nang" ? 150 : sev.key === "vua" ? 100 : 60;
}

/* Khoang cach ngan nhat tu 1 diem toi 1 doan thang (xap xi mat phang dia phuong,
   du chinh xac trong vai km). */
function distPointToSegmentM(
  pLat: number,
  pLng: number,
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const R = 6371000;
  const lat0 = (pLat * Math.PI) / 180;
  const toX = (lng: number) => ((lng * Math.PI) / 180) * R * Math.cos(lat0);
  const toY = (lat: number) => ((lat * Math.PI) / 180) * R;
  const px = toX(pLng);
  const py = toY(pLat);
  const ax = toX(aLng);
  const ay = toY(aLat);
  const bx = toX(bLng);
  const by = toY(bLat);
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  let t = len2 === 0 ? 0 : ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function routeMinDistToPointM(geometry: [number, number][], lat: number, lng: number): number {
  let min = Infinity;
  for (let i = 0; i < geometry.length - 1; i++) {
    const d = distPointToSegmentM(
      lat,
      lng,
      geometry[i][0],
      geometry[i][1],
      geometry[i + 1][0],
      geometry[i + 1][1],
    );
    if (d < min) min = d;
  }
  return min;
}

/* Khoang cach duong chim bay (m) giua 2 toa do — dung kiem tra da den
   noi chua khi dan duong. */
export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/* Khoang cach ngan nhat (m) tu 1 vi tri den duong di — dan duong dung de
   biet nguoi dung co di lech tuyen khong (lech > 50 m thi tinh lai). */
export function distanceToRouteM(lat: number, lng: number, geometry: [number, number][]): number {
  let min = Infinity;
  for (let i = 0; i < geometry.length - 1; i++) {
    const d = distPointToSegmentM(lat, lng, geometry[i][0], geometry[i][1], geometry[i + 1][0], geometry[i + 1][1]);
    if (d < min) min = d;
  }
  return min;
}

/* Diem ngap nao nam trong vung dem cua duong di thi coi la duong di qua. */
export function crossedFloods(geometry: [number, number][], reports: FloodReport[]): FloodReport[] {
  return reports.filter(
    (r) => routeMinDistToPointM(geometry, r.latitude, r.longitude) <= floodBufferM(r),
  );
}

/* Muc nuoc sau nhat tren 1 tuyen (cm), 0 khi tuyen khong qua diem ngap
   nao — dung de xep hang va hien "sau nhat X cm" tren nut chon tuyen. */
export function routeMaxDepthCm(crossed: FloodReport[]): number {
  return crossed.reduce((m, r) => Math.max(m, r.waterLevelCm), 0);
}

/* Tuyến qua điểm ngập sâu từ mức này trở lên thì không bao giờ là
   "tốt nhất" khi còn tuyến khác chỉ qua nước nông (08/12/2026):
   từ 50 cm trở lên xe máy chết máy, ô tô cũng khó qua — mức sâu nhất
   phải thắng tổng điểm, nếu không tuyến qua 1 điểm 80 cm (3 điểm) lại
   thắng tuyến qua 4 điểm 5 cm (4 điểm). Ngưỡng 50 cm nằm trên mức
   "nặng" (> 30 cm) nhưng dưới 80 cm trong ca user báo. */
export const DEEP_FLOOD_CM = 50;

/* Xep hang: tuyen khong qua nuoc sau (duoi 50 cm) luon tren tuyen qua
   nuoc sau; trong cung nhom thi it diem ngap hon thang (nang tinh nang
   hon); neu bang nhau thi thoi gian ngan hon thang, khong phai quang
   duong ngan hon — 2 km mat 30 phut thua 3 km mat 10 phut. Duong dau
   tien la duong duoc chon.
   Han che that: chi xep lai cac tuyen OSRM tra ve — duong vong ma
   dich vu khong tra ve thi app khong biet de xep. */
export function rankRoutes(
  routes: Omit<RouteResult, "crossed" | "isBest">[],
  reports: FloodReport[],
): RouteResult[] {
  const scored = routes.map((r) => {
    const crossed = crossedFloods(r.geometry, reports);
    const severityScore = crossed.reduce((s, rep) => {
      const k = severityOf(rep.waterLevelCm).key;
      return s + (k === "nang" ? 3 : k === "vua" ? 2 : 1);
    }, 0);
    return { route: { ...r, crossed }, severityScore, maxDepthCm: routeMaxDepthCm(crossed) };
  });
  scored.sort(
    (a, b) =>
      (a.maxDepthCm >= DEEP_FLOOD_CM ? 1 : 0) - (b.maxDepthCm >= DEEP_FLOOD_CM ? 1 : 0) ||
      a.severityScore - b.severityScore ||
      a.route.crossed.length - b.route.crossed.length ||
      a.route.durationS - b.route.durationS,
  );
  return scored.map(({ route }, i) => ({ ...route, isBest: i === 0 }));
}

/* Nguong bao "da den noi" khi dan duong (08/12/2026):
   - ARRIVAL_PIN_M = 40 m: cach ghim dich — nhu cu.
   - ARRIVAL_ROUTE_END_M = 50 m: cach diem cuoi that cua tuyen. Tuyen
     o to co the ket thuc cach ghim ca tram met (dich Ho Hoan Kiem thi
     tuyen dung o pho Le Thai To, cach ghim giua ho 118 m) — chi kiem
     ghim thi dung o dung cuoi tuyen cung khong bao gio den noi.
   Den gan 1 trong 2 diem la bao den noi. */
export const ARRIVAL_PIN_M = 40;
export const ARRIVAL_ROUTE_END_M = 50;

/* Da den noi chua: gan ghim dich hoac gan diem cuoi that cua tuyen. */
export function isArrived(
  lat: number,
  lng: number,
  dest: { lat: number; lng: number },
  geometry: [number, number][],
): boolean {
  if (haversineM(lat, lng, dest.lat, dest.lng) < ARRIVAL_PIN_M) return true;
  const end = geometry[geometry.length - 1];
  if (!end) return false;
  return haversineM(lat, lng, end[0], end[1]) <= ARRIVAL_ROUTE_END_M;
}

export function formatDistance(m: number): string {
  if (m < 1000) return Math.round(m) + " m";
  return (m / 1000).toFixed(1) + " km";
}

export function formatDuration(s: number): string {
  const min = Math.round(s / 60);
  if (min < 60) return min + " phút";
  return Math.floor(min / 60) + " giờ " + (min % 60) + " phút";
}
