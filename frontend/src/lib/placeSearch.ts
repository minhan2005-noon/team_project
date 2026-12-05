/* Tim dia diem chinh xac kieu Google Maps, dung Nominatim mien phi qua
   proxy server /api/geocode (khong key, khong goi truc tiep tu trinh
   duyet). Quy tac xep hang o day la quy tac CHUNG, khong gan theo vi du
   cu the: uu tien ten trung khop chinh xac, roi cap duong/dia danh, roi
   TP.HCM, roi do quan trong cua Nominatim. Moi goi y deu mang dia chi
   day du (duong + phuong + thanh pho) va toa do chinh xac cua chinh dia
   diem do — khong lay tam quan lam dai dien. */

export interface PlaceSuggestion {
  lat: number;
  lng: number;
  /** Ten ngan: "Đường Hậu Giang", "Chợ Bến Thành". */
  name: string;
  /** Dia chi day du: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam". */
  detail: string;
  displayName: string;
  suburb?: string;
  cityDistrict?: string;
  city?: string;
  /** Lop doi tuong Nominatim: "highway", "amenity", "boundary", ... */
  cls?: string;
  /** Loai chi tiet Nominatim: "secondary", "bus_stop", "marketplace", ... */
  type?: string;
  /** Thu hang dia danh Nominatim (cang nho cang lon: 4 quoc gia, 8 tinh,
      12 thanh pho, 16 quan/phuong, 26 duong, 30 nha). */
  placeRank?: number;
  importance?: number;
}

export interface NominatimRaw {
  lat: string;
  lon: string;
  display_name: string;
  importance?: number;
  /** Tim kiem tra ve "category" (khong phai "class") — vd "highway". */
  category?: string;
  class?: string;
  type?: string;
  place_rank?: number;
  address?: {
    road?: string;
    house_number?: string;
    aeroway?: string;
    amenity?: string;
    shop?: string;
    building?: string;
    leisure?: string;
    tourism?: string;
    office?: string;
    suburb?: string;
    city_district?: string;
    county?: string;
    district?: string;
    city?: string;
    town?: string;
    municipality?: string;
    state?: string;
    postcode?: string;
    country?: string;
  };
}

