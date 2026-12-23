import { afterEach, describe, expect, it, vi } from "vitest";
import { answerChat, buildLLMContext, detectIntent, normalizeText, parseRouteTo } from "./chatbot";
import type { ChatContext } from "./chatbot";
import type { StoredReport } from "./reports";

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

function makeReport(overrides: Partial<StoredReport> = {}): StoredReport {
  return {
    id: "r-1",
    latitude: 10.7475,
    longitude: 106.6413,
    address: "Hậu Giang, Quận 6",
    waterLevelCm: 35,
    createdAt: new Date(Date.now() - 30 * 60 * 1000).toISOString(),
    authorName: "Người dân",
    confirmCount: 3,
    disputeCount: 0,
    isOwner: false,
    myVerdict: null,
    hidden: false,
    duplicatePhoto: false,
    trustScore: 3.5,
    ...overrides,
  };
}

describe("chuan hoa tieng Viet & viet tat (normalizeText)", () => {
  it.each([
    ["Q6 có ngập ko, nc sâu bn?", "quan 6 co ngap khong nuoc sau bao nhieu"],
    ["q12 đi đc ko?", "quan 12 di duoc khong"],
    ["lụt lội ở SG", "ngap loi o sai gon"],
    ["đường Hậu Giang ở TPHCM", "duong hau giang o tp hcm"],
  ])("%s -> %s", (input, expected) => {
    expect(normalizeText(input)).toBe(expected);
  });
});

describe("hoi quy NLU 25 y dinh & tu viet tat", () => {
  it.each<[string, string]>([
    ["Xin chào bot", "greeting"],
    ["Chào bạn nhé", "greeting"],
    ["App này giúp được gì?", "help"],
    ["Hướng dẫn sử dụng app", "help"],
    ["Có bao nhiêu điểm ngập?", "flood_count"],
    ["Tổng số điểm ngập nặng là bao nhiêu", "flood_count"],
    ["Chỗ nào ngập nặng nhất?", "flood_worst"],
    ["Điểm ngập sâu nhất ở đâu", "flood_worst"],
    ["Hôm nay có điểm ngập mới nào?", "flood_latest"],
    ["Liệt kê các điểm ngập", "flood_list"],
    ["Danh sách điểm ngập hiện tại", "flood_list"],
    ["Đi từ chợ Bình Tây đến cầu Rồng có ngập không?", "flood_route"],
    ["Gần chợ Bình Tây có ngập không?", "flood_near"],
    ["Đi qua chỗ ngập có an toàn không?", "flood_safety"],
    ["Xe chết máy giữa chỗ ngập thì làm sao?", "flood_safety"],
    ["Báo cáo của tôi thế nào?", "my_reports"],
    ["Cách báo điểm ngập", "how_report"],
    ["Làm sao xác minh báo cáo?", "how_verify"],
    ["App này để làm gì?", "how_app"],
    ["Mua áo mưa ở đâu?", "shop"],
    ["Cảm ơn bạn nhiều", "thanks"],
    ["Vùng nào ngập nhiều nhất?", "flood_hotspot"],
    ["Quận 6 ngập chỗ nào?", "flood_area"],
    ["q6 có ngập ko?", "flood_area"],
    ["Đi bộ hay đi xe từ chợ Bình Tây đến cầu Rồng?", "route_compare"],
    ["Quán ăn gần chợ Bình Tây?", "eatery_near"],
    ["Mực nước ở chợ Bình Tây bao nhiêu?", "flood_water"],
    ["nc ở chợ Bình Tây sâu bn?", "flood_water"],
    ["Mai có ngập không?", "flood_forecast"],
    ["Bao lâu thì nước rút?", "drain_estimate"],
    ["Mấy tiếng nữa hết ngập?", "drain_estimate"],
    ["Xác nhận tại chỗ là gì?", "how_onsite"],
    ["Báo nhanh 1 chạm ở đâu?", "how_onsite"],
    ["Cách báo ngập bằng giọng nói?", "how_onsite"],
  ])("'%s' -> %s", (question, expectedIntent) => {
    expect(detectIntent(question)).toBe(expectedIntent);
  });
});

