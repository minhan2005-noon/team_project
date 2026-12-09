import { describe, expect, it, vi } from "vitest";
import {
  ARRIVAL_M,
  ARRIVAL_ROUTE_END_M,
  arrivalInfo,
  bestRouteTag,
  buildSteps,
  buildTurnInstruction,
  crossedFloods,
  DEEP_FLOOD_CM,
  distanceToRouteM,
  floodBufferM,
  formatDistance,
  formatDuration,
  isArrived,
  isSamePlace,
  OFF_ROUTE_M,
  rankRoutes,
  routeMaxDepthCm,
  severityKey,
} from "./routing";

/* routing.ts import baseURL tu ./auth — mock de khoi keo module native vao vitest. */
vi.mock("./auth", () => ({ baseURL: "https://example.test" }));

describe("tìm đường tránh ngập", () => {
  it("ngưỡng mức độ giống web: <15 nhẹ, 15–30 vừa, >30 nặng", () => {
    expect(severityKey(14)).toBe("nhe");
    expect(severityKey(15)).toBe("vua");
    expect(severityKey(30)).toBe("vua");
    expect(severityKey(31)).toBe("nang");
    // Dem siet chat tu 09/12/2026 (60/100/150 m): diem cach tuyen
    // ~44 m (duong song song) khong duoc tinh la di qua nua.
    expect(floodBufferM(10)).toBe(20);
    expect(floodBufferM(20)).toBe(30);
    expect(floodBufferM(45)).toBe(40);
  });

  it("đường đi qua điểm ngập trong vùng đệm thì bị tính là đi qua", () => {
    // Tuyến dọc kinh tuyến 106.65, từ vĩ 10.75 tới 10.76.
    const geometry: [number, number][] = [
      [10.75, 106.65],
      [10.76, 106.65],
    ];
    // Điểm cách tuyến ~16 m, ngập nhẹ (đệm 20 m) -> đi qua.
    const near = { latitude: 10.755, longitude: 106.65015, waterLevelCm: 10 };
    // Điểm cách tuyến ~170 m, ngập nặng (đệm 40 m) -> không đi qua.
    const far = { latitude: 10.755, longitude: 106.6516, waterLevelCm: 45 };
    expect(crossedFloods(geometry, [near, far])).toEqual([near]);
    expect(distanceToRouteM(10.755, 106.65015, geometry)).toBeGreaterThan(10);
    expect(distanceToRouteM(10.755, 106.65015, geometry)).toBeLessThan(25);
    expect(distanceToRouteM(10.755, 106.65, geometry)).toBeLessThan(1);
  });

  it("điểm ngập cách tuyến 44 m (đường song song) không còn tính là đi qua", () => {
    // Ca user bao 09/12/2026: bao cach duong ~44 m van bi tinh.
    // 0,0004 do kinh do o vi do 10,75 ~44 m.
    const geometry: [number, number][] = [
      [10.75, 106.65],
      [10.76, 106.65],
    ];
    const at44 = (waterLevelCm: number) => ({ latitude: 10.755, longitude: 106.6504, waterLevelCm });
    expect(crossedFloods(geometry, [at44(5)])).toEqual([]);
    expect(crossedFloods(geometry, [at44(20)])).toEqual([]);
    expect(crossedFloods(geometry, [at44(80)])).toEqual([]);
    // Diem that tren tuyen (15 m) van tinh; diem nang 35 m van tinh (dem 40 m).
    expect(crossedFloods(geometry, [{ latitude: 10.755, longitude: 106.65014, waterLevelCm: 5 }])).toHaveLength(1);
    expect(crossedFloods(geometry, [{ latitude: 10.755, longitude: 106.65032, waterLevelCm: 80 }])).toHaveLength(1);
  });

  it("điểm đi trùng điểm đến thì cùng một chỗ (dưới 25 m)", () => {
    const benThanh = { lat: 10.7757, lng: 106.7009 };
    expect(isSamePlace(benThanh, { lat: 10.7757, lng: 106.7009 })).toBe(true);
    expect(isSamePlace(benThanh, { lat: 10.7758, lng: 106.7009 })).toBe(true);
    expect(isSamePlace(benThanh, { lat: 10.7766, lng: 106.7009 })).toBe(false);
  });

  it("tuyến tốt nhất qua nước sâu không gắn nhãn 'tốt nhất'", () => {
    const base = { geometry: [[10.75, 106.65], [10.76, 106.65]] as [number, number][], distanceM: 1000, durationS: 120, steps: [] };
    const mk = (crossed: { latitude: number; longitude: number; waterLevelCm: number }[], isBest: boolean) => ({ ...base, crossed, isBest });
    expect(bestRouteTag(mk([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 5 }], true))).toBe("tốt nhất");
    expect(bestRouteTag(mk([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 80 }], true))).toBe("ít ngập nhất");
    expect(bestRouteTag(mk([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 50 }], true))).toBe("ít ngập nhất");
    expect(bestRouteTag(mk([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 49 }], true))).toBe("tốt nhất");
    expect(bestRouteTag(mk([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 80 }], false))).toBe("");
    expect(routeMaxDepthCm([{ latitude: 10.755, longitude: 106.65, waterLevelCm: 80 }])).toBe(80);
  });

  it("arrivalInfo cho biết đến bằng ghim hay bằng cuối tuyến + còn cách ghim bao xa", () => {
    // Tuyen ket thuc cach ghim 118 m (giong dich giua ho).
    const dest = { lat: 10.75, lng: 106.65 };
    const geometry: [number, number][] = [[10.74, 106.65], [10.75106, 106.65]];
    const atEnd = arrivalInfo(10.75106, 106.65, dest, geometry);
    expect(atEnd?.arrived).toBe(true);
    expect(atEnd?.via).toBe("routeEnd");
    expect(atEnd?.remainingM).toBeGreaterThan(110);
    expect(atEnd?.remainingM).toBeLessThan(125);
    const atPin = arrivalInfo(10.75027, 106.65, dest, geometry);
    expect(atPin?.via).toBe("pin");
    expect(atPin?.remainingM).toBeLessThan(50);
    expect(arrivalInfo(10.75, 106.651, dest, geometry)).toBe(null);
  });

  it("xếp hạng: tuyến tránh ngập nặng thắng tuyến ngắn hơn", () => {
    const bad = { geometry: [[10.75, 106.65], [10.76, 106.65]] as [number, number][], distanceM: 1000, durationS: 120, steps: [] };
    const good = { geometry: [[10.75, 106.66], [10.76, 106.66]] as [number, number][], distanceM: 1500, durationS: 180, steps: [] };
    const reports = [{ latitude: 10.755, longitude: 106.65, waterLevelCm: 45 }];
    const ranked = rankRoutes([bad, good], reports);
    expect(ranked[0].isBest).toBe(true);
    expect(ranked[0].distanceM).toBe(1500);
    expect(ranked[0].crossed).toEqual([]);
    expect(ranked[1].crossed).toHaveLength(1);
  });

  it("tuyến qua 1 điểm ngập sâu (80 cm) không thắng tuyến chỉ qua nước nông", () => {
    // Tuyen A qua 1 diem 80 cm (3 diem nang), tuyen B qua 4 diem 5 cm (4 diem):
    // tong diem cua A thap hon nhung muc sau nhat 80 cm phai loai A khoi vi tri dau.
    const deep = { geometry: [[10.75, 106.65], [10.76, 106.65]] as [number, number][], distanceM: 1000, durationS: 120, steps: [] };
    const shallow = { geometry: [[10.75, 106.66], [10.76, 106.66]] as [number, number][], distanceM: 1500, durationS: 180, steps: [] };
    const reports = [
      { latitude: 10.755, longitude: 106.65, waterLevelCm: 80 },
      { latitude: 10.752, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.754, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.756, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.758, longitude: 106.66, waterLevelCm: 5 },
    ];
    const ranked = rankRoutes([deep, shallow], reports);
    expect(ranked[0].isBest).toBe(true);
    expect(ranked[0].distanceM).toBe(1500);
    expect(ranked[0].crossed).toHaveLength(4);
    expect(ranked[1].crossed).toHaveLength(1);
  });

  it("ngưỡng nước sâu là 50 cm: 50 cm tính là sâu, 49 cm không", () => {
    expect(DEEP_FLOOD_CM).toBe(50);
    const one = { geometry: [[10.75, 106.65], [10.76, 106.65]] as [number, number][], distanceM: 1000, durationS: 120, steps: [] };
    const four = { geometry: [[10.75, 106.66], [10.76, 106.66]] as [number, number][], distanceM: 1500, durationS: 180, steps: [] };
    const fourShallow = [
      { latitude: 10.752, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.754, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.756, longitude: 106.66, waterLevelCm: 5 },
      { latitude: 10.758, longitude: 106.66, waterLevelCm: 5 },
    ];
    // 1 diem 50 cm (3 diem) thua 4 diem 5 cm (4 diem) vi sau.
    expect(rankRoutes([one, four], [{ latitude: 10.755, longitude: 106.65, waterLevelCm: 50 }, ...fourShallow])[0].distanceM).toBe(1500);
    // 1 diem 49 cm (3 diem) van thang 4 diem 5 cm (4 diem) vi chua sau.
    expect(rankRoutes([one, four], [{ latitude: 10.755, longitude: 106.65, waterLevelCm: 49 }, ...fourShallow])[0].distanceM).toBe(1000);
  });

  it("cùng mức rủi ro thì chọn tuyến nhanh hơn, không phải tuyến ngắn hơn", () => {
    // 2 km mat 30 phut thua 3 km mat 10 phut khi cung muc rui ro.
    const geometry: [number, number][] = [[10.75, 106.65], [10.76, 106.65]];
    const ranked = rankRoutes([
      { geometry, distanceM: 2000, durationS: 1800, steps: [] },
      { geometry, distanceM: 3000, durationS: 600, steps: [] },
    ], []);
    expect(ranked[0].durationS).toBe(600);
    expect(ranked[0].distanceM).toBe(3000);
  });

  it("ngưỡng lệch tuyến và đến nơi đều là 50 m", () => {
    expect(OFF_ROUTE_M).toBe(50);
    expect(ARRIVAL_M).toBe(50);
    expect(ARRIVAL_ROUTE_END_M).toBe(50);
  });

  it("đã đến nơi khi ở đúng cuối tuyến dù ghim đích còn cách 118 m", () => {
    // Tuyen ket thuc cach ghim 118 m (giong dich giua ho).
    const dest = { lat: 10.75, lng: 106.65 };
    const geometry: [number, number][] = [[10.74, 106.65], [10.75106, 106.65]];
    expect(isArrived(10.75106, 106.65, dest, geometry)).toBe(true);
    expect(isArrived(10.75027, 106.65, dest, geometry)).toBe(true);
    expect(isArrived(10.75, 106.651, dest, geometry)).toBe(false);
    expect(isArrived(10.75, 106.651, dest, [])).toBe(false);
  });

  it("hiển thị khoảng cách và thời gian gọn", () => {
    expect(formatDistance(450)).toBe("450 m");
    expect(formatDistance(2500)).toBe("2,5 km");
    expect(formatDuration(300)).toBe("5 phút");
    expect(formatDuration(3900)).toBe("1 giờ 5 phút");
  });
});

