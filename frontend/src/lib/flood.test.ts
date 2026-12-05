import { afterEach, expect, it, vi } from "vitest";
import { ageOpacity, displayAddress, distanceM, drainEstimateLine, formatDateVn, formatDistanceM, onsiteCountLines, ONSITE_RADIUS_M, severityOf } from "./flood";
afterEach(() => vi.useRealTimers());
it.each([[14,"nhe"],[15,"vua"],[30,"vua"],[31,"nang"]])("classifies %i cm", (cm,key) => {
  expect(severityOf(Number(cm)).key).toBe(key);
});
it("shows the address when present", () => {
  expect(displayAddress({ address: "Hậu Giang", latitude: 10.75, longitude: 106.65 })).toBe("Hậu Giang");
});
it("shows coordinates when the address is empty (quick report)", () => {
  expect(displayAddress({ address: "", latitude: 10.75, longitude: 106.65 })).toBe("10.75000, 106.65000");
  expect(displayAddress({ address: "   ", latitude: 10.7769, longitude: 106.7009 })).toBe("10.77690, 106.70090");
});
it("fades reports across time boundaries", () => {
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  expect(ageOpacity("2026-11-26T11:30:00Z")).toBe(1);
  expect(ageOpacity("2026-11-26T11:00:00Z")).toBe(0.8);
  expect(ageOpacity("2026-11-26T06:00:00Z")).toBe(0.55);
  expect(ageOpacity("2026-11-25T12:00:00Z")).toBe(0.35);
});
it("measures on-site distance (haversine)", () => {
  expect(ONSITE_RADIUS_M).toBe(200);
  expect(distanceM(10.75, 106.65, 10.75, 106.65)).toBe(0);
  // Cung diem, lech ~15 m ve bac (0,00013 do vi ~ 14,5 m).
  const near = distanceM(10.75, 106.65, 10.75013, 106.65);
  expect(near).toBeGreaterThan(10);
  expect(near).toBeLessThan(20);
  // Cach nhau ~1 km thi vuot xa ban kinh 200 m.
  expect(distanceM(10.75, 106.65, 10.759, 106.65)).toBeGreaterThan(900);
});
it("formats distances for display", () => {
  expect(formatDistanceM(45)).toBe("45 m");
  expect(formatDistanceM(1234)).toBe("1,2 km");
});
it("formats a Vietnamese date for the flood-zone popup", () => {
  expect(formatDateVn("2026-12-03T10:00:00.000Z")).toBe("3/12/2026");
  expect(formatDateVn("khong-phai-ngay")).toBe("");
});
it("shows on-site confirmation counts only when someone confirmed", () => {
  expect(onsiteCountLines({})).toEqual([]);
  expect(onsiteCountLines({ onsiteConfirmCount: 0, onsiteClearedCount: 0 })).toEqual([]);
  expect(onsiteCountLines({ onsiteConfirmCount: 3 })).toEqual([
    "✓ 3 người xác nhận đang ngập tại chỗ",
  ]);
  expect(onsiteCountLines({ onsiteConfirmCount: 2, onsiteClearedCount: 1 })).toEqual([
    "✓ 2 người xác nhận đang ngập tại chỗ",
    "1 người báo đã rút nước",
  ]);
});
it("shows the drain-time estimate only when the server has one", () => {
  expect(drainEstimateLine(4)).toBe("Dự kiến rút trong ~4 giờ (ước lượng)");
  expect(drainEstimateLine(2.5)).toBe("Dự kiến rút trong ~2,5 giờ (ước lượng)");
  expect(drainEstimateLine(null)).toBe(null);
  expect(drainEstimateLine(undefined)).toBe(null);
  expect(drainEstimateLine(0)).toBe(null);
  expect(drainEstimateLine(-1)).toBe(null);
});
