import { distanceM } from "./geo";

/* Tim duong tranh ngap tren app (08/12/2026, nhanh
   feature/app-tim-duong-chi-duong): giong logic web
   (frontend/src/lib/routing.ts) — lay duong + duong thay the tu OSRM
   qua proxy cong khai /api/map/route, do xem duong nao di qua diem
   ngap (trong vung dem quanh diem), chon duong tranh ngap tot nhat.
   Neu moi duong deu di qua ngap thi bao ro cho nguoi dung biet. */

import { baseURL } from "./auth";

export type GeoPoint = {
  lat: number;
  lng: number;
  label: string;
  name?: string;
  detail?: string;
};

/** 1 buoc re cua OSRM (legs[].steps[]). */
export type RouteStep = {
  /** Vi tri bat dau buoc [lat, lng] (maneuver.location cua OSRM). */
  at: [number, number];
  /** Cau chi dan ngan tieng Viet, vd "Rẽ trái vào Đường Hậu Giang". */
  instruction: string;
  distanceM: number;
  durationS: number;
};

export type RouteResult = {
  geometry: [number, number][]; // [lat, lng][]
  distanceM: number;
  durationS: number;
  /** Cac buoc re (chi co khi xin steps=1); rong khi proxy khong tra steps. */
  steps: RouteStep[];
  crossed: { latitude: number; longitude: number; waterLevelCm: number }[];
  isBest: boolean;
};

/** Diem ngap toi thieu can de xep hang tuyen (chi can toa do + muc nuoc). */
export type FloodPointLike = { latitude: number; longitude: number; waterLevelCm: number };

/* Nguong muc do giong he web (frontend/src/lib/flood.ts severityOf):
   < 15 cm nhe, 15–30 cm vua, > 30 cm nang. */
export function severityKey(levelCm: number): "nhe" | "vua" | "nang" {
  if (levelCm < 15) return "nhe";
  if (levelCm <= 30) return "vua";
  return "nang";
}

/* Ban kinh vung ngap theo muc do — dung de tinh "tuyen di qua diem
   ngap" (khoang cach tu diem bao toi polyline).
   Siết chặt từ 09/12/2026 (60/100/150 m, giống web): diem bao
   cách tuyến ~44 m vẫn bị tính là đi qua ngập, trong khi 2
   đường song song ở phố thường cách nhau khoảng đó. Điểm báo
   nằm trên/sát đường (người báo bấm trên bản đồ hoặc GPS, sai
   số thường dưới 15 m; nửa chiều rộng đường phố ~5–10 m) nên
   vượt 40 m là nằm ở đường khác rồi. Ngưỡng mới: nhẹ 20 m,
   vừa 30 m, nặng 40 m. Hạn chế thật: không phân biệt được
   đường trên cầu với đường phía dưới (cần dữ liệu độ cao
   mà OSRM/Nominatim miễn phí không có). */
export function floodBufferM(levelCm: number): number {
  const key = severityKey(levelCm);
  return key === "nang" ? 40 : key === "vua" ? 30 : 20;
}

/* Lech khoi tuyen bao nhieu thi tinh lai (> 50 m, giong web). */
export const OFF_ROUTE_M = 50;
/* Cach ghim dich bao nhieu thi coi la da den noi — app giu 50 m nhu
   cu (web dung 40 m). */
export const ARRIVAL_M = 50;
/* Cach diem cuoi that cua tuyen bao nhieu thi coi la da den noi
   (08/12/2026): tuyen o to co the ket thuc cach ghim ca tram met
   (vd dich giua ho), chi kiem ghim thi khong bao gio den noi. */
export const ARRIVAL_ROUTE_END_M = 50;
/* Con bao xa toi cho re thi doc chi dan (de nguoi chay xe kip nghe). */
export const SPEAK_AHEAD_M = 100;

/* Khoang cach ngan nhat tu 1 diem toi 1 doan thang (xap xi mat phang dia
   phuong, du chinh xac trong vai km). */
export function distPointToSegmentM(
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
    const d = distPointToSegmentM(lat, lng, geometry[i][0], geometry[i][1], geometry[i + 1][0], geometry[i + 1][1]);
    if (d < min) min = d;
  }
  return min;
}

/* Khoang cach ngan nhat (m) tu 1 vi tri den duong di — dan duong dung de
   biet nguoi dung co di lech tuyen khong (lech > 50 m thi tinh lai). */
export function distanceToRouteM(lat: number, lng: number, geometry: [number, number][]): number {
  if (geometry.length === 0) return Infinity;
  if (geometry.length === 1) return distanceM(lat, lng, geometry[0][0], geometry[0][1]);
  return routeMinDistToPointM(geometry, lat, lng);
}

/* Diem ngap nao nam trong vung dem cua duong di thi coi la duong di qua. */
export function crossedFloods(
  geometry: [number, number][],
  reports: FloodPointLike[],
): FloodPointLike[] {
  return reports.filter((r) => routeMinDistToPointM(geometry, r.latitude, r.longitude) <= floodBufferM(r.waterLevelCm));
}

/* Muc nuoc sau nhat tren 1 tuyen (cm), 0 khi tuyen khong qua diem ngap nao. */
export function routeMaxDepthCm(crossed: FloodPointLike[]): number {
  return crossed.reduce((m, r) => Math.max(m, r.waterLevelCm), 0);
}

