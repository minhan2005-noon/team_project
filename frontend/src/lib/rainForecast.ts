/* Du bao mua Open-Meteo (mien phi, khong can key) cho TP.HCM.
   Kiem chung bang curl ngay 27/11/2026: GET
   https://api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297&hourly=precipitation_probability,precipitation&forecast_days=2&timezone=Asia/Ho_Chi_Minh
   tra HTTP 200, co du lieu precipitation_probability va precipitation theo gio.
   Du lieu ngap chinh thuc cua thanh pho chua co API mo nen khong dua vao day. */

const OPEN_METEO_URL =
  "https://api.open-meteo.com/v1/forecast?latitude=10.8231&longitude=106.6297" +
  "&hourly=precipitation_probability,precipitation&forecast_days=2&timezone=Asia%2FHo_Chi_Minh";

export interface RainHour {
  time: string;
  probability: number | null;
  precipitationMm: number | null;
}

export interface RainForecast {
  hours: RainHour[];
  fetchedAt: string;
}

interface OpenMeteoResponse {
  hourly?: {
    time?: string[];
    precipitation_probability?: (number | null)[];
    precipitation?: (number | null)[];
  };
}

export async function fetchRainForecast(nextHours = 6): Promise<RainForecast> {
  const res = await fetch(OPEN_METEO_URL, { signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error("Chưa tải được dự báo mưa.");
  const data = (await res.json()) as OpenMeteoResponse;
  const times = data.hourly?.time ?? [];
  const probs = data.hourly?.precipitation_probability ?? [];
  const amounts = data.hourly?.precipitation ?? [];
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
  return { hours: upcoming, fetchedAt: new Date().toISOString() };
}
