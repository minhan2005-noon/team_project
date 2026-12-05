import { afterEach, expect, it, vi } from "vitest";
import { ageOpacity, displayAddress, severityOf } from "./flood";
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
