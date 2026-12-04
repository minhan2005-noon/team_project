import { afterEach, describe, expect, it, vi } from "vitest";
import { getReports, request } from "./api";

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
