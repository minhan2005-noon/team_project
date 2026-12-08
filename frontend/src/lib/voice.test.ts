import { describe, expect, it } from "vitest";
import { getSpeechRecognitionConstructor, parseWaterLevelCm } from "./voice";

describe("parseWaterLevelCm", () => {
  it.each([
    ["ngập sâu 30 cm", 30],
    ["30cm", 30],
    ["nước sâu khoảng 45cm ở đường Hậu Giang", 45],
    ["ngập tới đầu gối khoảng 25 cm", 25],
    ["15 cm, xe chết máy nhiều", 15],
    ["ngập 10 cm", 10],
    ["Hậu Giang ngập 30 cm, dài 100 m", 30],
    ["sâu 0 cm", 0],
  ])("%s -> %s", (input, expected) => {
    expect(parseWaterLevelCm(input)).toBe(expected);
  });

  it.each([
    "không có số nào",
    "ngập 300 cm",
    "ngập 1000 cm",
    "ba mươi cm",
    "ngập nửa mét",
    "ngập 1 mét",
    "",
  ])("%s -> null", (input) => {
    expect(parseWaterLevelCm(input)).toBeNull();
  });
});

describe("getSpeechRecognitionConstructor", () => {
  it("trả null khi không có window (Node)", () => {
    expect(getSpeechRecognitionConstructor()).toBeNull();
  });
});
