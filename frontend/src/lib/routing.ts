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
  /** Cac buoc re (chi co khi xin steps=1 tu proxy); rong khi proxy khong tra steps. */
  steps: RouteStep[];
  crossed: FloodReport[]; // diem ngap ma duong nay di qua
  isBest: boolean;
}

/** 1 buoc re cua OSRM (legs[].steps[]). */
export interface RouteStep {
  /** Vi tri bat dau buoc [lat, lng] (maneuver.location cua OSRM). */
  at: [number, number];
  /** Cau chi dan ngan tieng Viet, vd "Rẽ trái vào Đường Hậu Giang". */
  instruction: string;
  distanceM: number;
  durationS: number;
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

/* Lay duong di + cac duong thay the tu OSRM. steps=true (mac dinh)
   de lay buoc re cho chi dan tung buoc tren web (proxy ho tro
   steps=1, xem /api/map/[service]). */
export async function getRoutes(
  from: GeoPoint,
  to: GeoPoint,
  profile: "driving" | "foot" = "driving",
  withSteps = true,
): Promise<Omit<RouteResult, "crossed" | "isBest">[]> {
  const params = new URLSearchParams({
    profile, fromLng: String(from.lng), fromLat: String(from.lat), toLng: String(to.lng), toLat: String(to.lat),
  });
  if (withSteps) params.set("steps", "1");
  const res = await fetch("/api/map/route?" + params, { signal: AbortSignal.timeout(12_000) });
  if (!res.ok) throw new Error("Không lấy được đường đi, thử lại sau.");
  const data = await res.json();
  if (!data.routes || data.routes.length === 0) throw new Error("Không tìm thấy đường đi.");
  return (data.routes as { geometry: { coordinates: [number, number][] }; distance: number; duration: number; legs?: { steps?: OsrmStep[] }[] }[]).map(
    (r) => ({
      geometry: r.geometry.coordinates.map(
        ([lng, lat]) => [lat, lng] as [number, number],
      ),
      distanceM: r.distance,
      durationS: r.duration,
      steps: buildSteps(r.legs),
    }),
  );
}

/* --- Chi dan re tieng Viet tu buoc OSRM (giong ban app) --- */

type OsrmManeuver = { type?: string; modifier?: string; location?: [number, number] };
type OsrmStep = {
  maneuver?: OsrmManeuver;
  name?: string;
  distance?: number;
  duration?: number;
};

/* Cau chi dan ngan tieng Viet tu 1 buoc OSRM. Chi dung loai thao tac
   (maneuver.type/modifier) + ten duong neu co; khong dung ten duong
   ma OSRM khong tra (duong khong ten thi bo phan "vào …"). */
export function buildTurnInstruction(step: OsrmStep): string {
  const type = step.maneuver?.type ?? "";
  const modifier = step.maneuver?.modifier ?? "";
  const road = (step.name ?? "").trim();
  const into = road ? ` vào ${road}` : "";
  switch (type) {
    case "turn":
      if (modifier === "left") return `Rẽ trái${into}`;
      if (modifier === "right") return `Rẽ phải${into}`;
      if (modifier === "slight left") return `Rẽ nhẹ sang trái${into}`;
      if (modifier === "slight right") return `Rẽ nhẹ sang phải${into}`;
      if (modifier === "sharp left") return `Rẽ gấp sang trái${into}`;
      if (modifier === "sharp right") return `Rẽ gấp sang phải${into}`;
      if (modifier === "uturn") return "Quay đầu xe";
      return `Rẽ${into}`;
    case "new name":
      return road ? `Đi thẳng vào ${road}` : "Đi thẳng";
    case "continue":
      return "Đi thẳng";
    case "merge":
      return road ? `Nhập vào ${road}` : "Nhập làn";
    case "on ramp":
      return road ? `Lên đường dẫn vào ${road}` : "Lên đường dẫn";
    case "off ramp":
      return road ? `Xuống đường dẫn${into}` : "Xuống đường dẫn";
    case "fork":
      if (modifier === "left") return `Đi theo nhánh trái${into}`;
      if (modifier === "right") return `Đi theo nhánh phải${into}`;
      return "Đi theo nhánh đường";
    case "end of road":
      if (modifier === "left") return `Cuối đường, rẽ trái${into}`;
      if (modifier === "right") return `Cuối đường, rẽ phải${into}`;
      return "Đi đến cuối đường";
    case "roundabout":
    case "rotary":
      return road ? `Vào vòng xoay, ra ở ${road}` : "Vào vòng xoay";
    case "roundabout turn":
      if (modifier === "left") return "Ở vòng xoay, rẽ trái";
      if (modifier === "right") return "Ở vòng xoay, rẽ phải";
      return "Đi qua vòng xoay";
    case "exit roundabout":
    case "exit rotary":
      return "Ra khỏi vòng xoay";
    case "arrive":
      return "Đã đến nơi";
    case "depart":
      return road ? `Xuất phát, đi theo ${road}` : "Xuất phát";
    default:
      return road ? `Đi thẳng vào ${road}` : "Đi thẳng";
  }
}

/* Chuyen legs[].steps[] cua OSRM thanh danh sach buoc co cau chi dan.
   Buoc "depart" dau tien va buoc "arrive" cuoi cung giu lai (de doc
   "Xuất phát" / "Đã đến nơi"); buoc thieu maneuver.location thi bo
   (khong biet chi dan o dau). */
export function buildSteps(legs: { steps?: OsrmStep[] }[] | undefined): RouteStep[] {
  const out: RouteStep[] = [];
  for (const leg of legs ?? []) {
    for (const step of leg.steps ?? []) {
      const loc = step.maneuver?.location;
      if (!loc || !Number.isFinite(loc[0]) || !Number.isFinite(loc[1])) continue;
      out.push({
        at: [loc[1], loc[0]],
        instruction: buildTurnInstruction(step),
        distanceM: step.distance ?? 0,
        durationS: step.duration ?? 0,
      });
    }
  }
  return out;
}

/* Ban kinh vung ngap theo muc do — dung de tinh "tuyen di qua diem
   ngap" (khoang cach tu diem bao toi polyline) va ve vong tron do
   quanh diem ngap bi tuyen cat qua tren ban do.
   Siết chặt từ 09/12/2026 (60/100/150 m): diem bao cách tuyến
   ~44 m vẫn bị tính là đi qua ngập, trong khi 2 đường song song
   ở phố thường cách nhau khoảng đó. Điểm báo nằm trên/ sát
   đường (người báo bấm trên bản đồ hoặc GPS, sai số thường
   dưới 15 m; nửa chiều rộng đường phố ~5–10 m) nên vượt 40 m
   là nằm ở đường khác rồi. Ngưỡng mới: nhẹ 20 m, vừa 30 m,
   nặng 40 m. Hạn chế thật: không phân biệt được đường trên cầu
   với đường phía dưới (cần dữ liệu độ cao mà OSRM/Nominatim
   miễn phí không có). */
export function floodBufferM(report: FloodReport): number {
  const sev = severityOf(report.waterLevelCm);
  return sev.key === "nang" ? 40 : sev.key === "vua" ? 30 : 20;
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

/* Diem di trung diem den (09/12/2026): 2 diem cach nhau duoi 25 m
   thi coi nhu cung 1 cho — tuyen 0 m · 0 phut khong dan duong duoc.
   Nguong 25 m de GPS "Vi tri cua toi" dung sat ghim dich cung tinh
   la trung, khong phai chi trung khi toa do giong het nhau. */
export const SAME_PLACE_M = 25;

export function isSamePlace(a: { lat: number; lng: number }, b: { lat: number; lng: number }): boolean {
  return haversineM(a.lat, a.lng, b.lat, b.lng) < SAME_PLACE_M;
}

/* Nhan cho tuyen duoc xep dau (09/12/2026): xep hang giu nguyen
   (tuyen qua 1 diem 80 cm van tren tuyen qua 2 diem 50 cm vi it
   diem sau hon), nhung neu tuyen dau van qua nuoc sau (≥ 50 cm) thi
   khong goi la "tot nhat" nua — goi "it ngap nhat" cho dung su that:
   nguoi di duong khong tuong tuyen duoc goi y la di qua duoc. */
export function bestRouteTag(route: RouteResult): "" | "tốt nhất" | "ít ngập nhất" {
  if (!route.isBest) return "";
  return routeMaxDepthCm(route.crossed) >= DEEP_FLOOD_CM ? "ít ngập nhất" : "tốt nhất";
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
  return arrivalInfo(lat, lng, dest, geometry) !== null;
}

/* Chi tiet cach den noi (09/12/2026): tra ve null neu chua den; neu
   den thi cho biet den bang cach nao (gan ghim dich hay gan diem cuoi
   that cua tuyen) va con cach ghim dich bao xa — giao dien dung de
   giai thich khoang cach con lai (vd den cuoi tuyen Le Thai To nhung
   ghim Ho Hoan Kiem giua ho con cach 118 m). */
export function arrivalInfo(
  lat: number,
  lng: number,
  dest: { lat: number; lng: number },
  geometry: [number, number][],
): { arrived: true; via: "pin" | "routeEnd"; remainingM: number } | null {
  const remainingM = haversineM(lat, lng, dest.lat, dest.lng);
  if (remainingM < ARRIVAL_PIN_M) return { arrived: true, via: "pin", remainingM };
  const end = geometry[geometry.length - 1];
  if (!end) return null;
  if (haversineM(lat, lng, end[0], end[1]) <= ARRIVAL_ROUTE_END_M) {
    return { arrived: true, via: "routeEnd", remainingM };
  }
  return null;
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