/** Bo dau tieng Viet de so sanh: "Hậu Giang" -> "hau giang", "Đinh" -> "dinh". */
export function normalizeVi(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function wholeWords(text: string): string[] {
  return text.split(" ").filter(Boolean);
}

/** Ten goi y tu ket qua Nominatim: uu tien ten dia diem (benh vien,
   cho, san bay, ...) kem duong neu co; neu chi la duong thi lay ten
   duong; neu chi co so nha + duong thi lay ca 2 de chinh xac den so
   nha. Khong lay ten duong lam ten khi dia diem da co ten rieng —
   san bay khong the goi la "Hem 52 Huynh Van Nghe". */
export function placeName(raw: NominatimRaw): string {
  const a = raw.address ?? {};
  const road = a.road ? (a.house_number ? `${a.house_number} ${a.road}` : a.road) : "";
  const poi = a.aeroway ?? a.amenity ?? a.shop ?? a.building ?? a.leisure ?? a.tourism ?? a.office ?? "";
  if (road && poi) return `${poi}, ${road}`;
  if (road) return road;
  if (poi) return poi;
  return raw.display_name.split(",")[0].trim();
}

export function formatPlace(raw: NominatimRaw): PlaceSuggestion {
  const a = raw.address ?? {};
  return {
    lat: Number(raw.lat),
    lng: Number(raw.lon),
    name: placeName(raw),
    detail: raw.display_name,
    displayName: raw.display_name,
    suburb: a.suburb,
    cityDistrict: a.city_district ?? a.county ?? a.district,
    city: a.city ?? a.town ?? a.municipality,
    cls: raw.category ?? raw.class,
    type: raw.type,
    placeRank: raw.place_rank,
    importance: raw.importance,
  };
}

/** Ten duong bo tien to chung ("Đường Hậu Giang" -> "hậu giang") de
    "Hậu Giang" khop chinh xac ca 2 cach goi — "Đường" chi la tien to
    chung, khong phai ten rieng cua duong. */
export function nameCore(nameNorm: string): string {
  return nameNorm.replace(/^(duong|pho) /, "");
}

/** Khoang cach (km) — dung lam diem cong nhe khi 2 ket qua hoa nhau:
    uu tien cho gan tam ban do dang xem (giong Google Maps thien vi
    vung dang hien). */
function distKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

/** Diem xep hang cho 1 ung vien (cao hon = dung hon). Quy tac chung:
   ten trung khop chinh xac > ten chua dung cum tu go > cap duong/dia
   danh > trong TP.HCM > do quan trong cua Nominatim. Ran gioi
   hanh chinh (tinh/thanh pho) va song suoi bi tru diem vi nguoi dung
   tim duong/dia diem cu the chu khong tim vung lon. `ref` la tam ban
   do dang xem (neu co): chi cong toi da 10 diem, giam dan trong 25 km,
   de pha the hoa giua 2 duong trung ten o 2 noi (vd Dinh Bo Linh o
   Binh Thanh thang Dinh Bo Linh o Thu Dau Mot). */
export function scorePlace(
  queryNorm: string,
  cand: PlaceSuggestion,
  ref?: { lat: number; lng: number } | null,
): number {
  if (!queryNorm) return 0;
  const nameNorm = normalizeVi(cand.name);
  const nameCoreNorm = nameCore(nameNorm);
  const detailNorm = normalizeVi(cand.detail);
  const qWords = wholeWords(queryNorm);
  let score = 0;

  const exact = nameNorm === queryNorm || nameCoreNorm === queryNorm;
  if (exact) score += 100;
  else if (
    nameNorm.startsWith(queryNorm + " ") ||
    nameNorm.includes(" " + queryNorm + " ") ||
    nameNorm.endsWith(" " + queryNorm) ||
    nameCoreNorm.startsWith(queryNorm + " ") ||
    nameCoreNorm.includes(" " + queryNorm + " ") ||
    nameCoreNorm.endsWith(" " + queryNorm)
  ) {
    score += 70;
  } else if (qWords.length > 0 && qWords.every((w) => wholeWords(nameCoreNorm).includes(w))) {
    score += 60;
  } else if (qWords.length > 0 && qWords.every((w) => nameCoreNorm.includes(w))) {
    score += 40;
  } else if (detailNorm.includes(queryNorm)) {
    score += 15;
  }

  /* Go dung ten 1 vung lon (thanh pho/tinh/quan) thi nguoi dung muon
     chinh vung do, khong phai duong cung ten: "Hà Nội" phai ra thanh
     pho Ha Noi truoc duong Ha Noi o Hoc Mon. place_rank cang nho thi
     vung cang lon (4 quoc gia, 8 tinh, 12 thanh pho, 16 quan/phuong).
     Chi ap dung khi ten trung khop chinh xac — "Tỉnh Hậu Giang" khong
     phai ten chinh xac cua "Hậu Giang" nen tinh van xep sau duong. */
  if (exact && cand.placeRank !== undefined && cand.placeRank <= 16) score += 60;

  /* Duong that (highway) duoc uu tien khi tim duong; nhung tram xe buyt
     hay bien bao cung mang lop highway ma khong phai la duong — khong
     cho chung diem duong de khoi thang dia diem that trung ten. Trong
     cac doan duong trung ten, duong lon (primary/secondary) thang
     duong nho (tertiary) — vi du "Hậu Giang" o Quan 6 thang duong
     cung ten o noi khac. */
  if (cand.cls === "highway") {
    if (cand.type === "bus_stop") score += 0;
    else {
      score += 25;
      if (cand.type === "primary" || cand.type === "trunk") score += 15;
      else if (cand.type === "secondary") score += 12;
      else if (cand.type === "tertiary") score += 5;
    }
  } else if (cand.cls === "amenity" || cand.cls === "shop" || cand.cls === "tourism" || cand.cls === "building" || cand.cls === "aeroway" || cand.cls === "leisure" || cand.cls === "office") score += 20;
  /* Vung lon chi bi tru diem khi ten KHONG trung khop chinh xac (tim
     duong "Hậu Giang" thi tinh hau giang xep sau). Go dung ten vung do
     thi khong tru — nguoi dung dang tim chinh no. */
  else if (cand.cls === "place") score += exact ? 0 : -20;
  else if (cand.cls === "boundary") score += exact ? 0 : -25;
  else if (cand.cls === "natural" || cand.cls === "waterway") score += exact ? 0 : -30;

  if (detailNorm.includes("ho chi minh")) score += 20;
  if (cand.importance) score += cand.importance * 10;
  if (ref) {
    const d = distKm(ref.lat, ref.lng, cand.lat, cand.lng);
    if (d < 25) score += 10 * (1 - d / 25);
  }
  return score;
}

function dedupeKey(cand: PlaceSuggestion): string {
  return [cand.name, cand.suburb ?? "", cand.cityDistrict ?? "", cand.city ?? ""]
    .map((s) => normalizeVi(s))
    .join("|");
}

/** Loai bo cac doan trung cua cung 1 duong (Nominatim tra 1 duong thanh
   nhieu doan), xep hang theo scorePlace, tra toi da 5 goi y. `ref` la
   tam ban do dang xem de pha the hoa giua cac duong trung ten. */
export function rankPlaces(
  query: string,
  candidates: PlaceSuggestion[],
  ref?: { lat: number; lng: number } | null,
): PlaceSuggestion[] {
  const qNorm = normalizeVi(query);
  const best = new Map<string, { cand: PlaceSuggestion; score: number }>();
  for (const cand of candidates) {
    if (!Number.isFinite(cand.lat) || !Number.isFinite(cand.lng)) continue;
    const score = scorePlace(qNorm, cand, ref);
    const key = dedupeKey(cand);
    const prev = best.get(key);
    if (!prev || score > prev.score) best.set(key, { cand, score });
  }
  return [...best.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, 5)
    .map((x) => x.cand);
}

/** Goi proxy server /api/geocode (khong can dang nhap). Tra ve toi da 5
   goi y da xep hang. Nem loi khi server bao loi de giao dien hien thong
   bao dung. `center` la tam ban do dang xem (neu co) — server dung de
   pha the hoa giua cac duong trung ten; khong co cung duoc. */
export async function searchPlaces(
  query: string,
  center?: { lat: number; lng: number } | null,
  signal?: AbortSignal,
): Promise<PlaceSuggestion[]> {
  const params = new URLSearchParams({ q: query });
  if (center) {
    params.set("lat", String(center.lat));
    params.set("lng", String(center.lng));
  }
  const res = await fetch("/api/geocode?" + params.toString(), {
    signal: signal ?? AbortSignal.timeout(12_000),
  });
  if (!res.ok) throw new Error("Chưa tra được địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
  const data: PlaceSuggestion[] = await res.json();
  return data;
}