describe("tinh nang moi: hang doi duyet, du bao rut nuoc & hoi thoai nhieu luot", () => {
  it("FAQ_REPORT nhac dung hang doi cho duyet admin (PENDING)", async () => {
    const reply = await answerChat("Cách báo điểm ngập", ctx, {});
    expect(reply.text).toContain("hàng đợi");
    expect(reply.text).toContain("quản trị viên duyệt");
  });

  it("how_onsite giai thich xac nhan tai cho, bao nhanh va giong noi", async () => {
    const reply = await answerChat("Xác nhận tại chỗ là gì?", ctx, {});
    expect(reply.text).toContain("200 m");
    expect(reply.text).toContain("Báo nhanh");
    expect(reply.text).toContain("giọng nói");
  });

  it("drain_estimate tra uoc tinh that khi co estimatedClearInHours", async () => {
    const r = makeReport({ estimatedClearInHours: 2.5 });
    const reply = await answerChat("Bao lâu thì nước rút?", { reports: [r], visibleReports: [r] }, {});
    expect(reply.text).toContain("2.5 giờ");
    expect(reply.action?.focusId).toBe("r-1");
  });

  it("drain_estimate noi thang khi chua du lich su (null)", async () => {
    const r = makeReport({ estimatedClearInHours: null });
    const reply = await answerChat("Bao lâu thì nước rút?", { reports: [r], visibleReports: [r] }, {});
    expect(reply.text).toContain("chưa đủ lịch sử rút nước thực tế");
  });

  it("nho ngu canh ChatMemory cho cau hoi tiep 'chỗ đó sâu bao nhiêu'", async () => {
    const r = makeReport({ waterLevelCm: 45 });
    const first = await answerChat("Chỗ nào ngập nặng nhất?", { reports: [r], visibleReports: [r] }, {});
    expect(first.memory?.lastReportId).toBe("r-1");
    const follow = await answerChat("chỗ đó sâu bao nhiêu", { reports: [r], visibleReports: [r] }, first.memory);
    expect(follow.text).toContain("45cm");
=======
describe("LLM grounding & chong goi lap /api/chat", () => {
  it("chi goi /api/chat dung 1 lan khi gap 401/503 cho out_of_scope va fallback", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: "unavailable" }), { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);

    const r1 = await answerChat("Hôm nay trời mưa không?", ctx, {});
    expect(r1.source).toBe("local");
    expect(fetchMock).toHaveBeenCalledTimes(1);

    fetchMock.mockClear();
    const r2 = await answerChat("???", ctx, {});
    expect(r2.source).toBe("local");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("buildLLMContext dua duoc do tin cay, riskFlags, taiCho va rutDuKien", () => {
    const text = buildLLMContext({
      reports: [],
      visibleReports: [
        {
          id: "r1",
          latitude: 10.75,
          longitude: 106.64,
          address: "Hậu Giang",
          waterLevelCm: 40,
          createdAt: new Date().toISOString(),
          authorName: "Người dân",
          confirmCount: 3,
          disputeCount: 0,
          isOwner: false,
          myVerdict: null,
          hidden: false,
          duplicatePhoto: false,
          trustScore: 3.8,
          confidenceLevel: "HIGH",
          riskFlags: ["ONSITE_CONFIRMED"],
          onsiteConfirmCount: 2,
          estimatedClearInHours: 1.5,
        },
      ],
    });
    expect(text).toContain("tinCay=HIGH");
    expect(text).toContain("diem=3.8");
    expect(text).toContain("co=ONSITE_CONFIRMED");
    expect(text).toContain("taiCho=2");
    expect(text).toContain("rutDuKien=1.5h");
>>>>>>> feature/Tuan-Nguyen/chatbot-llm-grounding-fix
  });
});
