/* Du bao mua Open-Meteo (mien phi, khong can key) cho TP.HCM.
   Kiem chung bang curl ngay 27/11/2026: GET
   https://api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297&hourly=precipitation_probability,precipitation&forecast_days=2&timezone=Asia/Ho_Chi_Minh
   tra HTTP 200, co du lieu precipitation_probability va precipitation theo gio.
   Du lieu ngap chinh thuc cua thanh pho chua co API mo nen khong dua vao day.
   Mưa theo quận: 1 request duy nhất với nhiều tọa độ (Open-Meteo cho
   latitude/longitude cách nhau bằng dấu phẩy), cache 10 phút để không
   gọi lại mỗi lần admin mở trang. */

const OPEN_METEO_BASE = "https://api.open-meteo.com/v1/forecast";
const CITY_LAT = 10.8231;
const CITY_LNG = 106.6297;
const CACHE_MS = 10 * 60 * 1000;

export interface RainHour {
  time: string;
  probability: number | null;
  precipitationMm: number | null;
}

export interface RainForecast {
  hours: RainHour[];
  fetchedAt: string;
}

export interface DistrictRain {
  name: string;
  lat: number;
  lng: number;
  hours: RainHour[];
  maxProbability: number | null;
  totalMm: number | null;
}

/* Tọa độ trung tâm các quận TP.HCM (tên quen thuộc với người dân). */
export const HCMC_DISTRICTS: { name: string; lat: number; lng: number }[] = [
  { name: "Quận 1", lat: 10.7769, lng: 106.7009 },
  { name: "Quận 3", lat: 10.7866, lng: 106.687 },
  { name: "Quận 4", lat: 10.761, lng: 106.701 },
  { name: "Quận 5", lat: 10.754, lng: 106.665 },
  { name: "Quận 6", lat: 10.745, lng: 106.635 },
  { name: "Quận 8", lat: 10.721, lng: 106.628 },
  { name: "Quận 10", lat: 10.772, lng: 106.666 },
  { name: "Quận 11", lat: 10.764, lng: 106.648 },
  { name: "Bình Thạnh", lat: 10.812, lng: 106.707 },
  { name: "Tân Bình", lat: 10.801, lng: 106.652 },
  { name: "Gò Vấp", lat: 10.834, lng: 106.664 },
  { name: "Phú Nhuận", lat: 10.799, lng: 106.68 },
];

interface OpenMeteoHourly {
  time?: string[];
  precipitation_probability?: (number | null)[];
  precipitation?: (number | null)[];
}

interface OpenMeteoResponse {
  hourly?: OpenMeteoHourly;
}

let districtCache: { at: number; data: DistrictRain[] } | null = null;
/* Cache du bao theo toa do (cho the "Quanh ban luc nay" theo khu vuc
   dang xem): khoa la toa do lam tron 2 chu so thap phan (~1 km) +
   10 phut, giong cache TP.HCM. */
const atCache = new Map<string, { at: number; data: RainForecast }>();

function upcomingHours(
  times: string[],
  probs: (number | null)[],
  amounts: (number | null)[],
  nextHours: number,
): RainHour[] {
  const now = Date.now();
  const upcoming: RainHour[] = [];
  for (let i = 0; i < times.length && upcoming.length < nextHours; i++) {
    const t = new Date(times[i]).getTime();
    if (Number.isNaN(t) || t < now - 60 * 60 * 1000) continue;
    upcoming.push({
      time: times[i],
      probability: typeof probs[i] === "number" ? probs[i] : null,
      precipitationMm: typeof amounts[i] === "number" ? amounts[i] : null,
    });
  }
  return upcoming;
}

async function fetchOpenMeteo(url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error("Chưa tải được dự báo mưa.");
  return (await res.json()) as unknown;
}

export async function fetchRainForecast(nextHours = 6): Promise<RainForecast> {
  return fetchRainForecastAt(CITY_LAT, CITY_LNG, nextHours);
}

/* Du bao mua tai 1 toa do bat ky (cho the "Quanh ban luc nay" theo
   khu vuc dang xem — loi 08/12/2026: xem Da Nang van hien du bao
   mua TP.HCM vi ham cu cung toa do TP.HCM). */
export async function fetchRainForecastAt(lat: number, lng: number, nextHours = 6): Promise<RainForecast> {
  const key = `${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = atCache.get(key);
  /* Chi can co gio du bao la dung cache — khong doi du so gio yeu
     cau, vi cuoi khoang du bao Open-Meteo co the tra it gio hon. */
  if (hit && Date.now() - hit.at < CACHE_MS && hit.data.hours.length > 0) {
    return hit.data;
  }
  const url =
    `${OPEN_METEO_BASE}?latitude=${lat}&longitude=${lng}` +
    "&hourly=precipitation_probability,precipitation&forecast_days=2&timezone=Asia%2FHo_Chi_Minh";
  const data = (await fetchOpenMeteo(url)) as OpenMeteoResponse;
  const hourly = data.hourly ?? {};
  const forecast = {
    hours: upcomingHours(
      hourly.time ?? [],
      hourly.precipitation_probability ?? [],
      hourly.precipitation ?? [],
      nextHours,
    ),
    fetchedAt: new Date().toISOString(),
  };
  atCache.set(key, { at: Date.now(), data: forecast });
  return forecast;
}

/* Mưa từng quận trong N giờ tới: khả năng mưa cao nhất + tổng lượng mưa.
   Dùng cho trang quản trị ("Vùng mưa to", "Vùng nước nhiều"). */
export async function fetchRainByDistrict(nextHours = 6): Promise<DistrictRain[]> {
  if (districtCache && Date.now() - districtCache.at < CACHE_MS) {
    return districtCache.data;
  }
  const lats = HCMC_DISTRICTS.map((d) => d.lat).join(",");
  const lngs = HCMC_DISTRICTS.map((d) => d.lng).join(",");
  const url =
    `${OPEN_METEO_BASE}?latitude=${lats}&longitude=${lngs}` +
    "&hourly=precipitation_probability,precipitation&forecast_days=2&timezone=Asia%2FHo_Chi_Minh";
  const data = await fetchOpenMeteo(url);
  const list = (Array.isArray(data) ? data : [data]) as OpenMeteoResponse[];
  const out = HCMC_DISTRICTS.map((d, i) => {
    const hourly = list[i]?.hourly ?? {};
    const hours = upcomingHours(
      hourly.time ?? [],
      hourly.precipitation_probability ?? [],
      hourly.precipitation ?? [],
      nextHours,
    );
    const probs = hours
      .map((h) => h.probability)
      .filter((p): p is number => typeof p === "number");
    const total = hours.reduce((sum, h) => sum + (h.precipitationMm ?? 0), 0);
    return {
      name: d.name,
      lat: d.lat,
      lng: d.lng,
      hours,
      maxProbability: probs.length > 0 ? Math.max(...probs) : null,
      totalMm: Math.round(total * 10) / 10,
    };
  });
  districtCache = { at: Date.now(), data: out };
  return out;
}
