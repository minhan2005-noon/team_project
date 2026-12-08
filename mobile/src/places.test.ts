import { afterEach, describe, expect, it, vi } from "vitest";
import { isUsableSuggestion, searchPlaces, suggestionToPoint } from "./places";

vi.mock("./auth", () => ({ baseURL: "https://example.test" }));

afterEach(() => vi.unstubAllGlobals());

const suggestion = {
  lat: 10.75,
  lng: 106.65,
  name: "Đường Hậu Giang",
  detail: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
  displayName: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
};

describe("tìm địa điểm", () => {
  it("chuỗi ngắn hơn 3 ký tự thì không gọi mạng", async () => {
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchPlaces("  ab ")).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gọi tuyến /api/geocode công khai kèm tọa độ tâm bản đồ, tối đa 5 gợi ý", async () => {
    const many = Array.from({ length: 7 }, (_, i) => ({ ...suggestion, lat: 10.75 + i * 0.001 }));
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(many), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const out = await searchPlaces("Hậu Giang", { lat: 10.7769, lng: 106.7009 });
    expect(out).toHaveLength(5);
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("https://example.test/api/geocode?q=H%E1%BA%ADu+Giang&lat=10.7769&lng=106.7009"),
      expect.objectContaining({ signal: expect.anything() }),
    );
  });

  it("lọc gợi ý thiếu tọa độ hoặc thiếu tên, báo lỗi tiếng Việt khi server lỗi", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify([suggestion, { ...suggestion, lat: NaN }, { ...suggestion, name: "  " }]), {
          status: 200,
        }),
      )
      .mockResolvedValueOnce(new Response('{"error":"x"}', { status: 500 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await searchPlaces("Hậu Giang")).toEqual([suggestion]);
    await expect(searchPlaces("Hậu Giang")).rejects.toThrow("Chưa tra được địa chỉ");
  });

  it("gợi ý đổi thành điểm dùng được cho tìm đường", () => {
    expect(suggestionToPoint(suggestion)).toEqual({
      lat: 10.75,
      lng: 106.65,
      label: "Đường Hậu Giang",
      detail: "Đường Hậu Giang, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
    });
    expect(isUsableSuggestion({ ...suggestion, lat: 100 })).toBe(false);
    expect(isUsableSuggestion({ ...suggestion, name: "" })).toBe(false);
  });
});
