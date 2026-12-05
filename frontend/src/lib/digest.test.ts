import { describe, expect, it } from "vitest";
import {
  buildDigestFallback,
  buildDigestPrompt,
  cleanDigestText,
  digestDateKey,
  districtOf,
  formatDigestDate,
  rainOutlook,
  summarizeDigestReports,
} from "./digest";

const HAU_GIANG = {
  address: "Đường Hậu Giang, Quận 6",
  waterLevelCm: 45,
  createdAt: "2026-12-04T12:19:20.263Z",
  latitude: 10.7475,
  longitude: 106.6413,
};
const MINH_PHUNG = {
  address: "Đường Minh Phụng, Quận 6",
  waterLevelCm: 30,
  createdAt: "2026-12-04T05:29:33.464Z",
  latitude: 10.7516,
  longitude: 106.6436,
};
const NGUYEN_HUE = {
  address: "Đường Nguyễn Huệ, Quận 1",
  waterLevelCm: 20,
  createdAt: "2026-12-04T05:26:03.196Z",
  latitude: 10.7743,
  longitude: 106.7009,
};

describe("digestDateKey", () => {
  it("lấy ngày theo giờ Việt Nam", () => {
    // 00:30 UTC = 07:30 giờ Việt Nam cùng ngày.
    expect(digestDateKey(new Date("2026-12-05T00:30:00Z"))).toBe("2026-12-05");
    // 18:00 UTC = 01:00 giờ Việt Nam ngày hôm sau.
    expect(digestDateKey(new Date("2026-12-04T18:00:00Z"))).toBe("2026-12-05");
  });
});

describe("formatDigestDate", () => {
  it("2026-12-05 là thứ Bảy", () => {
    expect(formatDigestDate("2026-12-05")).toBe("Thứ Bảy, ngày 5/12/2026");
  });
  it("chuỗi lạ thì trả nguyên", () => {
    expect(formatDigestDate("không phải ngày")).toBe("không phải ngày");
  });
});

describe("districtOf", () => {
  it("nhận Quận 6 trong địa chỉ đầy đủ", () => {
    expect(districtOf("Đường Hậu Giang, Quận 6")).toBe("Quận 6");
  });
  it("nhận quận khi gõ không dấu, viết hoa lung tung", () => {
    expect(districtOf("duong nguyen hue, QUAN 1")).toBe("Quận 1");
  });
  it("nhận viết tắt Q6", () => {
    expect(districtOf("hậu giang Q6")).toBe("Quận 6");
  });
  it("nhận huyện Thủ Đức", () => {
    expect(districtOf("đường Võ Văn Ngân, Thủ Đức")).toBe("Thủ Đức");
  });
  it("không nhận được thì null, không đoán mò", () => {
    expect(districtOf("bình dương")).toBe(null);
    expect(districtOf("")).toBe(null);
    expect(districtOf("ok")).toBe(null);
  });
});

describe("summarizeDigestReports", () => {
  it("gom theo quận, tìm đường ngập nặng nhất", () => {
    const s = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE]);
    expect(s.totalActive).toBe(3);
    expect(s.worstStreet).toBe("Đường Hậu Giang, Quận 6");
    expect(s.worstLevelCm).toBe(45);
    expect(s.districts).toEqual([
      { name: "Quận 6", count: 2, maxLevelCm: 45 },
      { name: "Quận 1", count: 1, maxLevelCm: 20 },
    ]);
    expect(s.newestAt).toBe("2026-12-04T12:19:20.263Z");
  });
  it("không có báo cáo thì trống", () => {
    expect(summarizeDigestReports([])).toEqual({
      totalActive: 0,
      districts: [],
      worstStreet: null,
      worstLevelCm: null,
      newestAt: null,
    });
  });
  it("địa chỉ trống thì hiện tọa độ ở đường nặng nhất", () => {
    const s = summarizeDigestReports([
      { address: "", waterLevelCm: 15, createdAt: "2026-12-05T01:00:00.000Z", latitude: 10.75, longitude: 106.65 },
    ]);
    expect(s.worstStreet).toBe("10.75000, 106.65000");
    expect(s.districts).toEqual([{ name: "Chưa rõ quận", count: 1, maxLevelCm: 15 }]);
  });
});

