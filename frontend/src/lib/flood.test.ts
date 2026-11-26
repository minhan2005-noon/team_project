import { afterEach, expect, it, vi } from "vitest";
import { ageOpacity, severityOf } from "./flood";
afterEach(() => vi.useRealTimers());
it.each([[14,"nhe"],[15,"vua"],[30,"vua"],[31,"nang"]])("classifies %i cm", (cm,key) => {
  expect(severityOf(Number(cm)).key).toBe(key);
});
it("fades reports across time boundaries", () => {
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  expect(ageOpacity("2026-11-26T11:30:00Z")).toBe(1);
  expect(ageOpacity("2026-11-26T11:00:00Z")).toBe(0.8);
  expect(ageOpacity("2026-11-26T06:00:00Z")).toBe(0.55);
  expect(ageOpacity("2026-11-25T12:00:00Z")).toBe(0.35);
});
