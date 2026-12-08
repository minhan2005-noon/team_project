/* Tổng hợp số liệu cho báo cáo tuần (PDF) của quản trị viên.
   Chỉ tính toán trên dữ liệu thật đã có — không bịa số liệu.
   Kỳ báo cáo: 7 ngày qua tính từ lúc xuất. */

/* Một báo cáo lấy từ DB: chỉ cần các trường phục vụ báo cáo tuần. */
export interface WeeklyReportInput {
  id: string;
  address: string;
  waterLevelCm: number;
  status: string;
  createdAt: Date | string;
}

export interface WardStat {
  name: string;
  count: number;
  maxCm: number;
}

export interface StreetStat {
  name: string;
  count: number;
  maxCm: number;
}

export interface TopPoint {
  address: string;
  waterLevelCm: number;
  createdAt: string;
  status: string;
}

export interface WeeklyReportData {
  from: string;
  to: string;
  total: number;
  approved: number;
  resolved: number;
  pending: number;
  rejected: number;
  topWards: WardStat[];
  topStreets: StreetStat[];
  topPoints: TopPoint[];
}

export const WEEKLY_TOP_WARDS = 5;
export const WEEKLY_TOP_STREETS = 5;
export const WEEKLY_TOP_POINTS = 10;

/* Địa chỉ nào là tọa độ thô (VD "10.93108, 106.54747") thì không có
   tên đường/phường — gom vào "Chưa rõ". */
const COORDS_RE = /^-?\d+\.\d+\s*,\s*-?\d+\.\d+$/;

function isCoordsAddress(address: string): boolean {
  return COORDS_RE.test(address.trim());
}

/* Lấy tên quận từ địa chỉ (cùng luật với AdminPanel).
   Không rõ quận thì gom vào "Khu vực khác". */
export function districtOf(address: string): string {
  const names = ["Bình Thạnh", "Tân Bình", "Gò Vấp", "Phú Nhuận", "Thủ Đức", "Bình Tân", "Tân Phú"];
  for (const n of names) {
    if (address.includes(n)) return n;
  }
  const qi = address.indexOf("Quận ");
  if (qi >= 0) {
    const num = address
      .slice(qi + 5)
      .trim()
      .split(" ")[0]
      .replace(/[^0-9]/g, "");
    if (num !== "") return "Quận " + num;
  }
  return "Khu vực khác";
}

/* Lấy tên phường từ địa chỉ (VD "Phường Bình Tây", "Phường 11").
   Không có phường thì lấy quận, để bảng xếp hạng vẫn gom được. */
export function wardOf(address: string): string {
  if (isCoordsAddress(address)) return "Chưa rõ khu vực";
  const m = address.match(/Phường\s+([^,\n]+)/i);
  if (m) return "Phường " + m[1].trim();
  return districtOf(address);
}

/* Lấy tên đường từ địa chỉ: bỏ số nhà đầu địa chỉ
   (VD "227 Đinh Bộ Lĩnh" -> "Đinh Bộ Lĩnh", "12/3 Hậu Giang" ->
   "Hậu Giang") và bỏ tiền tố "Đường"/"Phố". */
export function streetOf(address: string): string {
  if (isCoordsAddress(address)) return "Chưa rõ đường";
  const first = address.split(",")[0].trim();
  const noNumber = first.replace(/^(\d+\s*\/\s*)?\d+[A-Za-z]?\s+/, "");
  const noPrefix = noNumber.replace(/^(Đường|Phố|Hẻm)\s+/i, "");
  return noPrefix === "" ? "Chưa rõ đường" : noPrefix;
}

/* Nhãn trạng thái hiển thị trong PDF. */
export function statusLabel(status: string): string {
  switch (status) {
    case "ACTIVE":
      return "Đã duyệt";
    case "RESOLVED":
      return "Đã rút";
    case "PENDING":
      return "Chờ duyệt";
    case "REJECTED":
      return "Từ chối";
    default:
      return status;
  }
}

const VIETNAM_TZ = "Asia/Ho_Chi_Minh";

/* Ngày giờ Việt Nam, VD "08/12/2026 13:29". */
export function formatVnDateTime(value: Date | string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VIETNAM_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date(value));
}

/* Ngày Việt Nam, VD "08/12/2026". */
export function formatVnDate(value: Date | string): string {
  return new Intl.DateTimeFormat("vi-VN", {
    timeZone: VIETNAM_TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(value));
}

/* Ngày dạng yyyy-mm-dd theo giờ Việt Nam, dùng đặt tên file. */
export function formatVnDateStamp(value: Date | string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: VIETNAM_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(value));
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function buildWeeklyReport(
  reports: WeeklyReportInput[],
  from: Date,
  to: Date,
): WeeklyReportData {
  let approved = 0;
  let resolved = 0;
  let pending = 0;
  let rejected = 0;
  const wards = new Map<string, WardStat>();
  const streets = new Map<string, StreetStat>();

  for (const r of reports) {
    if (r.status === "ACTIVE") approved += 1;
    else if (r.status === "RESOLVED") resolved += 1;
    else if (r.status === "PENDING") pending += 1;
    else if (r.status === "REJECTED") rejected += 1;

    const ward = wardOf(r.address);
    const w = wards.get(ward);
    if (w) {
      w.count += 1;
      w.maxCm = Math.max(w.maxCm, r.waterLevelCm);
    } else {
      wards.set(ward, { name: ward, count: 1, maxCm: r.waterLevelCm });
    }

    const street = streetOf(r.address);
    if (street !== "Chưa rõ đường") {
      const s = streets.get(street);
      if (s) {
        s.count += 1;
        s.maxCm = Math.max(s.maxCm, r.waterLevelCm);
      } else {
        streets.set(street, { name: street, count: 1, maxCm: r.waterLevelCm });
      }
    }
  }

  const topPoints: TopPoint[] = [...reports]
    .sort(
      (a, b) =>
        b.waterLevelCm - a.waterLevelCm ||
        +new Date(b.createdAt) - +new Date(a.createdAt),
    )
    .slice(0, WEEKLY_TOP_POINTS)
    .map((r) => ({
      address: r.address,
      waterLevelCm: r.waterLevelCm,
      createdAt: new Date(r.createdAt).toISOString(),
      status: r.status,
    }));

  return {
    from: from.toISOString(),
    to: to.toISOString(),
    total: reports.length,
    approved,
    resolved,
    pending,
    rejected,
    topWards: [...wards.values()]
      .sort((a, b) => b.count - a.count || b.maxCm - a.maxCm)
      .slice(0, WEEKLY_TOP_WARDS),
    topStreets: [...streets.values()]
      .sort((a, b) => b.maxCm - a.maxCm || b.count - a.count)
      .slice(0, WEEKLY_TOP_STREETS),
    topPoints,
  };
}
