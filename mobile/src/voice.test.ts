import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTranscriptToReport, parseWaterLevelCm, transcribeAudio } from "./voice";
import { pickVietnameseVoice, speakText } from "./speech";

vi.mock("./auth", () => ({ baseURL: "https://example.test" }));

afterEach(() => vi.unstubAllGlobals());

describe("báo cáo bằng giọng nói", () => {
  it("tách số cm giống web: chỉ số kèm cm, tối đa 200", () => {
    expect(parseWaterLevelCm("ngập sâu 30 cm")).toBe(30);
    expect(parseWaterLevelCm("45cm ở đây")).toBe(45);
    expect(parseWaterLevelCm("ngập 25 xăng-ti-mét")).toBe(25);
    expect(parseWaterLevelCm("ba mươi cm")).toBeNull();
    expect(parseWaterLevelCm("ngập sâu 1 mét")).toBeNull();
    expect(parseWaterLevelCm("ngập sâu 250 cm")).toBeNull();
    expect(parseWaterLevelCm("không có số")).toBeNull();
    expect(parseWaterLevelCm("ngập 200 cm")).toBe(200);
  });

  it("áp bản ghi vào form: điền mức nước + thêm lời nói vào mô tả", () => {
    expect(applyTranscriptToReport("ngập sâu 30 cm ở đầu hẻm", "")).toEqual({
      waterLevelCm: 30,
      description: "(Nói: ngập sâu 30 cm ở đầu hẻm)",
    });
    expect(applyTranscriptToReport("nước lên nhanh", "Gần chợ")).toEqual({
      waterLevelCm: null,
      description: "Gần chợ\n(Nói: nước lên nhanh)",
    });
  });

  it("gửi base64 lên tuyến transcribe của server, trả về bản ghi", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ transcript: "ngập 30 cm" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await transcribeAudio("QUJD", "bao-cao.m4a")).toEqual({ transcript: "ngập 30 cm" });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.test/api/voice/transcribe",
      expect.objectContaining({ method: "POST" }),
    );
    const calls = fetchMock.mock.calls as unknown as [string, { body: string }][];
    const body = JSON.parse(String(calls[0][1].body));
    expect(body).toEqual({ audioBase64: "QUJD", filename: "bao-cao.m4a" });
  });

  it("bản ghi quá dài hoặc server lỗi thì báo lỗi tiếng Việt", async () => {
    await expect(transcribeAudio("x".repeat(2 * 1024 * 1024 + 1))).rejects.toThrow("quá dài");
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "Máy chủ bận." }), { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(transcribeAudio("QUJD")).rejects.toThrow("Máy chủ bận.");
    const emptyMock = vi.fn(async () => new Response(JSON.stringify({ transcript: "   " }), { status: 200 }));
    vi.stubGlobal("fetch", emptyMock);
    await expect(transcribeAudio("QUJD")).rejects.toThrow("Không nghe rõ");
  });
});

describe("chỉ dẫn bằng giọng nói", () => {
  it("chọn giọng tiếng Việt khi máy có, null khi máy không có", () => {
    expect(
      pickVietnameseVoice([
        { identifier: "en", language: "en-US", name: "Samantha" },
        { identifier: "vi", language: "vi-VN", name: "Linh" },
      ]),
    ).toEqual({ identifier: "vi", language: "vi-VN", name: "Linh" });
    expect(pickVietnameseVoice([{ identifier: "en", language: "en-US", name: "Samantha" }])).toBeNull();
  });

  it("tắt tiếng thì không gọi expo-speech", async () => {
    await expect(speakText("Rẽ trái", true)).resolves.toBe(true);
    await expect(speakText("   ", false)).resolves.toBe(true);
  });
});
