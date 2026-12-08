import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchRainForecast, fetchRainForecastAt } from "./rainForecast";

function meteoBody() {
  const t1 = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16);
  const t2 = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16);
  return {
    hourly: {
      time: [t1, t2],
      precipitation_probability: [10, 70],
      precipitation: [0, 2.5],
    },
  };
}

describe("fetchRainForecastAt", () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(meteoBody()), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("gọi Open-Meteo đúng tọa độ được truyền (Đà Nẵng, không phải TP.HCM)", async () => {
    const f = await fetchRainForecastAt(16.07, 108.22, 6);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("latitude=16.07");
    expect(url).toContain("longitude=108.22");
    expect(f.hours).toHaveLength(2);
  });

  it("gọi lại cùng tọa độ thì dùng cache, không gọi API nữa", async () => {
    await fetchRainForecastAt(16.05, 108.2, 6);
    await fetchRainForecastAt(16.05, 108.2, 6);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("đổi tọa độ thì gọi API lại", async () => {
    await fetchRainForecastAt(11.94, 108.46, 6);
    await fetchRainForecastAt(21.03, 105.85, 6);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[1][0])).toContain("latitude=21.03");
  });

  it("fetchRainForecast mặc định vẫn là TP.HCM", async () => {
    await fetchRainForecast(6);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("latitude=10.8231");
    expect(url).toContain("longitude=106.6297");
  });

  it("Open-Meteo lỗi thì ném lỗi để component hiện 'chưa tải được'", async () => {
    fetchMock.mockResolvedValueOnce(new Response("{}", { status: 500 }));
    await expect(fetchRainForecastAt(9.18, 105.15, 6)).rejects.toThrow();
  });
});
