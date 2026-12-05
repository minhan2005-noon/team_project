import { authClient, baseURL } from "./auth";

export type Verdict = "DUNG" | "SAI";
export type Report = {
  id: string; latitude: number; longitude: number; address: string;
  waterLevelCm: number; description?: string | null; createdAt: string;
  authorName: string; confirmCount: number; disputeCount: number;
  isOwner: boolean; myVerdict: Verdict | null; trustScore: number;
  status?: "ACTIVE" | "RESOLVED" | "PENDING" | "REJECTED";
  /* Xac nhan tai cho (05/12/2026): chi dem so luong, khong bao gio tra
     ve IP hay toa do nguoi xac nhan. */
  onsiteConfirmCount: number; onsiteClearedCount: number;
  /* Du bao rut nuoc (05/12/2026): so gio uoc luong den khi diem rut
     nuoc, tinh tu lich su rut nuoc that. null = chua du lich su de
     uoc luong — giao dien khong hien gi. */
  estimatedClearInHours?: number | null;
};
// Xac nhan tai cho (05/12/2026): CONFIRM = "dung, dang ngap o day",
// CLEARED = "da rut roi". An danh, can dung gan diem (<= 200 m).
export type OnsiteVerdict = "CONFIRM" | "CLEARED";

/* Vung hay ngap (05/12/2026): vung gom tu it nhat 3 bao cao da duyet
   trong vong 300 m — chi tu bao cao that, khong bia. */
export type FloodZone = {
  centerLat: number; centerLng: number; radiusM: number;
  count: number; lastAt: string; streets: string[];
};

/* Ngay kieu Viet Nam (VD: 3/12/2026) cho "lan ngap gan nhat" cua vung. */
export function formatZoneDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("vi-VN", { day: "numeric", month: "numeric", year: "numeric" });
}

/* Dong hien thi cua 1 vung hay ngap (khong gom tieu de — tieu de nam
   rieng tren the): ngay ngap gan nhat + ten duong (neu co) + dong giai
   thich day la vung TUNG ngap, khong phai dang ngap luc nay. */
export function zoneLines(zone: FloodZone): string[] {
  const lines = [`Lần gần nhất: ${formatZoneDate(zone.lastAt)}`];
  if (zone.streets.length > 0) lines.push(`Đường: ${zone.streets.join(", ")}`);
  lines.push("Vùng từng ngập nhiều lần, không phải đang ngập lúc này.");
  return lines;
}

export type ReportInput = {
  latitude: number; longitude: number; address: string; waterLevelCm: number;
  description?: string; photoData?: string;
};

export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const cookie = await authClient.getCookie();
  const response = await fetch(`${baseURL}${path}`, {
    method, credentials: "omit",
    headers: { Cookie: cookie, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(response.status === 401 ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : data.error || "Yêu cầu chưa thành công. Vui lòng thử lại.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export async function getReports(): Promise<Report[]> {
  const reports: Report[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "250" });
    if (cursor) params.set("cursor", cursor);
    const page: { reports: Report[]; nextCursor: string | null } = await request(`/api/reports?${params}`);
    reports.push(...page.reports);
    cursor = page.nextCursor;
  } while (cursor);
  return reports;
}

/* Vung hay ngap (05/12/2026): xem cong khai, khong can dang nhap. */
export async function getFloodZones(): Promise<FloodZone[]> {
  const { zones } = await request<{ zones: FloodZone[] }>("/api/flood-zones");
  return zones;
}

/* Xac nhan tai cho (05/12/2026): an danh, khong can dang nhap; server
   tu kiem tra khoang cach (<= 200 m) truoc khi ghi nhan. */
export async function postOnsiteConfirm(
  reportId: string,
  verdict: OnsiteVerdict,
  latitude: number,
  longitude: number,
): Promise<{ report: Report }> {
  return request(`/api/reports/${reportId}/onsite-confirm`, "POST", { verdict, latitude, longitude });
}

/* Ban tin ngap buoi sang bang AI (05/12/2026, muc 5/10 — muc cuoi):
   the o dau moi sang, tom tat tu bao cao that + du bao mua. Khong co
   bao cao thi van hien the voi du bao mua + dong "chua co bao cao
   ngap nao" — khong giau the di. */
export type DigestDistrict = { name: string; count: number; maxLevelCm: number };
export type Digest = {
  date: string; summary: string; districts: DigestDistrict[];
  worstStreet: string | null; worstLevelCm: number | null;
  rainOutlook: string; generatedAt: string; ai: boolean;
};

export async function getDigest(): Promise<Digest> {
  const { digest } = await request<{ digest: Digest }>("/api/digest");
  return digest;
}

/* Du bao rut nuoc (05/12/2026): dong hien thi uoc luong thoi gian rut
   nuoc. Tra ve null khi khong co uoc luong — giao dien khong hien gi,
   khong hien chu "chua ro". */
export function drainEstimateLine(hours: number | null | undefined): string | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours <= 0) return null;
  return `Dự kiến rút trong ~${hours.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} giờ (ước lượng)`;
}

/* Dong hien thi so luot xac nhan tai cho (chi dem so luong). Tra ve mang
   rong khi chua co ai xac nhan — giao dien khong hien gi. */
export function onsiteCountLines(
  report: Pick<Report, "onsiteConfirmCount" | "onsiteClearedCount">,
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
