/* Tim dia diem chinh xac kieu Google Maps, dung Nominatim mien phi qua
   proxy server /api/geocode (khong key, khong goi truc tiep tu trinh
   duyet). Quy tac xep hang o day la quy tac CHUNG, khong gan theo vi du
   cu the: uu tien ten trung khop chinh xac, roi cap duong/dia danh, roi
   TP.HCM, roi do quan trong cua Nominatim. Vung (tinh/thanh pho) ghi
   trong cau tim duoc tach ra cham rieng — ket qua that su o vung do
   len dau, ket qua o vung khac bi tru — va ten duong kieu ngay
   ("3/2") duoc mo rong thanh "3 Thang 2" truoc khi tim. Moi goi y deu
   mang dia chi day du (duong + phuong + thanh pho) va toa do chinh xac
   cua chinh dia diem do — khong lay tam quan lam dai dien. */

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

/** Ten tinh/thanh pho o Viet Nam (da chuan hoa, khong dau) + mot so
    thanh pho lon — dung de nhan ra "vung" nguoi dung ghi trong cau
    tim (vd "Ha Noi" trong "Duong Nguyen Trai, Ha Noi"). */
const KNOWN_REGIONS: string[] = [
  "an giang", "ba ria vung tau", "bac giang", "bac kan", "bac lieu", "bac ninh",
  "ben tre", "binh dinh", "binh duong", "binh phuoc", "binh thuan", "ca mau",
  "cao bang", "dak lak", "dak nong", "dien bien", "dong nai", "dong thap",
  "gia lai", "ha giang", "ha nam", "ha tinh", "hai duong", "hau giang",
  "hoa binh", "hung yen", "khanh hoa", "kien giang", "kon tum", "lai chau",
  "lam dong", "lang son", "lao cai", "long an", "nam dinh", "nghe an",
  "ninh binh", "ninh thuan", "phu tho", "phu yen", "quang binh", "quang nam",
  "quang ngai", "quang ninh", "quang tri", "soc trang", "son la", "tay ninh",
  "thai binh", "thai nguyen", "thanh hoa", "thua thien hue", "tien giang",
  "tra vinh", "tuyen quang", "vinh long", "vinh phuc", "yen bai",
  "ha noi", "hai phong", "da nang", "can tho", "ho chi minh",
  "nha trang", "da lat", "vung tau", "quy nhon", "buon ma thuot", "vinh",
  "ha long", "bien hoa", "thu dau mot", "my tho", "rach gia", "long xuyen",
  "pleiku", "phan thiet", "cam ranh", "tam ky", "hoi an", "dong hoi",
];

/** Ten goi khac cua vung, chuan hoa ve ten chinh. */
const REGION_ALIASES: Record<string, string> = {
  "sai gon": "ho chi minh",
  "tp hcm": "ho chi minh",
  "tp ho chi minh": "ho chi minh",
  tphcm: "ho chi minh",
  hue: "thua thien hue",
};

function canonicalRegion(name: string): string {
  return REGION_ALIASES[name] ?? name;
}

/** Khop cum tu nguyen ven theo tu (co dau cach 2 dau), tranh "hue"
    khop lan vao "phu hue" hay "ha" khop vao "thanh". */
function phraseIn(haystack: string, needle: string): boolean {
  if (!needle) return false;
  return (" " + haystack + " ").includes(" " + needle + " ");
}

/** Tach cau tim (da chuan hoa) thanh phan ten + phan vung (neu co):
    vung thuong nam cuoi cau ("Duong Nguyen Trai, Ha Noi" -> ten
    "duong nguyen trai", vung "ha noi"). Chi tach khi phan con lai
    van co ten cu the — "Duong Ha Noi" la ten duong, khong phai duong
    + vung, nen khong tach; cau chi co ten vung ("Ha Noi") thi phan
    ten rong va phan vung la chinh no. */
function splitQueryRegionDetailed(queryNorm: string): {
  namePart: string;
  regionHint: string | null;
  regionWords: number;
} {
  const phrases = [...KNOWN_REGIONS, ...Object.keys(REGION_ALIASES)].sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    if (queryNorm === phrase)
      return { namePart: "", regionHint: canonicalRegion(phrase), regionWords: phrase.split(" ").length };
    if (queryNorm.endsWith(" " + phrase)) {
      const rest = queryNorm.slice(0, queryNorm.length - phrase.length).trim();
      const generic = new Set(["duong", "pho", "hem", "dai", "lo", "quoc"]);
      if (rest !== "" && rest.split(" ").every((w) => generic.has(w))) continue;
      return { namePart: rest, regionHint: canonicalRegion(phrase), regionWords: phrase.split(" ").length };
    }
  }
  return { namePart: queryNorm, regionHint: null, regionWords: 0 };
}

export function splitQueryRegion(queryNorm: string): { namePart: string; regionHint: string | null } {
  const { namePart, regionHint } = splitQueryRegionDetailed(queryNorm);
  return { namePart, regionHint };
}

