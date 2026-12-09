import { afterEach, describe, expect, it, vi } from "vitest";
import { arrivalInfo, bestRouteTag, buildSteps, buildTurnInstruction, crossedFloods, distanceToRouteM, floodBufferM, getRoutes, haversineM, isArrived, isSamePlace, rankRoutes, reverseGeocode, routeMaxDepthCm, type RouteResult } from "./routing";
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
  it("flood buffers are tight (09/12/2026): light 20 m, medium 30 m, heavy 40 m", () => {
    // Ca user bao: bao cach tuyen ~44 m van bi tinh la di qua — voi
    // dem cu (60/100/150 m) thi diem nao cung dinh; dem moi phai loai
    // duoc diem 44 m o moi muc do.
    expect(floodBufferM(point("nhe", 10.75, 5))).toBe(20);
    expect(floodBufferM(point("vua", 10.75, 20))).toBe(30);
    expect(floodBufferM(point("nang", 10.75, 45))).toBe(40);
  });
  it("a report 44 m from the route (parallel road) no longer counts as crossed", () => {
    // Tuyen doc kinh tuyen 106.64; bao o 106.6404 ~44 m ve phia dong.
    const report44 = (id: string, level: number) => point(id, 10.75, level, 106.6404);
    expect(crossedFloods(geometry, [report44("nhe44", 5)])).toEqual([]);
    expect(crossedFloods(geometry, [report44("vua44", 20)])).toEqual([]);
    expect(crossedFloods(geometry, [report44("nang44", 80)])).toEqual([]);
    // Diem that tren tuyen (15 m) van tinh: nhe 20 m, vua 30 m, nang 40 m.
    const report15 = (id: string, level: number) => point(id, 10.75, level, 106.64014);
    expect(crossedFloods(geometry, [report15("nhe15", 5)]).map((r) => r.id)).toEqual(["nhe15"]);
    expect(crossedFloods(geometry, [report15("nang15", 80)]).map((r) => r.id)).toEqual(["nang15"]);
    // Diem nang 35 m van tinh (dem 40 m), 45 m thi khong.
    expect(crossedFloods(geometry, [point("nang35", 10.75, 80, 106.64032)]).map((r) => r.id)).toEqual(["nang35"]);
    expect(crossedFloods(geometry, [point("nang45", 10.75, 80, 106.64041)])).toEqual([]);
  });
  it("prefers a longer route with fewer reported floods", () => {
    const safe: [number, number][] = [[10.74, 106.66], [10.76, 106.66]];
    const routes = rankRoutes([
      { geometry, distanceM: 2000, durationS: 200, steps: [] },
      { geometry: safe, distanceM: 3000, durationS: 300, steps: [] },
    ], [point("flood", 10.75, 45)]);
    expect(routes[0]).toMatchObject({ distanceM: 3000, isBest: true, crossed: [] });
    expect(routes[1].isBest).toBe(false);
  });
  it("breaks equal-risk ties by duration, not distance", () => {
    // 2 km mat 30 phut thua 3 km mat 10 phut khi cung muc rui ro.
    const ranked = rankRoutes([
      { geometry, distanceM: 2000, durationS: 1800, steps: [] },
      { geometry, distanceM: 3000, durationS: 600, steps: [] },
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
      { geometry: deep, distanceM: 2000, durationS: 200, steps: [] },
      { geometry: shallow, distanceM: 3000, durationS: 300, steps: [] },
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
      { geometry: one, distanceM: 2000, durationS: 200, steps: [] },
      { geometry: four, distanceM: 3000, durationS: 300, steps: [] },
    ], [point("d50", 10.75, 50), ...fourShallow])[0].distanceM).toBe(3000);
    // 1 diem 49 cm (3 diem) van thang 4 diem 5 cm (4 diem) vi chua sau.
    expect(rankRoutes([
      { geometry: one, distanceM: 2000, durationS: 200, steps: [] },
      { geometry: four, distanceM: 3000, durationS: 300, steps: [] },
    ], [point("d49", 10.75, 49), ...fourShallow])[0].distanceM).toBe(2000);
  });
  it("handles empty route sets", () => expect(rankRoutes([], [])).toEqual([]));
});
describe("same origin and destination", () => {
  const benThanh = { lat: 10.7757, lng: 106.7009 };
  it("same coordinates are the same place", () => {
    expect(isSamePlace(benThanh, { lat: 10.7757, lng: 106.7009 })).toBe(true);
  });
  it("10 m apart is still the same place (GPS next to the pin)", () => {
    expect(isSamePlace(benThanh, { lat: 10.7758, lng: 106.7009 })).toBe(true);
  });
  it("100 m apart is a different place", () => {
    expect(isSamePlace(benThanh, { lat: 10.7766, lng: 106.7009 })).toBe(false);
  });
});
describe("best-route label when every route crosses deep water", () => {
  const base = { geometry, distanceM: 2000, durationS: 200, steps: [] };
  const mk = (crossed: FloodReport[], isBest: boolean): RouteResult => ({ ...base, crossed, isBest });
  it("best route through only shallow water is still 'tốt nhất'", () => {
    expect(bestRouteTag(mk([point("s", 10.75, 5)], true))).toBe("tốt nhất");
  });
  it("best route through deep water (≥ 50 cm) is 'ít ngập nhất', not 'tốt nhất'", () => {
    // Ca user bao: tuyen qua 1 diem 80 cm xep tren tuyen qua 2 diem
    // 50 cm (dung thu tu xep hang) nhung nhan "tot nhat" gay hieu
    // lam la tuyen di qua duoc.
    expect(bestRouteTag(mk([point("d", 10.75, 80)], true))).toBe("ít ngập nhất");
    expect(bestRouteTag(mk([point("d", 10.75, 50)], true))).toBe("ít ngập nhất");
    expect(bestRouteTag(mk([point("d", 10.75, 49)], true))).toBe("tốt nhất");
  });
  it("a non-best route has no label", () => {
    expect(bestRouteTag(mk([point("d", 10.75, 80)], false))).toBe("");
    expect(bestRouteTag(mk([], false))).toBe("");
  });
  it("routeMaxDepthCm reports the deepest crossed point", () => {
    expect(routeMaxDepthCm([point("a", 10.75, 5), point("b", 10.75, 80)])).toBe(80);
    expect(routeMaxDepthCm([])).toBe(0);
  });
});
describe("arrival info (how + how far from the pin)", () => {
  const dest = { lat: 10.75, lng: 106.64 };
  // Tuyen o to ket thuc cach ghim 118 m (giong dich Ho Hoan Kiem:
  // tuyen dung o pho Le Thai To, cach ghim giua ho 118 m).
  const geometry: [number, number][] = [[10.74, 106.64], [10.75106, 106.64]];
  it("at the route end, 118 m from the pin: arrived via routeEnd with remaining ~118 m", () => {
    const info = arrivalInfo(10.75106, 106.64, dest, geometry);
    expect(info?.arrived).toBe(true);
    expect(info?.via).toBe("routeEnd");
    expect(info?.remainingM).toBeGreaterThan(110);
    expect(info?.remainingM).toBeLessThan(125);
  });
  it("near the pin: arrived via pin with small remaining distance", () => {
    const info = arrivalInfo(10.75027, 106.64, dest, geometry);
    expect(info?.via).toBe("pin");
    expect(info?.remainingM).toBeLessThan(40);
  });
  it("100 m from both: not arrived", () => {
    expect(arrivalInfo(10.75, 106.641, dest, geometry)).toBe(null);
  });
});
describe("turn-by-turn steps from OSRM", () => {
  it("builds Vietnamese instructions for common maneuvers", () => {
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "left" }, name: "Đường Hậu Giang" })).toBe(
      "Rẽ trái vào Đường Hậu Giang",
    );
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "right" }, name: "" })).toBe("Rẽ phải");
    expect(buildTurnInstruction({ maneuver: { type: "continue" }, name: "" })).toBe("Đi thẳng");
    expect(buildTurnInstruction({ maneuver: { type: "arrive" }, name: "" })).toBe("Đã đến nơi");
    expect(buildTurnInstruction({ maneuver: { type: "depart" }, name: "Đường Hậu Giang" })).toBe(
      "Xuất phát, đi theo Đường Hậu Giang",
    );
  });
  it("buildSteps keeps depart/arrive and drops steps without a location", () => {
    const steps = buildSteps([
      {
        steps: [
          { maneuver: { type: "depart", location: [106.64, 10.75] }, name: "Đường A", distance: 100, duration: 20 },
          { maneuver: { type: "turn", modifier: "left", location: [106.641, 10.751] }, name: "Đường B", distance: 200, duration: 40 },
          { maneuver: { type: "arrive", location: [106.642, 10.752] }, name: "", distance: 0, duration: 0 },
          { maneuver: { type: "turn", modifier: "right" }, name: "Đường C" },
        ],
      },
    ]);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toEqual({ at: [10.75, 106.64], instruction: "Xuất phát, đi theo Đường A", distanceM: 100, durationS: 20 });
    expect(steps[1].instruction).toBe("Rẽ trái vào Đường B");
    expect(steps[2].instruction).toBe("Đã đến nơi");
  });
  it("getRoutes parses legs into steps", async () => {
    const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({routes:[{geometry:{coordinates:[[106.64,10.75],[106.65,10.76]]},distance:100,duration:120,legs:[{steps:[{maneuver:{type:"depart",location:[106.64,10.75]},name:"Đường A",distance:100,duration:120},{maneuver:{type:"arrive",location:[106.65,10.76]},name:"",distance:0,duration:0}]}]}]})));
    vi.stubGlobal("fetch",fetch);
    const routes = await getRoutes({lat:10.75,lng:106.64,label:"a"},{lat:10.76,lng:106.65,label:"b"},"driving");
    expect(String(fetch.mock.calls[0][0])).toContain("steps=1");
    expect(routes[0].steps).toHaveLength(2);
    expect(routes[0].steps[0].instruction).toBe("Xuất phát, đi theo Đường A");
    expect(routes[0].steps[1].instruction).toBe("Đã đến nơi");
  });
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
