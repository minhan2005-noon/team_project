/* Quan an gan day: lay tu OpenStreetMap qua Overpass API (mien phi, khong
   can key). Chi lay trong khung ban do dang hien de khoi nang; gioi han
   100 ket qua. Du lieu do cong dong OpenStreetMap dong gop nen co cho
   thieu, co cho thua — khong phai danh sach chinh thuc. */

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

const OVERPASS_URL = "https://overpass-api.de/api/interpreter";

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
  const bbox = sw[0] + "," + sw[1] + "," + ne[0] + "," + ne[1];
  const query =
    '[out:json][timeout:15];(node["amenity"~"restaurant|fast_food|cafe"](' +
    bbox +
    ');way["amenity"~"restaurant|fast_food|cafe"](' +
    bbox +
    "););out center 100;";
  const res = await fetch(OVERPASS_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: "data=" + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error("Không lấy được quán ăn, thử lại sau.");
  const data = await res.json();
  const out: Eatery[] = [];
  for (const el of data.elements as OverpassElement[]) {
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
