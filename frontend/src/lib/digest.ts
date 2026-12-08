import { HCMC_DISTRICTS, type RainForecast } from "./rainForecast";
import { displayAddress } from "./flood";
import type { FloodReport } from "./types";

/* Ban tin ngap buoi sang bang AI (05/12/2026, muc 5/10 — muc cuoi):
   moi sang 7h, app hien the "Ban tin ngap hom nay": quan nao dang
   ngap, duong nao nang nhat, mua hom nay ra sao — AI (Groq, giong
   chatbot) tom tat tu DU LIEU THAT: bao cao dang ngap trong DB +
   du bao mua Open-Meteo. Khong co bao cao thi noi thang la chua co
   bao cao ngap nao + du bao mua — khong bao gio bia duong hay muc
   nuoc. Mọi so trong ban tin deu truy duoc ve 1 bao cao that hoac
   du bao Open-Meteo. */

export interface DigestDistrict {
  name: string;
  count: number;
  maxLevelCm: number;
}

export interface DigestSummary {
  /* Chi dem bao cao tao dung ngay ban tin (gio Viet Nam) la "hom nay".
     Bao cao cu hon van dang ngap dem rieng o olderActive de ban tin noi
     thang la "van chua rut" — khong gan nhan "hom nay" cho chung (loi
     08/12/2026: ban tin 08/12 noi diem 15 cm bao "hom nay" trong khi
     diem do tao ngay 05/12, con diem tao dung 08/12 la 80 cm). */
  totalActive: number;
  olderActive: number;
  districts: DigestDistrict[];
  worstStreet: string | null;
  worstLevelCm: number | null;
  newestAt: string | null;
}

export interface Digest {
  date: string;
  summary: string;
  districts: DigestDistrict[];
  worstStreet: string | null;
  worstLevelCm: number | null;
  rainOutlook: string;
  generatedAt: string;
  ai: boolean;
}

export type DigestReportInput = Pick<
  FloodReport,
  "address" | "waterLevelCm" | "createdAt" | "latitude" | "longitude"
>;

/* Ngay "hom nay" theo gio Viet Nam (Asia/Ho_Chi_Minh), dang YYYY-MM-DD
   — dung lam khoa cache ban tin trong ngay. */
