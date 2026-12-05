import { afterEach, expect, it, vi } from "vitest";
import { fetchFloodZones, postOnsiteConfirm, reportRequest } from "./reports";
afterEach(() => vi.unstubAllGlobals());
it("explains expired sessions", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("{}", {status:401})));
  await expect(reportRequest()).rejects.toThrow("Phiên đăng nhập đã hết hạn");
});
it("preserves validation feedback", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({error:"Mức nước không hợp lệ"}), {status:400})));
  await expect(reportRequest("", "POST", {})).rejects.toThrow("Mức nước không hợp lệ");
});
it("accepts an empty delete response", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, {status:204})));
  await expect(reportRequest("/id", "DELETE")).resolves.toBeUndefined();
});
it("handles HTML errors from an upstream service", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<h1>Unavailable</h1>", {status:503})));
  await expect(reportRequest()).rejects.toThrow("Yêu cầu chưa thành công");
});
it("posts an on-site confirmation with verdict and GPS coordinates", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ report: { id: "r1", onsiteConfirmCount: 1 } }), { status: 201 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  await expect(postOnsiteConfirm("r1", "CONFIRM", 10.75, 106.65)).resolves.toEqual({
    report: { id: "r1", onsiteConfirmCount: 1 },
  });
  expect(fetchMock).toHaveBeenCalledWith(
    "/api/reports/r1/onsite-confirm",
    expect.objectContaining({
      method: "POST",
      body: JSON.stringify({ verdict: "CONFIRM", latitude: 10.75, longitude: 106.65 }),
    }),
  );
});
it("surfaces the server message when too far from the point", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ error: "Bạn cần đứng gần điểm ngập mới xác nhận được." }), { status: 400 }),
  ));
  await expect(postOnsiteConfirm("r1", "CLEARED", 10.8, 106.7)).rejects.toThrow(
    "Bạn cần đứng gần điểm ngập mới xác nhận được.",
  );
});
it("fetches flood-prone zones from the public endpoint", async () => {
  const fetchMock = vi.fn().mockResolvedValue(
    new Response(JSON.stringify({ zones: [{ centerLat: 10.75, centerLng: 106.65, radiusM: 120, count: 3, lastAt: "2026-12-03T10:00:00.000Z", streets: ["Đường A"] }] }), { status: 200 }),
  );
  vi.stubGlobal("fetch", fetchMock);
  await expect(fetchFloodZones()).resolves.toEqual({
    zones: [{ centerLat: 10.75, centerLng: 106.65, radiusM: 120, count: 3, lastAt: "2026-12-03T10:00:00.000Z", streets: ["Đường A"] }],
  });
  expect(fetchMock).toHaveBeenCalledWith("/api/flood-zones", expect.objectContaining({ method: "GET" }));
});
