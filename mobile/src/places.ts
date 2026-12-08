import { baseURL } from "./auth";

/* Tim dia diem tren app (08/12/2026, nhanh feature/app-tim-duong-chi-duong):
   goi tuyen cong khai /api/geocode cua Next.js (khong can dang nhap) —
   cung tuyen web dang dung, server da xep hang san (ten trung khop +
   duong/dia danh o TP.HCM len dau), tra toi da 5 goi y. App khong goi
   Nominatim truc tiep. */

export type PlaceSuggestion = {
  lat: number;
  lng: number;
  /** Ten ngan: "Đường Hậu Giang", "Chợ Bến Thành". */
  name: string;
  /** Dia chi day du: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam". */
  detail: string;
  displayName: string;
};

export type PlacePoint = {
  lat: number;
  lng: number;
  /** Ten hien tren o nhap (ten ngan cua goi y, hoac "Vị trí của tôi"). */
  label: string;
  /** Dia chi day du de hien duoi ten, neu co. */
  detail?: string;
};

/** Goi y tra ve co du toa do + ten de hien khong. */
export function isUsableSuggestion(s: PlaceSuggestion): boolean {
  return (
    Number.isFinite(s.lat) &&
    Number.isFinite(s.lng) &&
    Math.abs(s.lat) <= 90 &&
    Math.abs(s.lng) <= 180 &&
    typeof s.name === "string" &&
    s.name.trim().length > 0
  );
}

/** Chuyen 1 goi y thanh diem dung duoc cho tim duong / dinh tam ban do. */
export function suggestionToPoint(s: PlaceSuggestion): PlacePoint {
  return { lat: s.lat, lng: s.lng, label: s.name, detail: s.detail || s.displayName };
}

/* Tim dia diem: chuoi < 3 ky tu thi tra mang rong ngay (server cung
   tu choi < 3 ky tu), khong goi mang. `center` la tam ban do dang xem
   (neu co) de pha the hoa giua cac duong trung ten. Nem loi tieng Viet
   de giao dien hien thang cho nguoi dung. */
export async function searchPlaces(
  query: string,
  center?: { lat: number; lng: number } | null,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const q = query.trim();
  if (q.length < 3) return [];
  const params = new URLSearchParams({ q });
  if (center) {
    params.set("lat", String(center.lat));
    params.set("lng", String(center.lng));
  }
  let response: Response;
  try {
    response = await fetch(`${baseURL}/api/geocode?${params.toString()}`, {
      signal: signal ?? AbortSignal.timeout(12_000),
    });
  } catch {
    throw new Error("Chưa tra được địa chỉ. Kiểm tra mạng rồi thử lại.");
  }
  if (!response.ok) {
    throw new Error("Chưa tra được địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!Array.isArray(data)) return [];
  return (data as PlaceSuggestion[]).filter(isUsableSuggestion).slice(0, 5);
}