/** Doan hanh chinh cuoi cua dia chi (3 doan cuoi cua display_name,
    vd "Quan Thanh Xuan, Ha Noi, Viet Nam") — dung de biet ket qua
    that su o vung nao, thay vi doan ten dia diem ("Banh mi Ha Noi"). */
function regionTail(detail: string): string {
  return detail
    .split(",")
    .slice(-3)
    .map((s) => normalizeVi(s))
    .join(" ");
}

/** Mo rong ten duong kieu ngay ("3/2" -> "3 Thang 2", "30/4" ->
    "30 Thang 4") truoc khi gui cho Nominatim: nguoi dung go "duong
    3/2" nhung du lieu ban do ghi "duong 3 Thang 2" nen go nguyen van
    khong ra ket qua. Chi mo rong khi co tien to duong/pho/dai lo/hem
    dung truoc, hoac ca doan chi co "d1/d2" — so nha dang "51/2" khong
    duoc doi thanh "51 Thang 2". */
const DATE_STREET_PREFIX = /(đường|duong|phố|pho|đại lộ|dai lo|hẻm|hem)\s+(\d{1,2})\/(\d{1,2})(?=[\s,]|$)/gi;
export function expandDateStreets(query: string): string {
  let out = query.replace(DATE_STREET_PREFIX, "$1 $2 Tháng $3");
  out = out
    .split(",")
    .map((seg) =>
      /^\s*\d{1,2}\/\d{1,2}\s*$/.test(seg) ? seg.replace(/(\d{1,2})\/(\d{1,2})/, "$1 Tháng $2") : seg,
    )
    .join(",");
  return out;
}

/** Chi lay phan ten cua cau tim, bo duoi vung (tinh/thanh pho) — dung
    khi Nominatim khong tach duoc ten dia danh + vung trong 1 cau (go
    "Nha hat Lon Ha Noi" tra 0 ket qua, trong khi go rieng "Nha hat
    Lon" thi ra dung Nha hat Lon Ha Noi). Cau co dau phay thi lay doan
    truoc dau phay dau tien; cau khong co dau phay thi cat so tu cua
    vung o cuoi cau. Tra null khi khong co vung de cat hoac cau chi co
    ten vung. */
export function nameOnlyVariant(query: string): string | null {
  const trimmed = query.trim();
  const commaIdx = trimmed.indexOf(",");
  if (commaIdx > 0) {
    const first = trimmed.slice(0, commaIdx).trim();
    return first ? first : null;
  }
  const { namePart, regionHint, regionWords } = splitQueryRegionDetailed(normalizeVi(trimmed));
  if (!regionHint || !namePart || regionWords <= 0) return null;
  const words = trimmed.split(/\s+/);
  if (words.length <= regionWords) return null;
  return words.slice(0, words.length - regionWords).join(" ");
}

/** Tien to chung cua ten duong/pho/hem trong du lieu ban do. */
const STREET_PREFIXES = ["duong", "pho", "hem", "ngo", "dai lo", "quoc lo", "tinh lo"];

/** Tu chi dia danh (cho, nha hat, benh vien...) — ten co cac tu nay la
    dia diem cu the chu khong phai ten duong, nen khong mo rong them
    "Duong ". Day chi la mo phong de tranh goi thua Nominatim (ton
    them ~1 giay), khong phai phan loai chac chan: bo sot chi nghia la
    cau do khong duoc thu them bien the, khong lam hong ket qua cu. */
const POI_KEYWORDS = [
  "cho",
  "nha hat",
  "nha tho",
  "benh vien",
  "cong vien",
  "chua",
  "den",
  "dinh",
  "lang",
  "bao tang",
  "san bay",
  "ben xe",
  "sieu thi",
  "khach san",
  "nha hang",
  "thu vien",
  "rap",
  "di tich",
  "ubnd",
  "tru so",
  "dai su",
  "lanh su",
  "nha ga",
  "chung cu",
];

/** Them tien to "Duong " vao phan ten cua cau tim — dung khi nguoi
    dung go ten duong thieu tien to chung ("Nguyen Trai, Ha Noi"):
    du lieu ban do ghi ten duong day du "Duong Nguyen Trai" nen go
    thieu tien to co the khong ra duong (Nominatim chi tra tuong dai
    cung ten + tiem banh). Tra null khi ten da co tien to duong/pho/
    hem, bat dau bang so nha, hoac la ten dia danh (cho, nha hat...). */
