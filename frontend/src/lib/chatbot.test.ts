import { afterEach, describe, expect, it, vi } from "vitest";
import { answerChat, detectIntent, parseRouteTo } from "./chatbot";
import type { ChatContext } from "./chatbot";

afterEach(() => vi.unstubAllGlobals());

const ctx: ChatContext = { reports: [], visibleReports: [] };

/* Gia lap: /api/geocode tra cho Binh Tay (dinh dang PlaceSuggestion moi),
   OSRM tra 1 duong thang tu vi tri nguoi dung toi cho Binh Tay. */
function mockFetchForRoute() {
  const fetch = vi.fn(async (url: string) => {
    if (url.includes("/api/geocode")) {
      return new Response(
        JSON.stringify([
          {
            lat: 10.7475,
            lng: 106.6413,
            name: "Chợ Bình Tây",
            detail: "Chợ Bình Tây, Quận 6, TP.HCM",
            displayName: "Chợ Bình Tây, Quận 6, TP.HCM",
          },
        ]),
      );
    }
    if (url.includes("/api/map/route")) {
      return new Response(
        JSON.stringify({
          routes: [
            { geometry: { coordinates: [[106.64, 10.75], [106.6413, 10.7475]] }, distance: 500, duration: 300 },
          ],
        }),
      );
    }
    throw new Error("unexpected fetch: " + url);
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

function mockGeolocation(lat = 10.75, lng = 106.64) {
  vi.stubGlobal("navigator", {
    geolocation: {
      getCurrentPosition: (ok: (pos: { coords: { latitude: number; longitude: number } }) => void) =>
        ok({ coords: { latitude: lat, longitude: lng } }),
    },
  });
  vi.stubGlobal("window", {
    setTimeout: (fn: (...args: unknown[]) => void, ms?: number) => setTimeout(fn, ms) as unknown as number,
    clearTimeout: (id: number) => clearTimeout(id),
  });
}

describe("chi duong tranh ngap toi 1 diem (khong co diem di)", () => {
  it("tach duoc diem den tu cau 'chi duong tranh ngap toi cho Binh Tay'", () => {
    expect(parseRouteTo("Chỉ đường tránh ngập tới chợ Bình Tây")).toBe("cho binh tay");
    expect(parseRouteTo("chỉ đường tới chợ Bình Tây")).toBe("cho binh tay");
    expect(parseRouteTo("đi tới chợ Bình Tây")).toBe("cho binh tay");
  });

  it("nhan dung y dinh flood_route_to", () => {
    expect(detectIntent("Chỉ đường tránh ngập tới chợ Bình Tây")).toBe("flood_route_to");
  });

  it("dung vi tri cua toi lam diem di va ve tuyen tranh ngap len ban do", async () => {
    mockFetchForRoute();
    mockGeolocation();
    const reply = await answerChat("Chỉ đường tránh ngập tới chợ Bình Tây", ctx, {});
    expect(reply.action?.routeTo?.label).toContain("Bình Tây");
    expect(reply.action?.routeFrom?.label).toBe("Vị trí của bạn");
    expect(reply.text).toContain("tránh được các điểm ngập");
  });

  it("khong lay duoc vi tri thi hoi diem di thay vi doan mo", async () => {
    mockFetchForRoute();
    vi.stubGlobal("navigator", {});
    const reply = await answerChat("Chỉ đường tránh ngập tới chợ Bình Tây", ctx, {});
    expect(reply.action).toBeUndefined();
    expect(reply.text).toContain("Bạn đang ở đâu");
  });
});

describe("chi go ten dia diem (vd 'quan 6 ?')", () => {
  it("hieu la hoi ngap o khu vuc do, khong roi ve fallback", () => {
    expect(detectIntent("Quận 6 ?")).toBe("flood_area");
    expect(detectIntent("Quận 6")).toBe("flood_area");
    expect(detectIntent("chợ Bình Tây")).toBe("flood_area");
  });
});
