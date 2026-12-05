import { haversineM } from "./services.js";

// Du bao rut nuoc (05/12/2026): uoc luong "bao lau thi di duoc" cho
// tung diem ngap dang hoat dong, chi tu LICH SU RUT NUOC THAT da luu
// trong DB (thoi gian tu luc tao bao cao den luc danh dau RESOLVED).
//  - Chi hien uoc luong khi co du lich su: tu 3 bao cao da rut GAN DO
//    (trong 1 km) tro len thi dung trung vi cua chung; neu khong du
//    thi dung trung vi cua TOAN BO bao cao da rut neu co tu 5 tro len.
//  - Chua du lich su thi KHONG hien gi (null) — tuyet doi khong bia
//    so, khong co "thoi gian rut trung binh" cung san nao.
//  - Nguong 1 km / 3 bao / 5 bao la lua chon thiet ke, khong phai so do.
//  - Buoc sau co the dieu chinh theo mua sap toi (du bao mua Open-Meteo
//    da dung cho admin); ban dau chi dung lich su rut nuoc.
export const DRAIN_NEARBY_RADIUS_M = 1000;
export const DRAIN_NEARBY_MIN = 3;
export const DRAIN_CITY_MIN = 5;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return null;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

// Thoi gian rut cua 1 bao cao da xong (gio), null neu du lieu khong
// hop le (thieu ngay, rut truoc khi tao, rut trong 0 gio).
function drainHoursOf(row) {
  if (!row || !Number.isFinite(row.latitude) || !Number.isFinite(row.longitude)) return null;
  const createdMs = new Date(row.createdAt).getTime();
  const resolvedMs = new Date(row.resolvedAt).getTime();
  if (!Number.isFinite(createdMs) || !Number.isFinite(resolvedMs)) return null;
  const hours = (resolvedMs - createdMs) / 3600000;
  return Number.isFinite(hours) && hours > 0 ? hours : null;
}

// Uoc luong thuan (khong can DB): tra ve so gio (lam tron 0,5 gio)
// hoac null khi chua du lich su. Chi bao cao ACTIVE moi co uoc luong.
export function estimateDrainHours(report, resolved) {
  if (!report || report.status !== "ACTIVE") return null;
  if (!Number.isFinite(report.latitude) || !Number.isFinite(report.longitude)) return null;
  const history = (Array.isArray(resolved) ? resolved : [])
    .map((row) => ({ ...row, hours: drainHoursOf(row) }))
    .filter((row) => row.hours !== null);
  if (history.length === 0) return null;
  const nearby = history.filter((row) =>
    haversineM(report.latitude, report.longitude, row.latitude, row.longitude) <= DRAIN_NEARBY_RADIUS_M);
  let hours = null;
  if (nearby.length >= DRAIN_NEARBY_MIN) hours = median(nearby.map((row) => row.hours));
  else if (history.length >= DRAIN_CITY_MIN) hours = median(history.map((row) => row.hours));
  if (hours === null) return null;
  return Math.round(hours * 2) / 2;
}

// Doc lich su rut nuoc tu DB: tat ca bao cao RESOLVED co resolvedAt.
export async function listResolvedDrainHistory(db) {
  const { rows } = await db.query(
    `SELECT latitude, longitude, "createdAt", "resolvedAt"
       FROM flood_report
      WHERE status = 'RESOLVED' AND "resolvedAt" IS NOT NULL`,
  );
  return rows;
}

// Gan uoc luong vao tung bao cao (truong estimatedClearInHours: so
// gio hoac null). Khong doi cac truong khac; bao cao khong phai ACTIVE
// nhan null.
export async function attachDrainEstimates(db, reports) {
  if (!reports.length) return reports;
  const history = await listResolvedDrainHistory(db);
  return reports.map((report) => ({
    ...report,
    estimatedClearInHours: estimateDrainHours(report, history),
  }));
}
