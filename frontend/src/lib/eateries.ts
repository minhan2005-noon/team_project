/* Quán ăn gần đây: gọi qua route /api/map/eateries (server proxy -> Overpass API)
   để tuân thủ CSP, giữ rate limit tập trung và cache trên máy chủ. */

export type EateryKind = "restaurant" | "fast_food" | "cafe";

export interface Eatery {
  id: string;
  lat: number;
  lng: number;
  name: string;
  kind: EateryKind;
}

export const EATERY_LABEL: Record<EateryKind, string> = {
  restaurant: "Quán ăn",
  fast_food: "Ăn nhanh",
  cafe: "Cà phê",
};

interface OverpassElement {
  type: "node" | "way";
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: { name?: string; amenity?: string };
}

export async function fetchEateries(
  bounds: [[number, number], [number, number]],
): Promise<Eatery[]> {
  const [sw, ne] = bounds;
  const params = new URLSearchParams({
    south: String(sw[0]),
    west: String(sw[1]),
    north: String(ne[0]),
    east: String(ne[1]),
  });
  const res = await fetch("/api/map/eateries?" + params, {
    signal: AbortSignal.timeout(12_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("Không lấy được quán ăn, thử lại sau.");
  const data = await res.json();
  const out: Eatery[] = [];
  for (const el of (data.elements ?? []) as OverpassElement[]) {
    const lat = el.lat ?? el.center?.lat;
    const lng = el.lon ?? el.center?.lon;
    if (lat == null || lng == null) continue;
    const amenity = el.tags?.amenity;
    const kind: EateryKind =
      amenity === "fast_food" ? "fast_food" : amenity === "cafe" ? "cafe" : "restaurant";
    out.push({
      id: el.type + "/" + el.id,
      lat,
      lng,
      name: el.tags?.name ?? EATERY_LABEL[kind],
      kind,
    });
  }
  return out;
}