describe("chỉ dẫn rẽ bằng tiếng Việt", () => {
  it("dịch đúng các loại thao tác OSRM", () => {
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "left" }, name: "Đường Hậu Giang" })).toBe(
      "Rẽ trái vào Đường Hậu Giang",
    );
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "right" }, name: "" })).toBe("Rẽ phải");
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "slight left" }, name: "Đường A" })).toBe(
      "Rẽ nhẹ sang trái vào Đường A",
    );
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "sharp right" }, name: "" })).toBe(
      "Rẽ gấp sang phải",
    );
    expect(buildTurnInstruction({ maneuver: { type: "turn", modifier: "uturn" }, name: "Đường A" })).toBe("Quay đầu xe");
    expect(buildTurnInstruction({ maneuver: { type: "continue" }, name: "" })).toBe("Đi thẳng");
    expect(buildTurnInstruction({ maneuver: { type: "arrive" }, name: "" })).toBe("Đã đến nơi");
    expect(buildTurnInstruction({ maneuver: { type: "depart" }, name: "Đường Hậu Giang" })).toBe(
      "Xuất phát, đi theo Đường Hậu Giang",
    );
    expect(buildTurnInstruction({ maneuver: { type: "roundabout" }, name: "Đường B" })).toBe(
      "Vào vòng xoay, ra ở Đường B",
    );
  });

  it("ghép các bước OSRM thành danh sách có tọa độ và câu chỉ dẫn", () => {
    const steps = buildSteps([
      {
        steps: [
          { maneuver: { type: "depart", location: [106.65, 10.75] }, name: "Đường A", distance: 100, duration: 20 },
          { maneuver: { type: "turn", modifier: "left", location: [106.651, 10.751] }, name: "Đường B", distance: 200, duration: 40 },
          { maneuver: { type: "arrive", location: [106.652, 10.752] }, name: "", distance: 0, duration: 0 },
          { maneuver: { type: "turn", modifier: "right" }, name: "Đường C" },
        ],
      },
    ]);
    // Bước thiếu maneuver.location thì bỏ (không biết đọc ở đâu).
    expect(steps).toHaveLength(3);
    expect(steps[0]).toEqual({ at: [10.75, 106.65], instruction: "Xuất phát, đi theo Đường A", distanceM: 100, durationS: 20 });
    expect(steps[1].instruction).toBe("Rẽ trái vào Đường B");
    expect(steps[2].instruction).toBe("Đã đến nơi");
  });
});
