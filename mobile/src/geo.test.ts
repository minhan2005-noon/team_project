import { describe, expect, it } from "vitest";
import { distanceM, formatDistanceM, ONSITE_RADIUS_M } from "./geo";

describe("xác nhận tại chỗ", () => {
  it("bán kính chấp nhận là 200 m", () => {
    expect(ONSITE_RADIUS_M).toBe(200);
  });

  it("đo khoảng cách haversine", () => {
    expect(distanceM(10.75, 106.65, 10.75, 106.65)).toBe(0);
    // Cùng điểm, lệch ~15 m về bắc (0,00013 độ vĩ ~ 14,5 m).
    const near = distanceM(10.75, 106.65, 10.75013, 106.65);
    expect(near).toBeGreaterThan(10);
    expect(near).toBeLessThan(20);
    // Cách nhau ~1 km thì vượt xa bán kính 200 m.
    expect(distanceM(10.75, 106.65, 10.759, 106.65)).toBeGreaterThan(900);
  });

  it("hiển thị khoảng cách gọn", () => {
    expect(formatDistanceM(45)).toBe("45 m");
    expect(formatDistanceM(1234)).toBe("1,2 km");
  });
});
