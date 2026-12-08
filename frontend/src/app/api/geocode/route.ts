import type { NextRequest } from "next/server";
import { expandDateStreets, formatPlace, rankPlaces, type NominatimRaw } from "@/lib/placeSearch";

export const dynamic = "force-dynamic";

/* Tim dia diem cong khai (khong can dang nhap) — o tim kiem tren ban do
   va o tim duong deu dung tuyen nay. Nominatim mien phi, khong key:
   - Chi goi tu server (khong lo key/CSP), kem User-Agent dung quy
     dinh su dung cua Nominatim (toi da 1 yeu cau/giay).
   - Gioi han Viet Nam (countrycodes=vn) + thien vi TP.HCM qua viewbox
     (CHI thien vi, KHONG gioi han: go dia diem ngoai TP.HCM van ra).
   - Ten duong kieu ngay duoc mo rong truoc khi tim ("duong 3/2" ->
     "duong 3 Thang 2"); neu khong ra ket qua thi thu lai cau goc.
   - Xep hang lai o server (xem lib/placeSearch.ts): ten trung khop
     chinh xac + duong/dia danh o TP.HCM len dau, vung (tinh/thanh pho)
     ghi trong cau tim duoc cham rieng, loai bo doan trung cua cung
     1 duong, tra toi da 5 goi y kem dia chi day du + toa do chinh xac
     cua chinh dia diem do. */

const HCMC_VIEWBOX = "106.4,10.4,107.1,11.1";

const cache = new Map<string, { body: string; expires: number }>();
const inFlight = new Map<string, Promise<string>>();
let nextSlot = 0;

/* Chong go don: toi da 30 luot/phut cho 1 IP (goi y chi goi khi go, co
   debounce 300 ms o client nen muc nay du rong cho nguoi dung that). */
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

export async function GET(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return json('{"error":"Tìm quá nhanh, thử lại sau giây lát."}', 429);
  }
  const q = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  if (q.length < 3 || q.length > 240) {
    return json('{"error":"Gõ ít nhất 3 ký tự để tìm địa điểm."}', 400);
  }
  /* Tam ban do dang xem (neu client gui): chi dung de pha the hoa giua
     cac duong trung ten — gan tam hon thi thang, toi da 10 diem, het
     tac dung qua 25 km (xem lib/placeSearch.ts). Kiem tra ky de khong
     nhan gia tri la; khong co cung duoc. */
  const latParam = Number(request.nextUrl.searchParams.get("lat"));
  const lngParam = Number(request.nextUrl.searchParams.get("lng"));
  const ref =
    Number.isFinite(latParam) && Number.isFinite(lngParam) && Math.abs(latParam) <= 90 && Math.abs(lngParam) <= 180
      ? { lat: latParam, lng: lngParam }
      : null;

  const url = new URL((process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org") + "/search");
  url.search = "format=jsonv2&addressdetails=1&accept-language=vi";
  url.searchParams.set("countrycodes", "vn");
  url.searchParams.set("viewbox", HCMC_VIEWBOX);
  url.searchParams.set("limit", "10");

  /* Cache key gom ca cau tim da mo rong + tam ban do (lam tron 0,01
     do ~1 km) vi xep hang co phu thuoc vao ca hai. */
  const qExpanded = expandDateStreets(q);
  const key = qExpanded + "|ref=" + (ref ? ref.lat.toFixed(2) + "," + ref.lng.toFixed(2) : "none");
  const now = Date.now();
  const hit = cache.get(key);
  if (hit && hit.expires > now) return json(hit.body);
  const pending = inFlight.get(key);
  if (pending) return json(await pending);

  /* Go Nominatim 1 lan, tu cho slot 1 giay theo quy dinh su dung
     (toi da 1 yeu cau/giay). Neu hang doi dai qua 3 giay thi bao ban
     thay vi de nguoi dung cho lau. */
  async function fetchNominatim(searchQ: string): Promise<NominatimRaw[]> {
    const at = Date.now();
    const slot = Math.max(nextSlot, at);
    if (slot - at > 3000) throw new Error("busy");
    nextSlot = slot + 1100;
    if (slot > at) await new Promise((resolve) => setTimeout(resolve, slot - at));
    const u = new URL(url);
    u.searchParams.set("q", searchQ);
    const response = await fetch(u, {
      signal: AbortSignal.timeout(9000),
      cache: "no-store",
      redirect: "error",
      headers: {
        Accept: "application/json",
        "User-Agent": `FloodMap-Q6/1.0 (${process.env.BETTER_AUTH_URL || request.nextUrl.origin})`,
      },
    });
    if (!response.ok) throw new Error("Map provider unavailable");
    return (await response.json()) as NominatimRaw[];
  }

  const task = (async () => {
    /* Thu cau da mo rong truoc ("duong 3 Thang 2"); neu khong ra gi
       va cau goc co khac thi thu lai cau goc ("duong 3/2") — du lieu
       ban do co noi ghi kieu ngay, co noi ghi kieu so. */
    let raw = await fetchNominatim(qExpanded);
    let effectiveQ = qExpanded;
    if (raw.length === 0 && qExpanded !== q) {
      raw = await fetchNominatim(q);
      effectiveQ = q;
    }
    const ranked = rankPlaces(effectiveQ, raw.map(formatPlace), ref);
    const body = JSON.stringify(ranked);
    if (body.length <= 250_000) {
      if (cache.size >= 128) cache.delete(cache.keys().next().value!);
      cache.set(key, { body, expires: Date.now() + 15 * 60_000 });
    }
    return body;
  })();
  inFlight.set(key, task);
  try {
    return json(await task);
  } catch (error) {
    if (error instanceof Error && error.message === "busy") {
      return json('{"error":"Dịch vụ bản đồ đang bận. Vui lòng thử lại."}', 429);
    }
    return json('{"error":"Chưa kết nối được dịch vụ bản đồ. Vui lòng thử lại."}', 503);
  } finally {
    inFlight.delete(key);
  }
}
