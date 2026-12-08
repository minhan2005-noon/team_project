import { beforeEach, describe, expect, it, vi } from "vitest";
import { digestDateKey } from "@/lib/digest";

const { findUniqueMock, upsertMock } = vi.hoisted(() => ({
  findUniqueMock: vi.fn(),
  upsertMock: vi.fn(),
}));

vi.mock("@/lib/prisma", () => ({
  prisma: { dailyDigest: { findUnique: findUniqueMock, upsert: upsertMock } },
}));

/* Ca user bao 08/12/2026: ban tin noi diem 15 cm (tao 05/12) la "hom
   nay", trong khi diem tao dung 08/12 la 80 cm. Ngay chay test duoc
   tinh dong de test khong phu thuoc ngay co dinh. */
function todayKey() {
  return digestDateKey(new Date());
}

function daysAgoKey(n: number) {
  const d = new Date(Date.now() - n * 24 * 3600 * 1000);
  return digestDateKey(d);
}

function report(address: string, waterLevelCm: number, createdAt: string) {
  return {
    id: `${address}-${waterLevelCm}`,
    address,
    waterLevelCm,
    createdAt,
    latitude: 10.75,
    longitude: 106.65,
    status: "ACTIVE",
  };
}

function rainPayload() {
  const t1 = new Date(Date.now() + 3600 * 1000).toISOString().slice(0, 16);
  const t2 = new Date(Date.now() + 2 * 3600 * 1000).toISOString().slice(0, 16);
  return {
    hourly: {
      time: [t1, t2],
      precipitation_probability: [10, 20],
      precipitation: [0, 0.5],
    },
  };
}

describe("GET /api/digest — chỉ đếm báo cáo đúng ngày, bản tin cũ tự tạo lại", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.resetModules();
    delete process.env.GROQ_API_KEY;
    delete process.env.BACKEND_URL;
    delete process.env.INTERNAL_API_SECRET;
  });

  async function loadRoute() {
    const mod = await import("./route");
    return mod.GET;
  }

  function mockFetch(reports: unknown[]) {
    const fetchMock = vi.fn(async (url: unknown) => {
      const u = String(url);
      if (u.includes("api.open-meteo.com")) {
        return new Response(JSON.stringify(rainPayload()), { status: 200 });
      }
      if (u.includes("/api/reports")) {
        return new Response(JSON.stringify({ reports, nextCursor: null }), { status: 200 });
      }
      return new Response("{}", { status: 404 });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it("bản tin ngày hôm nay chỉ nêu điểm 80 cm tạo hôm nay, không nêu điểm 15 cm tạo 3 hôm trước", async () => {
    const key = todayKey();
    const old15 = report("Đường Hậu Giang, Quận 6", 15, `${daysAgoKey(3)}T03:00:00.000Z`);
    const new80 = report("Đường Lê Lai, Quận 1", 80, `${key}T03:00:00.000Z`);
    mockFetch([new80, old15]);
    findUniqueMock.mockResolvedValue(null);
    upsertMock.mockResolvedValue({});

    const GET = await loadRoute();
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { digest: { summary: string; worstLevelCm: number | null } };
    expect(data.digest.worstLevelCm).toBe(80);
    expect(data.digest.summary).toContain("80 cm");
    expect(data.digest.summary).not.toContain("15 cm");
  });

  it("bản tin đã lưu từ sáng tự tạo lại khi có báo cáo mới trong ngày", async () => {
    const key = todayKey();
    const old15 = report("Đường Hậu Giang, Quận 6", 15, `${daysAgoKey(3)}T03:00:00.000Z`);
    const new80 = report("Đường Lê Lai, Quận 1", 80, `${key}T03:00:00.000Z`);
    mockFetch([new80, old15]);
    // Bản tin đã lưu lúc 07:00 giờ VN, chỉ có điểm cũ (bản lỗi).
    findUniqueMock.mockResolvedValue({
      date: key,
      content: {
        date: key,
        summary: "Hôm nay có 1 điểm ngập mới được báo. Ngập nặng nhất ở Đường Hậu Giang, Quận 6 (15 cm).",
        districts: [],
        worstStreet: "Đường Hậu Giang, Quận 6",
        worstLevelCm: 15,
        rainOutlook: "",
        generatedAt: `${key}T00:00:00.000Z`,
        ai: false,
      },
    });
    upsertMock.mockResolvedValue({});

    const GET = await loadRoute();
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { digest: { summary: string }; cached: boolean };
    expect(data.cached).toBe(false);
    expect(data.digest.summary).toContain("80 cm");
    expect(data.digest.summary).not.toContain("15 cm");
    expect(upsertMock).toHaveBeenCalled();
  });

  it("bản tin đã lưu sau báo cáo mới nhất thì trả lại, không tạo lại", async () => {
    const key = todayKey();
    const new80 = report("Đường Lê Lai, Quận 1", 80, `${key}T03:00:00.000Z`);
    mockFetch([new80]);
    // Bản tin đã lưu lúc 12:00 giờ VN, sau báo cáo 10:00 — đã đúng.
    findUniqueMock.mockResolvedValue({
      date: key,
      content: {
        date: key,
        summary: "Hôm nay có 1 điểm ngập mới được báo. Ngập nặng nhất ở Đường Lê Lai, Quận 1 (80 cm).",
        districts: [],
        worstStreet: "Đường Lê Lai, Quận 1",
        worstLevelCm: 80,
        rainOutlook: "",
        generatedAt: `${key}T05:00:00.000Z`,
        ai: false,
      },
    });

    const GET = await loadRoute();
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { digest: { summary: string }; cached: boolean };
    expect(data.cached).toBe(true);
    expect(data.digest.summary).toContain("80 cm");
    expect(upsertMock).not.toHaveBeenCalled();
  });

  it("không kiểm tra được báo cáo mới (backend lỗi) thì giữ bản tin đã lưu, không 503", async () => {
    const key = todayKey();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: unknown) => {
        if (String(url).includes("api.open-meteo.com")) {
          return new Response(JSON.stringify(rainPayload()), { status: 200 });
        }
        throw new Error("backend down");
      }),
    );
    findUniqueMock.mockResolvedValue({
      date: key,
      content: {
        date: key,
        summary: "Bản tin đã lưu.",
        districts: [],
        worstStreet: null,
        worstLevelCm: null,
        rainOutlook: "",
        generatedAt: `${key}T00:00:00.000Z`,
        ai: false,
      },
    });

    const GET = await loadRoute();
    const res = await GET();
    expect(res.status).toBe(200);
    const data = (await res.json()) as { digest: { summary: string }; cached: boolean };
    expect(data.cached).toBe(true);
    expect(data.digest.summary).toBe("Bản tin đã lưu.");
  });
});
