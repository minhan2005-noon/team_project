import { describe, expect, it } from "vitest";
import { gpsErrorKind, shouldRetryGpsWatch } from "./gps";

describe("gpsErrorKind", () => {
  it("ma 1 la tu choi quyen", () => {
    expect(gpsErrorKind(1)).toBe("denied");
  });
  it("ma 3 la het thoi gian", () => {
    expect(gpsErrorKind(3)).toBe("timeout");
  });
  it("ma 2 la khong lay duoc vi tri", () => {
    expect(gpsErrorKind(2)).toBe("unavailable");
  });
  it("ma la coi nhu khong lay duoc vi tri", () => {
    expect(gpsErrorKind(99)).toBe("unavailable");
  });
});

describe("shouldRetryGpsWatch", () => {
  it("het thoi gian thi thu lai lan 1 va lan 2", () => {
    expect(shouldRetryGpsWatch(3, 0)).toBe(true);
    expect(shouldRetryGpsWatch(3, 1)).toBe(true);
  });
  it("het thoi gian lan 3 thi dung thu lai", () => {
    expect(shouldRetryGpsWatch(3, 2)).toBe(false);
  });
  it("tu choi quyen thi khong thu lai", () => {
    expect(shouldRetryGpsWatch(1, 0)).toBe(false);
  });
  it("khong lay duoc vi tri thi khong thu lai ngay", () => {
    expect(shouldRetryGpsWatch(2, 0)).toBe(false);
  });
});
