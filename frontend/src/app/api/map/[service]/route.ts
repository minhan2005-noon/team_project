/* Proxy ban do cong khai (khong can dang nhap) — ban do mo cho moi
   nguoi xem, khong co dang nhap, nen cac dich vu ban do phai mo theo:
   tim duong (OSRM), quan an gan day (Overpass), dich dia chi nguoc
   (Nominatim). Truoc day tuyen nay doi session nen khach (khong dang
   nhap) bam "Tim duong" luon nhan 401 "Vui long dang nhap" — dung
   khong chay duoc tren ban do cong khai. Chong lam dung: gioi han
   30 luot/phut cho 1 IP + throttle chung 1 yeu cau/1,1 giay cho moi
   may chu nguon + cache 15 phut + kiem tra toa do/khung hinh hop le. */
import type { NextRequest } from "next/server";

export const dynamic = "force-dynamic";

const cache = new Map<string, { body: string; expires: number }>();
const inFlight = new Map<string, Promise<string>>();
const nextSlot = new Map<string, number>();

/* Chong go don: toi da 30 luot/phut cho 1 IP. */
const ipHits = new Map<string, number[]>();
function rateLimited(ip: string): boolean {
  const now = Date.now();
  const hits = (ipHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 30) {
    ipHits.set(ip, hits);
    return true;
  }
  hits.push(now);
  ipHits.set(ip, hits);
  if (ipHits.size > 512) ipHits.delete(ipHits.keys().next().value!);
  return false;
}

function coordinate(params: URLSearchParams, key: string, limit: number) {
  const raw = params.get(key);
  if (!raw || !raw.trim()) return null;
  const value = Number(raw);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value.toFixed(6) : null;
}

function target(service: string, params: URLSearchParams): { url: URL; method: "GET" | "POST"; body?: string } | null {
  if (service === "eateries") {
    const south = coordinate(params, "south", 90);
    const west = coordinate(params, "west", 180);
    const north = coordinate(params, "north", 90);
    const east = coordinate(params, "east", 180);
    if (!south || !west || !north || !east) return null;
    if (Number(south) >= Number(north) || Number(west) >= Number(east)) return null;
    // Cap bbox span to ~1.5 deg so Overpass doesn't time out or overload.
    if (Number(north) - Number(south) > 1.5 || Number(east) - Number(west) > 1.5) return null;
    const bbox = `${south},${west},${north},${east}`;
    const query =
      `[out:json][timeout:15];(node["amenity"~"restaurant|fast_food|cafe"](${bbox});` +
      `way["amenity"~"restaurant|fast_food|cafe"](${bbox}););out center 100;`;
    const base = process.env.OVERPASS_URL || "https://overpass-api.de/api/interpreter";
    return { url: new URL(base), method: "POST", body: "data=" + encodeURIComponent(query) };
  }

  if (service === "route") {
    const profile = params.get("profile");
    if (profile !== "driving" && profile !== "foot") return null;
    const points = [
      coordinate(params, "fromLng", 180),
      coordinate(params, "fromLat", 90),
      coordinate(params, "toLng", 180),
      coordinate(params, "toLat", 90),
    ];
    if (points.includes(null)) return null;
    const base =
      profile === "foot"
        ? process.env.OSRM_FOOT_URL || "https://routing.openstreetmap.de/routed-foot/route/v1/foot"
        : process.env.OSRM_DRIVING_URL || "https://routing.openstreetmap.de/routed-car/route/v1/driving";
    const url = new URL(base.replace(/\/$/, "") + `/${points[0]},${points[1]};${points[2]},${points[3]}`);
    /* steps=1 (08/12/2026, app tim duong): app xin steps de lay buoc re
       cho chi dan bang giong noi. Mac dinh steps=false — web khong doi
       (web khong gui steps, khong dung buoc re). */
    const steps = params.get("steps") === "1";
    url.search = `overview=full&geometries=geojson&alternatives=true&steps=${steps}`;
    return { url, method: "GET" };
  }

  if (service !== "search" && service !== "reverse") return null;
  const base = process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org";
  const url = new URL(base.replace(/\/$/, "") + "/" + service);
  url.search = "format=jsonv2&addressdetails=1&accept-language=vi";
  if (service === "search") {
    const q = params.get("q")?.trim() || "";
    if (q.length < 3 || q.length > 240) return null;
    url.searchParams.set("countrycodes", "vn");
    url.searchParams.set("limit", "5");
    url.searchParams.set("q", q);
  } else {
    const lat = coordinate(params, "lat", 90);
    const lng = coordinate(params, "lng", 180);
    if (!lat || !lng) return null;
    url.searchParams.set("lat", lat);
    url.searchParams.set("lon", lng);
    url.searchParams.set("zoom", "18");
  }
  return { url, method: "GET" };
}

function json(body: string, status = 200) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(request: NextRequest, context: { params: Promise<{ service: string }> }) {
  try {
    const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
    if (rateLimited(ip)) {
      return json('{"error":"Tìm quá nhanh, thử lại sau giây lát."}', 429);
    }
    const { service } = await context.params;
    const spec = target(service, request.nextUrl.searchParams);
    if (!spec) return json('{"error":"Địa chỉ hoặc tọa độ không hợp lệ."}', 400);
    const key = `${spec.method}:${spec.url.href}:${spec.body ?? ""}`;
    const now = Date.now();
    const hit = cache.get(key);
    if (hit && hit.expires > now) return json(hit.body);
    const pending = inFlight.get(key);
    if (pending) return json(await pending);

    // One shared schedule per upstream host, for all users of this Next.js process.
    const slot = Math.max(nextSlot.get(spec.url.host) || 0, now);
    if (slot - now > 3000) return json('{"error":"Dịch vụ bản đồ đang bận. Vui lòng thử lại."}', 429);
    nextSlot.set(spec.url.host, slot + 1100);
    const task = (async () => {
      if (slot > now) await new Promise(resolve => setTimeout(resolve, slot - now));
      const headers: Record<string, string> = {
        Accept: "application/json",
        "User-Agent": `FloodMap-Q6/1.0 (${process.env.BETTER_AUTH_URL || request.nextUrl.origin})`,
      };
      if (spec.method === "POST") headers["Content-Type"] = "application/x-www-form-urlencoded";
      const response = await fetch(spec.url, {
        method: spec.method,
        body: spec.body,
        signal: AbortSignal.timeout(9000),
        cache: "no-store",
        redirect: "error",
        headers,
      });
      if (!response.ok) throw new Error("Map provider unavailable");
      const data = await response.json();
      const body = JSON.stringify(data);
      if (body.length <= 250_000) {
        if (cache.size >= 128) cache.delete(cache.keys().next().value!);
        cache.set(key, { body, expires: Date.now() + 15 * 60_000 });
      }
      return body;
    })();
    inFlight.set(key, task);
    try {
      return json(await task);
    } finally {
      inFlight.delete(key);
    }
  } catch {
    return json('{"error":"Chưa kết nối được dịch vụ bản đồ. Vui lòng thử lại."}', 503);
  }
}