describe("rainOutlook", () => {
  it("không có dự báo thì nói thẳng", () => {
    expect(rainOutlook(null)).toBe("Chưa tải được dự báo mưa hôm nay.");
    expect(rainOutlook({ hours: [], fetchedAt: "2026-12-05T00:00:00.000Z" })).toBe(
      "Chưa tải được dự báo mưa hôm nay.",
    );
  });
  it("mưa thì ghi tổng lượng mưa + khả năng cao nhất", () => {
    expect(
      rainOutlook({
        hours: [
          { time: "2026-12-05T01:00", probability: 10, precipitationMm: 0 },
          { time: "2026-12-05T02:00", probability: 70, precipitationMm: 2.5 },
        ],
        fetchedAt: "2026-12-05T00:00:00.000Z",
      }),
    ).toBe("Hôm nay có thể mưa, tổng lượng mưa khoảng 2,5 mm trong 6 giờ tới, khả năng cao nhất 70%.");
  });
  it("không mưa thì nói ít mưa", () => {
    expect(
      rainOutlook({
        hours: [{ time: "2026-12-05T01:00", probability: 10, precipitationMm: 0 }],
        fetchedAt: "2026-12-05T00:00:00.000Z",
      }),
    ).toBe("Hôm nay ít mưa, khả năng mưa cao nhất 10%.");
  });
});

describe("buildDigestFallback", () => {
  const summary = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE]);
  const rain = "Hôm nay ít mưa, khả năng mưa cao nhất 10%.";
  it("có báo cáo thì nhắc đường nặng nhất + quận nhiều nhất + mưa", () => {
    const text = buildDigestFallback(summary, rain);
    expect(text).toContain("3 điểm ngập");
    expect(text).toContain("Đường Hậu Giang, Quận 6 (45 cm)");
    expect(text).toContain("Quận 6 có nhiều điểm ngập nhất (2 điểm)");
    expect(text).toContain(rain);
  });
  it("không có báo cáo thì nói thẳng là chưa có", () => {
    const text = buildDigestFallback(summarizeDigestReports([]), rain);
    expect(text).toBe(`Hôm nay chưa có báo cáo ngập nào. ${rain}`);
  });
  it("không tải được danh sách thì không viết 'chưa có báo cáo'", () => {
    const text = buildDigestFallback(summarizeDigestReports([]), rain, false);
    expect(text).toContain("Chưa tải được danh sách báo cáo ngập lúc này");
    expect(text).not.toContain("chưa có báo cáo ngập nào");
  });
});

describe("buildDigestPrompt", () => {
  it("prompt mang đúng dữ liệu thật, không thêm số", () => {
    const summary = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE]);
    const prompt = buildDigestPrompt(summary, "Hôm nay ít mưa.");
    expect(prompt).toContain("Số điểm ngập đang được báo: 3.");
    expect(prompt).toContain("Ngập nặng nhất: Đường Hậu Giang, Quận 6 (45 cm).");
    expect(prompt).toContain("Quận 6: 2 điểm (nặng nhất 45 cm)");
    expect(prompt).toContain("không bịa thêm");
  });
});

describe("cleanDigestText", () => {
  it("gọn khoảng trắng, rỗng thì null, dài thì cắt 600 ký tự", () => {
    expect(cleanDigestText("  Hôm nay  có mưa.  ")).toBe("Hôm nay có mưa.");
    expect(cleanDigestText("   ")).toBe(null);
    expect(cleanDigestText("x".repeat(700))?.length).toBe(600);
  });
});
