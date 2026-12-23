import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { getSessionMock } = vi.hoisted(() => ({
  getSessionMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: getSessionMock } },
}));

function makeReq(body: unknown, rawBody?: string) {
  return new NextRequest("http://localhost:3000/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: rawBody ?? JSON.stringify(body),
  });
}

describe("POST /api/chat", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    vi.unstubAllGlobals();
    delete process.env.GROQ_API_KEY;
  });

  async function loadRoute() {
    const mod = await import("./route");
    return mod;
  }

  it("tra 401 khi chua dang nhap", async () => {
    getSessionMock.mockResolvedValue(null);
    const { POST } = await loadRoute();
    const res = await POST(makeReq({ question: "Chào bot" }));
    expect(res.status).toBe(401);
  });

  it("tra 400 khi JSON loi hoac cau hoi rong / qua 500 ky tu", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u1" } });
    const { POST } = await loadRoute();
    expect((await POST(makeReq(null, "{invalid"))).status).toBe(400);
    expect((await POST(makeReq({ question: "   " }))).status).toBe(400);
    expect((await POST(makeReq({ question: "a".repeat(501) }))).status).toBe(400);
  });

  it("tra fallback no_key khi thieu GROQ_API_KEY", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u1" } });
    const { POST } = await loadRoute();
    const res = await POST(makeReq({ question: "Hôm nay trời mưa không?" }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; fallback: boolean; reason: string };
    expect(data).toEqual({ ok: false, fallback: true, reason: "no_key" });
  });

  it("tra 200 tren model chinh openai/gpt-oss-120b", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u1" } });
    process.env.GROQ_API_KEY = "test-key";
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(
          JSON.stringify({ choices: [{ message: { content: "Hôm nay có thể có mưa nhẹ." } }] }),
          { status: 200 },
        ),
      ),
    );
    const { POST } = await loadRoute();
    const res = await POST(makeReq({ question: "Hôm nay trời mưa không?", intent: "out_of_scope", context: "" }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; text: string; model: string };
    expect(data).toEqual({ ok: true, text: "Hôm nay có thể có mưa nhẹ.", model: "openai/gpt-oss-120b" });
  });

  it("fallback sang qwen/qwen3.8-27b khi model chinh 503 va loc the <think>", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u1" } });
    process.env.GROQ_API_KEY = "test-key";
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response("busy", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            choices: [{ message: { content: "<think>Suy nghĩ nội bộ</think>Đoạn này ngập nhẹ 15 cm." } }],
          }),
          { status: 200 },
        ),
      );
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await loadRoute();
    const res = await POST(makeReq({ question: "Đoạn này sao?", intent: "fallback", context: "" }));
    expect(res.status).toBe(200);
    const data = (await res.json()) as { ok: boolean; text: string; model: string };
    expect(data).toEqual({ ok: true, text: "Đoạn này ngập nhẹ 15 cm.", model: "qwen/qwen3.8-27b" });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("khong thu model thu hai khi loi 400 non-retryable", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u1" } });
    process.env.GROQ_API_KEY = "test-key";
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("bad request", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const { POST } = await loadRoute();
    const res = await POST(makeReq({ question: "Test", intent: "fallback", context: "" }));
    const data = (await res.json()) as { ok: boolean; fallback: boolean; reason: string };
    expect(data).toEqual({ ok: false, fallback: true, reason: "llm_unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("gioi han 10 cau/phut/nguoi (luot thu 11 tra 429)", async () => {
    getSessionMock.mockResolvedValue({ user: { id: "u-rate" } });
    const { POST } = await loadRoute();
    for (let i = 0; i < 10; i++) {
      const r = await POST(makeReq({ question: `Câu ${i}` }));
      expect(r.status).toBe(200);
    }
    const blocked = await POST(makeReq({ question: "Câu 11" }));
    expect(blocked.status).toBe(429);
  });
});