/* Tuyến qua điểm ngập sâu từ mức này trở lên thì không bao giờ là
   "tốt nhất" khi còn tuyến khác chỉ qua nước nông (08/12/2026):
   từ 50 cm trở lên xe máy chết máy, ô tô cũng khó qua — mức sâu nhất
   phải thắng tổng điểm, nếu không tuyến qua 1 điểm 80 cm (3 điểm) lại
   thắng tuyến qua 4 điểm 5 cm (4 điểm). Ngưỡng 50 cm nằm trên mức
   "nặng" (> 30 cm) nhưng dưới 80 cm trong ca user báo. */
export const DEEP_FLOOD_CM = 50;

/* Diem di trung diem den (09/12/2026): 2 diem cach nhau duoi 25 m
   thi coi nhu cung 1 cho — tuyen 0 m · 0 phut khong dan duong duoc.
   Nguong 25 m de GPS "Vi tri cua toi" dung sat ghim dich cung tinh
   la trung, khong phai chi trung khi toa do giong het nhau. */
export const SAME_PLACE_M = 25;

export function isSamePlace(a: { lat: number; lng: number }, b: { lat: number; lng: number }): boolean {
  return distanceM(a.lat, a.lng, b.lat, b.lng) < SAME_PLACE_M;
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

/* Xep hang: tuyen khong qua nuoc sau (duoi 50 cm) luon tren tuyen qua
   nuoc sau; trong cung nhom thi it diem ngap hon thang (nang tinh nang
   hon); neu bang nhau thi thoi gian ngan hon thang, khong phai quang
   duong ngan hon — 2 km mat 30 phut thua 3 km mat 10 phut. Duong dau
   tien la duong duoc chon.
   Han che that: chi xep lai cac tuyen OSRM tra ve — duong vong ma
   dich vu khong tra ve thi app khong biet de xep. */
export function rankRoutes(
  routes: Omit<RouteResult, "crossed" | "isBest">[],
  reports: FloodPointLike[],
): RouteResult[] {
  const scored = routes.map((r) => {
    const crossed = crossedFloods(r.geometry, reports);
    const severityScore = crossed.reduce(
      (s, rep) => s + (severityKey(rep.waterLevelCm) === "nang" ? 3 : severityKey(rep.waterLevelCm) === "vua" ? 2 : 1),
      0,
    );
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

/* Da den noi chua: gan ghim dich (ARRIVAL_M) hoac gan diem cuoi that
   cua tuyen (ARRIVAL_ROUTE_END_M). */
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
  const remainingM = distanceM(lat, lng, dest.lat, dest.lng);
  if (remainingM <= ARRIVAL_M) return { arrived: true, via: "pin", remainingM };
  const end = geometry[geometry.length - 1];
  if (!end) return null;
  if (distanceM(lat, lng, end[0], end[1]) <= ARRIVAL_ROUTE_END_M) {
    return { arrived: true, via: "routeEnd", remainingM };
  }
  return null;
}

export function formatDistance(m: number): string {
  if (m < 1000) return `${Math.round(m)} m`;
  return `${(m / 1000).toFixed(1).replace(".", ",")} km`;
}

export function formatDuration(s: number): string {
  const min = Math.round(s / 60);
  if (min < 60) return `${min} phút`;
  return `${Math.floor(min / 60)} giờ ${min % 60} phút`;
}

/* --- Chi dan re tieng Viet tu buoc OSRM --- */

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
   "Xuất phát" / "Đã đến nơi"); buoc "arrive" chi co 1, o cuoi. */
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

/* Lay duong di + cac duong thay the tu OSRM qua proxy cong khai
   /api/map/route (khong can dang nhap). steps=true de lay buoc re cho
   chi dan bang giong noi; mac dinh proxy tat steps (web khong doi). */
export async function getRoutes(
  from: GeoPoint,
  to: GeoPoint,
  profile: "driving" | "foot" = "driving",
  withSteps = true,
): Promise<Omit<RouteResult, "crossed" | "isBest">[]> {
  const params = new URLSearchParams({
    profile,
    fromLng: String(from.lng),
    fromLat: String(from.lat),
    toLng: String(to.lng),
    toLat: String(to.lat),
  });
  if (withSteps) params.set("steps", "1");
  let response: Response;
  try {
    response = await fetch(`${baseURL}/api/map/route?${params.toString()}`, {
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("Không lấy được đường đi. Kiểm tra mạng rồi thử lại.");
  }
  if (!response.ok) throw new Error("Không lấy được đường đi, thử lại sau.");
  const data: unknown = await response.json().catch(() => null);
  const routes = (data as { routes?: unknown } | null)?.routes;
  if (!Array.isArray(routes) || routes.length === 0) throw new Error("Không tìm thấy đường đi.");
  return (
    routes as {
      geometry?: { coordinates?: [number, number][] };
      distance?: number;
      duration?: number;
      legs?: { steps?: OsrmStep[] }[];
    }[]
  ).map((r) => ({
    geometry: (r.geometry?.coordinates ?? []).map(([lng, lat]) => [lat, lng] as [number, number]),
    distanceM: r.distance ?? 0,
    durationS: r.duration ?? 0,
    steps: buildSteps(r.legs),
  }));
}

/* Tim duong tranh ngap: lay cac tuyen tu OSRM roi xep hang theo diem
   ngap dang hoat dong. Tra ve cac tuyen da xep hang (tuyen dau la tot
   nhat); nem loi tieng Viet khi khong lay duoc tuyen. */
export async function findBestRoute(
  from: GeoPoint,
  to: GeoPoint,
  reports: FloodPointLike[],
  profile: "driving" | "foot" = "driving",
): Promise<RouteResult[]> {
  const routes = await getRoutes(from, to, profile, true);
  if (routes.length === 0) throw new Error("Không tìm thấy đường đi.");
  return rankRoutes(routes, reports);
}
