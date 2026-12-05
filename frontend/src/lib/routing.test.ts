import { afterEach, describe, expect, it, vi } from "vitest";
import { crossedFloods, distanceToRouteM, getRoutes, haversineM, rankRoutes, reverseGeocode } from "./routing";
import type { FloodReport } from "./types";
const point = (id: string, latitude: number, level = 20): FloodReport => ({
  id, latitude, longitude: 106.64, waterLevelCm: level, address: id,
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
  it("breaks equal-risk ties by distance", () => {
    expect(rankRoutes([{ geometry, distanceM:3000,durationS:300 },{ geometry,distanceM:2000,durationS:200 }],[])[0].distanceM).toBe(2000);
  });
  it("handles empty route sets", () => expect(rankRoutes([], [])).toEqual([]));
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