export function streetPrefixVariant(query: string): string | null {
  const trimmed = query.trim();
  const commaIdx = trimmed.indexOf(",");
  const nameRaw = (commaIdx >= 0 ? trimmed.slice(0, commaIdx) : trimmed).trim();
  const rest = commaIdx >= 0 ? trimmed.slice(commaIdx + 1).trim() : "";
  if (!nameRaw) return null;
  const nameNorm = normalizeVi(nameRaw);
  if (/^\d/.test(nameNorm)) return null;
  if (STREET_PREFIXES.some((p) => nameNorm === p || nameNorm.startsWith(p + " "))) return null;
  if (POI_KEYWORDS.some((kw) => phraseIn(nameNorm, kw))) return null;
  return "Đường " + nameRaw + (rest ? ", " + rest : "");
}

/** Kiem tra xem ket qua Nominatim da co duong that nao trung ten voi
    cau tim chua (lop highway, khong tinh tram xe buyt). Dung de biet
    co can thu them bien the "Duong ..." khong. */
export function hasHighwayNameMatch(raw: NominatimRaw[], query: string): boolean {
  const qNorm = normalizeVi(expandDateStreets(query));
  const { namePart, regionHint } = splitQueryRegion(qNorm);
  const nameQuery = namePart || regionHint || qNorm;
  const words = wholeWords(nameQuery);
  if (words.length === 0) return false;
  return raw.some((r) => {
    const cls = r.category ?? r.class;
    if (cls !== "highway" || r.type === "bus_stop") return false;
    const road = r.address?.road ?? r.display_name.split(",")[0];
    const core = nameCore(normalizeVi(road));
    return words.every((w) => wholeWords(core).includes(w));
  });
}

/** Gop ket qua cua nhieu lan goi Nominatim, bo trung theo toa do. */
export function mergeRawLists(...lists: NominatimRaw[][]): NominatimRaw[] {
  const seen = new Set<string>();
  const out: NominatimRaw[] = [];
  for (const list of lists) {
    for (const r of list) {
      const key = `${r.lat}|${r.lon}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(r);
    }
  }
  return out;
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
  /* Tach vung khoi cau tim truoc khi cham ten: "Duong Nguyen Trai,
     Ha Noi" thi cham ten theo "duong nguyen trai" va cham vung theo
     "ha noi" rieng — ten dung khong bi phat vi thieu tu chi vung. */
  const { namePart, regionHint } = splitQueryRegion(queryNorm);
  const nameQuery = namePart || regionHint || queryNorm;
  const nameNorm = normalizeVi(cand.name);
  const nameCoreNorm = nameCore(nameNorm);
  const detailNorm = normalizeVi(cand.detail);
  const qWords = wholeWords(nameQuery);
  let score = 0;

  const exact = nameNorm === nameQuery || nameCoreNorm === nameQuery;
  if (exact) score += 100;
  else if (
    nameNorm.startsWith(nameQuery + " ") ||
    nameNorm.includes(" " + nameQuery + " ") ||
    nameNorm.endsWith(" " + nameQuery) ||
    nameCoreNorm.startsWith(nameQuery + " ") ||
    nameCoreNorm.includes(" " + nameQuery + " ") ||
    nameCoreNorm.endsWith(" " + nameQuery)
  ) {
    score += 70;
  } else if (qWords.length > 0 && qWords.every((w) => wholeWords(nameCoreNorm).includes(w))) {
    score += 60;
  } else if (qWords.length > 0 && qWords.every((w) => nameCoreNorm.includes(w))) {
    score += 40;
  } else if (detailNorm.includes(nameQuery)) {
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

  /* Vung trong cau tim (vd "Ha Noi" trong "Duong Nguyen Trai, Ha
     Noi"): chi cham khi cau tim co ca ten lan vung — cau chi co ten
     vung ("Hau Giang") thi cach cham ten cu da xu ly dung (duong
     trung ten thang tinh). Ket qua that su o vung do duoc cong lon;
     ket qua o vung khac da biet (co tinh/thanh pho khac trong duoi
     dia chi) bi tru. Chi xet duoi hanh chinh cua dia chi nen ten dia
     diem chua ten vung ("Banh mi Ha Noi" o TP.HCM) khong duoc tinh la
     o Ha Noi. */
  const regionApplies = regionHint !== null && namePart !== "";
  if (regionApplies) {
    const tail =
      regionTail(cand.detail) + " " + normalizeVi([cand.city, cand.cityDistrict].filter(Boolean).join(" "));
    if (phraseIn(tail, regionHint)) score += 80;
    else if (KNOWN_REGIONS.some((r) => r !== regionHint && phraseIn(tail, r))) score -= 50;
  }

  /* Thien vi TP.HCM chi ap dung khi cau tim khong chi vung khac —
     go "Ha Noi" thi ket qua TP.HCM khong duoc cong them nua. */
  if (detailNorm.includes("ho chi minh") && (!regionApplies || regionHint === "ho chi minh")) score += 20;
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
  /* Mo rong ten duong kieu ngay truoc khi cham ("duong 3/2" -> "duong
     3 Thang 2") de khop voi ten duong trong du lieu ban do. */
  const qNorm = normalizeVi(expandDateStreets(query));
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
