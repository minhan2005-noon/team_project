import { afterEach, describe, expect, it, vi } from "vitest";
import { crossedFloods, distanceToRouteM, getRoutes, haversineM, isArrived, rankRoutes, reverseGeocode } from "./routing";
import type { FloodReport } from "./types";
const point = (id: string, latitude: number, level = 20, longitude = 106.64): FloodReport => ({
  id, latitude, longitude, waterLevelCm: level, address: id,
  createdAt: "2026-11-26T00:00:00Z", authorName: "QA", confirmCount: 0, disputeCount: 0,
});
const geometry: [number, number][] = [[10.74, 106.64], [10.76, 106.64]];
afterEach(() => vi.unstubAllGlobals());
describe("route risks", () => {
  it("detects a flood between geometry vertices", () => {
    expect(crossedFloods(geometry, [point("middle", 10.75), point("far", 10.9)]).map(r => r.id)).toEqual(["middle"]);
  });
  it("prefers a longer route with fewer reported floods", () => {
    const safe: [number, number][] = [[10.74, 106.66], [10.76, 106.66]];
    const routes = rankRoutes([
      { geometry, distanceM: 2000, durationS: 200 },
      { geometry: safe, distanceM: 3000, durationS: 300 },
    ], [point("flood", 10.75, 45)]);
    expect(routes[0]).toMatchObject({ distanceM: 3000, isBest: true, crossed: [] });
    expect(routes[1].isBest).toBe(false);
  });
  it("breaks equal-risk ties by duration, not distance", () => {
    // 2 km mat 30 phut thua 3 km mat 10 phut khi cung muc rui ro.
    const ranked = rankRoutes([
      { geometry, distanceM: 2000, durationS: 1800 },
      { geometry, distanceM: 3000, durationS: 600 },
    ], []);
    expect(ranked[0].durationS).toBe(600);
    expect(ranked[0].distanceM).toBe(3000);
  });
  it("a route through one deep (80 cm) point never beats a route through only shallow water", () => {
    // Tuyen A qua 1 diem 80 cm (3 diem nang), tuyen B qua 4 diem 5 cm (4 diem):
    // tong diem cua A thap hon nhung muc sau nhat 80 cm phai loai A khoi vi tri dau.
    const deep: [number, number][] = [[10.74, 106.64], [10.76, 106.64]];
    const shallow: [number, number][] = [[10.74, 106.66], [10.76, 106.66]];
    const reports = [
      point("deep", 10.75, 80),
      point("s1", 10.745, 5, 106.66), point("s2", 10.75, 5, 106.66),
      point("s3", 10.755, 5, 106.66), point("s4", 10.758, 5, 106.66),
    ];
    const ranked = rankRoutes([
      { geometry: deep, distanceM: 2000, durationS: 200 },
      { geometry: shallow, distanceM: 3000, durationS: 300 },
    ], reports);
    expect(ranked[0]).toMatchObject({ distanceM: 3000, isBest: true });
    expect(ranked[0].crossed).toHaveLength(4);
    expect(ranked[1]).toMatchObject({ distanceM: 2000, isBest: false });
  });
  it("deep threshold is 50 cm: 50 cm counts as deep, 49 cm does not", () => {
    const one: [number, number][] = [[10.74, 106.64], [10.76, 106.64]];
    const four: [number, number][] = [[10.74, 106.66], [10.76, 106.66]];
    const fourShallow = [
      point("s1", 10.745, 5, 106.66), point("s2", 10.75, 5, 106.66),
      point("s3", 10.755, 5, 106.66), point("s4", 10.758, 5, 106.66),
    ];
    // 1 diem 50 cm (3 diem) thua 4 diem 5 cm (4 diem) vi sau.
    expect(rankRoutes([
      { geometry: one, distanceM: 2000, durationS: 200 },
      { geometry: four, distanceM: 3000, durationS: 300 },
    ], [point("d50", 10.75, 50), ...fourShallow])[0].distanceM).toBe(3000);
    // 1 diem 49 cm (3 diem) van thang 4 diem 5 cm (4 diem) vi chua sau.
    expect(rankRoutes([
      { geometry: one, distanceM: 2000, durationS: 200 },
      { geometry: four, distanceM: 3000, durationS: 300 },
    ], [point("d49", 10.75, 49), ...fourShallow])[0].distanceM).toBe(2000);
  });
  it("handles empty route sets", () => expect(rankRoutes([], [])).toEqual([]));
});
describe("arrival detection", () => {
  const dest = { lat: 10.75, lng: 106.64 };
  // Tuyen o to ket thuc cach ghim 118 m (giong dich Ho Hoan Kiem:
  // tuyen dung o pho Le Thai To, cach ghim giua ho 118 m).
  const geometry: [number, number][] = [[10.74, 106.64], [10.75106, 106.64]];
  it("arrives at the true route end even when the pin is 118 m away", () => {
    expect(isArrived(10.75106, 106.64, dest, geometry)).toBe(true);
  });
  it("arrives within 40 m of the pin", () => {
    expect(isArrived(10.75027, 106.64, dest, geometry)).toBe(true);
  });
  it("does not arrive 100 m from both the pin and the route end", () => {
    expect(isArrived(10.75, 106.641, dest, geometry)).toBe(false);
  });
  it("empty geometry never arrives via the route end", () => {
    expect(isArrived(10.75, 106.641, dest, [])).toBe(false);
  });
});
it("falls back to coordinates while geocoding is offline", async () => {
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  expect(await reverseGeocode(10.75,106.64)).toBe("10.75000, 106.64000");
});
describe("navigation distances", () => {
  it("haversine: ~111 m per 0.001 degree of latitude", () => {
    expect(haversineM(10.75, 106.64, 10.751, 106.64)).toBeCloseTo(111.2, 0);
    expect(haversineM(10.75, 106.64, 10.75, 106.64)).toBe(0);
  });
  it("distanceToRouteM: 0 on the line, ~111 m one block away", () => {
    expect(distanceToRouteM(10.75, 106.64, geometry)).toBeCloseTo(0, 3);
    // 0.001 do kinh do o vi do 10.75 ~ 109 m
    expect(distanceToRouteM(10.75, 106.641, geometry)).toBeGreaterThan(90);
    expect(distanceToRouteM(10.75, 106.641, geometry)).toBeLessThan(130);
  });
});
it("keeps the walking profile distinct and converts GeoJSON coordinates", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({routes:[{geometry:{coordinates:[[106.64,10.75],[106.65,10.76]]},distance:100,duration:120}]})));
  vi.stubGlobal("fetch",fetch);
  const routes = await getRoutes({lat:10.75,lng:106.64,label:"a"},{lat:10.76,lng:106.65,label:"b"},"foot");
  expect(String(fetch.mock.calls[0][0])).toContain("profile=foot");
  expect(routes[0].geometry).toEqual([[10.75,106.64],[10.76,106.65]]);
});
