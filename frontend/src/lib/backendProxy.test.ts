import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: vi.fn(async () => ({ user: { id: "user-1", role: "MEMBER" } })) } } }));
import { proxyToBackend } from "./backendProxy";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("proxy API cho mobile", () => {
  it("yêu cầu native: gửi định danh qua header nội bộ, không chuyển cookie phiên sang backend", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example");
    vi.stubEnv("INTERNAL_API_SECRET", "test-secret");
    const fetchMock = vi.fn(async (_url: URL, _options: RequestInit) => new Response(JSON.stringify({ ok: true }), { status: 201 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await proxyToBackend(new NextRequest("https://app.example/api/reports", {
      method: "POST", headers: { cookie: "better-auth.session_token=abc", "content-type": "application/json" }, body: JSON.stringify({ address: "A" }),
    }), "/api/reports");
    expect(response.status).toBe(201);
    expect(fetchMock).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({
      headers: expect.objectContaining({ "x-authenticated-user-id": "user-1", "x-authenticated-user-role": "MEMBER" }),
    }));
    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty("cookie");
  });

  it("vẫn từ chối yêu cầu web khác origin", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://app.example");
    const fetchMock = vi.fn(); vi.stubGlobal("fetch", fetchMock);
    const response = await proxyToBackend(new NextRequest("https://app.example/api/reports", {
      method: "POST", headers: { origin: "https://attacker.example", "content-type": "application/json" }, body: "{}",
    }), "/api/reports");
    expect(response.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