export function digestDateKey(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

/* "2026-12-05" -> "Thứ Bảy, ngày 5/12/2026". Tinh thu bang UTC de
   khong lech mui gio. */
export function formatDigestDate(dateKey: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return dateKey;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const weekdays = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
  const weekday = weekdays[new Date(Date.UTC(year, month - 1, day)).getUTCDay()];
  return `${weekday}, ngày ${day}/${month}/${year}`;
}

/* Bo dau tieng Viet de so ten quan trong dia chi tu do (nguoi dan go
   "Quan 6", "QUẬN 6", "quan 6" deu nhan). */
function normVn(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

/* Ten quan huyen TP.HCM de nhan trong dia chi: 12 quan trong
   HCMC_DISTRICTS + Thu Duc + 5 huyen ngoai thanh. */
const KNOWN_DISTRICTS: string[] = [
  ...HCMC_DISTRICTS.map((d) => d.name),
  "Thủ Đức",
  "Bình Chánh",
  "Hóc Môn",
  "Củ Chi",
  "Nhà Bè",
  "Cần Giờ",
];

/* Quan cua 1 dia chi: khop ten quan dai nhat truoc (de "Bình Thạnh"
   thang truoc "Bình" neu co), roi den viet tat "Q6" (nguoi dan hay
   go "hau giang Q6"). Khong nhan duoc thi null — gom vao "Chưa rõ
   quận", khong doan mo. */
export function districtOf(address: string): string | null {
  const text = normVn(address);
  const byLength = [...KNOWN_DISTRICTS].sort((a, b) => normVn(b).length - normVn(a).length);
  for (const name of byLength) {
    if (text.includes(normVn(name))) return name;
  }
  const short = /\bq\s?(\d{1,2})\b/.exec(text);
  if (short) {
    const n = Number(short[1]);
    if (n >= 1 && n <= 12) return `Quận ${n}`;
  }
  return null;
}

/* Gom bao cao dang ngap thanh so lieu cho ban tin: tong so diem, gom
   theo quan (so diem + muc nang nhat), duong nang nhat, bao cao moi
   nhat. Chi dem bao cao tao dung ngay dateKey (gio Viet Nam) — bao
   cao cu hon van dang ngap chi dem o olderActive, khong tinh vao
   "hom nay". Chi dem, khong them so — moi con so deu tu bao cao that. */
export function summarizeDigestReports(reports: DigestReportInput[], dateKey: string): DigestSummary {
  const byDistrict = new Map<string, { count: number; maxLevelCm: number }>();
  let worstStreet: string | null = null;
  let worstLevelCm: number | null = null;
  let newestAt: string | null = null;
  let olderActive = 0;
  for (const r of reports) {
    if (digestDateKey(new Date(r.createdAt)) !== dateKey) {
      olderActive += 1;
      continue;
    }
    const district = districtOf(r.address) ?? "Chưa rõ quận";
    const slot = byDistrict.get(district) ?? { count: 0, maxLevelCm: 0 };
    slot.count += 1;
    slot.maxLevelCm = Math.max(slot.maxLevelCm, r.waterLevelCm);
    byDistrict.set(district, slot);
    if (worstLevelCm === null || r.waterLevelCm > worstLevelCm) {
      worstLevelCm = r.waterLevelCm;
      worstStreet = displayAddress(r);
    }
    if (!newestAt || r.createdAt > newestAt) newestAt = r.createdAt;
  }
  const districts: DigestDistrict[] = [...byDistrict.entries()]
    .map(([name, v]) => ({ name, count: v.count, maxLevelCm: v.maxLevelCm }))
    .sort((a, b) => b.count - a.count || b.maxLevelCm - a.maxLevelCm);
  return { totalActive: districts.reduce((sum, d) => sum + d.count, 0), olderActive, districts, worstStreet, worstLevelCm, newestAt };
}

/* Du bao mua hom nay thanh 1 cau tieng Viet tu du lieu Open-Meteo
   (6 gio toi): tong luong mua + kha nang cao nhat. Khong co du lieu
   thi noi thang la chua tai duoc. */
export function rainOutlook(forecast: RainForecast | null): string {
  if (!forecast || forecast.hours.length === 0) return "Chưa tải được dự báo mưa hôm nay.";
  const probs = forecast.hours
    .map((h) => h.probability)
    .filter((p): p is number => typeof p === "number");
  const maxProb = probs.length > 0 ? Math.max(...probs) : null;
  const totalMm = forecast.hours.reduce((sum, h) => sum + (h.precipitationMm ?? 0), 0);
  const totalText = totalMm.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (totalMm <= 0 && (maxProb === null || maxProb < 30)) {
    return `Hôm nay ít mưa${maxProb === null ? "" : `, khả năng mưa cao nhất ${maxProb}%`}.`;
  }
  return (
    `Hôm nay có thể mưa, tổng lượng mưa khoảng ${totalText} mm trong 6 giờ tới` +
    `${maxProb === null ? "." : `, khả năng cao nhất ${maxProb}%.`}`
  );
}

/* Ban tin mau khi khong co AI (Groq loi / chua co key): viet thang
   tu so lieu that, 2–4 cau, khong them chu nao ngoai so lieu. Khi
   khong tai duoc danh sach bao cao thi noi thang la chua tai duoc —
   khong viet "chua co bao cao" de khoi nham la duong kho rao. */
export function buildDigestFallback(
  summary: DigestSummary,
  rainText: string,
  reportsOk = true,
): string {
  if (!reportsOk) return `Chưa tải được danh sách báo cáo ngập lúc này. ${rainText}`;
  if (summary.totalActive === 0) {
    const older =
      summary.olderActive > 0 ? ` Vẫn còn ${summary.olderActive} điểm ngập từ hôm trước chưa rút.` : "";
    return `Hôm nay chưa có báo cáo ngập mới nào.${older} ${rainText}`;
  }
  const lines: string[] = [`Hôm nay có ${summary.totalActive} điểm ngập mới được báo.`];
  if (summary.worstStreet && summary.worstLevelCm !== null) {
    lines.push(`Ngập nặng nhất ở ${summary.worstStreet} (${summary.worstLevelCm} cm).`);
  }
  const top = summary.districts[0];
  if (top && top.count >= 2) lines.push(`${top.name} có nhiều điểm ngập nhất (${top.count} điểm).`);
  if (summary.olderActive > 0) lines.push(`Vẫn còn ${summary.olderActive} điểm ngập từ hôm trước chưa rút.`);
  lines.push(rainText);
  return lines.join(" ");
}

/* Prompt cho Groq: liet ke dung du lieu that de AI tom tat — AI chi
   duoc dung nhung gi liet ke o day, khong them duong/quan/muc nuoc. */
export function buildDigestPrompt(summary: DigestSummary, rainText: string): string {
  const parts: string[] = [
    "Dữ liệu ngập thật hôm nay (chỉ dùng những dữ liệu này, không bịa thêm địa điểm hay số liệu):",
    `- Số điểm ngập mới báo hôm nay: ${summary.totalActive}.`,
  ];
  if (summary.worstStreet && summary.worstLevelCm !== null) {
    parts.push(`- Ngập nặng nhất: ${summary.worstStreet} (${summary.worstLevelCm} cm).`);
  }
  if (summary.districts.length > 0) {
    parts.push(
      "- Theo quận: " +
        summary.districts
          .map((d) => `${d.name}: ${d.count} điểm (nặng nhất ${d.maxLevelCm} cm)`)
          .join("; ") +
        ".",
    );
  }
  if (summary.olderActive > 0) {
    parts.push(`- Vẫn còn ${summary.olderActive} điểm ngập từ hôm trước chưa rút (không phải báo hôm nay).`);
  }
  parts.push(`- Dự báo mưa: ${rainText}`);
  parts.push(
    "Viết bản tin ngắn 2–4 câu bằng tiếng Việt, giọng bình thường như nói với người đi đường, bắt đầu bằng \"Hôm nay\". Không thêm số liệu ngoài dữ liệu trên.",
  );
  return parts.join("\n");
}

/* Lam sach cau tra loi cua AI: cat khoang trang thua, gioi han 600
   ky tu (ban tin ngan, doc 1 hoi la het). Rong thi tra null de dung
   ban mau viet tu so lieu. */
export function cleanDigestText(text: string): string | null {
  const cleaned = text.replace(/\s+/g, " ").trim().slice(0, 600).trim();
  return cleaned ? cleaned : null;
}
