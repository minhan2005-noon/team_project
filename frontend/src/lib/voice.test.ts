import { describe, expect, it } from "vitest";
import {
  extractVoiceFloodInfo,
  getSpeechRecognitionConstructor,
  parseSpokenWaterLevelCm,
  parseWaterLevelCm,
} from "./voice";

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

describe("parseSpokenWaterLevelCm & extractVoiceFloodInfo", () => {
  it.each<[string, number | null]>([
    ["ngập sâu 30 cm", 30],
    ["ngập 30 phân", 30],
    ["nước ngập nửa mét", 50],
    ["ngập 0,5 m", 50],
    ["ngập 0.5 mét", 50],
    ["ngập 1 mét", 100],
    ["ngập 1 mét rưỡi", 150],
    ["ngập ba mươi cm", 30],
    ["ngập hai mươi lăm phân", 25],
    ["ngập bốn lăm cm", 45],
    ["ngập một trăm cm", 100],
    ["ngập mười lăm cm", 15],
    ["đoạn đường dài 2 m", null],
    ["cách ngã tư 100 m", null],
    ["ngập 3 mét", null],
    ["ngập tới đầu gối", null],
  ])("'%s' -> %s", (input, expected) => {
    expect(parseSpokenWaterLevelCm(input)).toBe(expected);
  });

  it("trich xuat dung unitMatched va severityHint khong bia cm", () => {
    expect(extractVoiceFloodInfo("ngập tới đầu gối")).toEqual({
      waterLevelCm: null,
      unitMatched: null,
      severityHint: "nang",
    });
    expect(extractVoiceFloodInfo("ngập nửa mét, lút bánh xe")).toEqual({
      waterLevelCm: 50,
      unitMatched: "mét",
      severityHint: "nang",
    });
    expect(extractVoiceFloodInfo("nước xâm xấp mắt cá")).toEqual({
      waterLevelCm: null,
      unitMatched: null,
      severityHint: "vua",
    });
  });
});
