import { describe, expect, it } from "vitest";
import { isValidVietnamesePhone, normalizeVietnamesePhone } from "./phone";

describe("normalizeVietnamesePhone", () => {
  it("giữ nguyên số đã chuẩn", () => {
    expect(normalizeVietnamesePhone("0901234567")).toBe("0901234567");
  });
  it("+84 901 234 567 -> 0901234567", () => {
    expect(normalizeVietnamesePhone("+84 901 234 567")).toBe("0901234567");
  });
  it("+84901234567 -> 0901234567", () => {
    expect(normalizeVietnamesePhone("+84901234567")).toBe("0901234567");
  });
});

describe("isValidVietnamesePhone", () => {
  it.each([
    ["0901234567", true],
    ["090 123 4567", true],
    ["090.123.4567", true],
    ["+84 901 234 567", true],
    ["+84901234567", true],
    ["0123456789", false],
    ["090123456", false],
    ["09012345678", false],
    ["090123456a", false],
    ["", false],
  ])("%s -> %s", (input, expected) => {
    expect(isValidVietnamesePhone(input)).toBe(expected);
  });
});
