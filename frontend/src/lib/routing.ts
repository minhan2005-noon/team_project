import type { FloodReport } from "./types";
import { severityOf } from "./flood";

/* Tim duong tranh ngap:
   - Dinh tuyen bang OSRM (mien phi, khong can key) - server demo cong cong.
     Dung cho do an/demo thi on; len production nhom nen tu host OSRM hoac
     dung dich vu tra phi.
   - Tra dia chi bang Nominatim (OpenStreetMap, mien phi).
   - OSRM khong biet cho nao ngap, nen app tu kiem tra: lay duong di + cac
     duong thay the cua OSRM, do xem duong nao di qua diem ngap (trong vung
     dem quanh diem), roi chon duong tranh ngap tot nhat. Neu moi duong deu
     di qua ngap thi bao ro cho nguoi dung biet. */

export interface GeoPoint {
  lat: number;
  lng: number;
  label: string;
}

export interface RouteResult {
  geometry: [number, number][]; // [lat, lng][]
  distanceM: number;
  durationS: number;
  crossed: FloodReport[]; // diem ngap ma duong nay di qua
  isBest: boolean;
}

/* Search is explicitly submitted. Provider throttling and caching are shared on the server. */
export async function geocode(query: string): Promise<GeoPoint[]> {
  const res = await fetch("/api/map/search?" + new URLSearchParams({ q: query }), {
    signal: AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error("Chưa tra được địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
  const data: { lat: string; lon: string; display_name: string }[] = await res.json();
  return data.map(d => ({ lat: Number(d.lat), lng: Number(d.lon), label: d.display_name }));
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

/* Diem ngap nao nam trong vung dem cua duong di thi coi la duong di qua. */
export function crossedFloods(geometry: [number, number][], reports: FloodReport[]): FloodReport[] {
  return reports.filter(
    (r) => routeMinDistToPointM(geometry, r.latitude, r.longitude) <= floodBufferM(r),
  );
}

/* Xep hang: it ngap di qua nhat thi tot nhat (nang tinh nang hon); neu bang
   nhau thi duong ngan hon thang. Duong dau tien la duong duoc chon. */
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
    return { ...r, crossed, severityScore };
  });
  scored.sort(
    (a, b) =>
      a.severityScore - b.severityScore ||
      a.crossed.length - b.crossed.length ||
      a.distanceM - b.distanceM,
  );
  return scored.map(({ severityScore: _s, ...r }, i) => ({ ...r, isBest: i === 0 }));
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
