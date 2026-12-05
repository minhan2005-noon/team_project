import { afterEach, describe, expect, it, vi } from "vitest";
import { drainEstimateLine, getDigest, getFloodZones, getReports, onsiteCountLines, postOnsiteConfirm, request, zoneLines } from "./api";

vi.mock("./auth", () => ({ baseURL: "https://example.test", authClient: { getCookie: async () => "better-auth.session_token=abc" } }));

afterEach(() => vi.unstubAllGlobals());

describe("kết nối API", () => {
  it("gửi cookie và nội dung JSON theo hợp đồng API", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ report: { id: "1" } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await request("/api/reports", "POST", { address: "A" });
    expect(fetchMock).toHaveBeenCalledWith("https://example.test/api/reports", expect.objectContaining({
      method: "POST", credentials: "omit", headers: { Cookie: "better-auth.session_token=abc", "Content-Type": "application/json" }, body: '{"address":"A"}',
    }));
  });

  it("lấy hết các trang báo cáo", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(JSON.stringify({ reports: [{ id: "1" }], nextCursor: "next cursor" }))).mockResolvedValueOnce(new Response(JSON.stringify({ reports: [{ id: "2" }], nextCursor: null })));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getReports()).toEqual([{ id: "1" }, { id: "2" }]);
    expect(fetchMock.mock.calls[1][0]).toContain("cursor=next+cursor");
  });

  it("báo phiên hết hạn và xử lý phản hồi 204", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("{}", { status: 401 })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(request("/api/reports")).rejects.toThrow("Phiên đăng nhập đã hết hạn");
    await expect(request("/api/reports/1", "DELETE")).resolves.toBeUndefined();
  });
});

describe("xác nhận tại chỗ", () => {
  it("gửi xác nhận kèm loại và tọa độ GPS", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ report: { id: "r1", onsiteConfirmCount: 1 } }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(postOnsiteConfirm("r1", "CONFIRM", 10.75, 106.65)).resolves.toEqual({
      report: { id: "r1", onsiteConfirmCount: 1 },
    });
    expect(fetchMock).toHaveBeenCalledWith(
      "https://example.test/api/reports/r1/onsite-confirm",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ verdict: "CONFIRM", latitude: 10.75, longitude: 106.65 }),
      }),
    );
  });

  it("chỉ hiện dòng số lượt khi có người xác nhận", () => {
    expect(onsiteCountLines({ onsiteConfirmCount: 0, onsiteClearedCount: 0 })).toEqual([]);
    expect(onsiteCountLines({ onsiteConfirmCount: 3, onsiteClearedCount: 0 })).toEqual([
      "✓ 3 người xác nhận đang ngập tại chỗ",
    ]);
    expect(onsiteCountLines({ onsiteConfirmCount: 2, onsiteClearedCount: 1 })).toEqual([
      "✓ 2 người xác nhận đang ngập tại chỗ",
      "1 người báo đã rút nước",
    ]);
  });
});

describe("vùng hay ngập", () => {
  it("lấy danh sách vùng từ tuyến công khai", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ zones: [{ centerLat: 10.75, centerLng: 106.65, radiusM: 120, count: 3, lastAt: "2026-12-03T10:00:00.000Z", streets: ["Đường A"] }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getFloodZones()).toEqual([
      { centerLat: 10.75, centerLng: 106.65, radiusM: 120, count: 3, lastAt: "2026-12-03T10:00:00.000Z", streets: ["Đường A"] },
    ]);
    expect(fetchMock).toHaveBeenCalledWith("https://example.test/api/flood-zones", expect.objectContaining({ method: "GET" }));
  });

  it("hiện ngày gần nhất, tên đường và dòng giải thích vùng từng ngập", () => {
    expect(zoneLines({ centerLat: 10.75, centerLng: 106.65, radiusM: 120, count: 3, lastAt: "2026-12-03T10:00:00.000Z", streets: ["Đường A", "Đường B"] })).toEqual([
      "Lần gần nhất: 3/12/2026",
      "Đường: Đường A, Đường B",
      "Vùng từng ngập nhiều lần, không phải đang ngập lúc này.",
    ]);
    expect(zoneLines({ centerLat: 10.75, centerLng: 106.65, radiusM: 50, count: 4, lastAt: "2026-12-01T10:00:00.000Z", streets: [] })).toEqual([
      "Lần gần nhất: 1/12/2026",
      "Vùng từng ngập nhiều lần, không phải đang ngập lúc này.",
    ]);
  });
});

describe("dự báo rút nước", () => {
  it("chỉ hiện dòng ước lượng khi server có số", () => {
    expect(drainEstimateLine(4)).toBe("Dự kiến rút trong ~4 giờ (ước lượng)");
    expect(drainEstimateLine(2.5)).toBe("Dự kiến rút trong ~2,5 giờ (ước lượng)");
    expect(drainEstimateLine(null)).toBe(null);
    expect(drainEstimateLine(undefined)).toBe(null);
    expect(drainEstimateLine(0)).toBe(null);
    expect(drainEstimateLine(-1)).toBe(null);
  });
});

describe("bản tin ngập buổi sáng", () => {
  it("lấy bản tin hôm nay từ tuyến công khai", async () => {
    const digest = {
      date: "2026-12-05",
      summary: "Hôm nay chưa có báo cáo ngập nào. Hôm nay ít mưa, khả năng mưa cao nhất 10%.",
      districts: [],
      worstStreet: null,
      worstLevelCm: null,
      rainOutlook: "Hôm nay ít mưa, khả năng mưa cao nhất 10%.",
      generatedAt: "2026-12-05T00:30:00.000Z",
      ai: false,
    };
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ digest }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await getDigest()).toEqual(digest);
    expect(fetchMock).toHaveBeenCalledWith("https://example.test/api/digest", expect.objectContaining({ method: "GET" }));
  });
});
