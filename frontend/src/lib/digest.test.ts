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
    const s = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE], "2026-12-04");
    expect(s.totalActive).toBe(3);
    expect(s.olderActive).toBe(0);
    expect(s.worstStreet).toBe("Đường Hậu Giang, Quận 6");
    expect(s.worstLevelCm).toBe(45);
    expect(s.districts).toEqual([
      { name: "Quận 6", count: 2, maxLevelCm: 45 },
      { name: "Quận 1", count: 1, maxLevelCm: 20 },
    ]);
    expect(s.newestAt).toBe("2026-12-04T12:19:20.263Z");
  });
  it("không có báo cáo thì trống", () => {
    expect(summarizeDigestReports([], "2026-12-04")).toEqual({
      totalActive: 0,
      olderActive: 0,
      districts: [],
      worstStreet: null,
      worstLevelCm: null,
      newestAt: null,
    });
  });
  it("địa chỉ trống thì hiện tọa độ ở đường nặng nhất", () => {
    const s = summarizeDigestReports(
      [
        { address: "", waterLevelCm: 15, createdAt: "2026-12-05T01:00:00.000Z", latitude: 10.75, longitude: 106.65 },
      ],
      "2026-12-05",
    );
    expect(s.worstStreet).toBe("10.75000, 106.65000");
    expect(s.districts).toEqual([{ name: "Chưa rõ quận", count: 1, maxLevelCm: 15 }]);
  });
});

describe("bản tin chỉ đếm báo cáo đúng ngày (lỗi 08/12/2026)", () => {
  // Ca user báo: bản tin 08/12 nói điểm 15 cm báo "hôm nay" trong khi
  // điểm đó tạo 05/12; điểm tạo đúng 08/12 là 80 cm.
  const OLD_15 = {
    address: "Đường Hậu Giang, Quận 6",
    waterLevelCm: 15,
    createdAt: "2026-12-05T10:00:00.000Z",
    latitude: 10.7475,
    longitude: 106.6413,
  };
  const NEW_80 = {
    address: "Đường Lê Lai, Quận 1",
    waterLevelCm: 80,
    createdAt: "2026-12-08T10:00:00.000Z",
    latitude: 10.7743,
    longitude: 106.7009,
  };
  it("bản tin 08/12 chỉ tính điểm 80 cm tạo 08/12, điểm 15 cm tạo 05/12 đếm riêng là cũ", () => {
    const s = summarizeDigestReports([OLD_15, NEW_80], "2026-12-08");
    expect(s.totalActive).toBe(1);
    expect(s.olderActive).toBe(1);
    expect(s.worstLevelCm).toBe(80);
    expect(s.worstStreet).toBe("Đường Lê Lai, Quận 1");
    expect(s.districts).toEqual([{ name: "Quận 1", count: 1, maxLevelCm: 80 }]);
    expect(s.newestAt).toBe("2026-12-08T10:00:00.000Z");
  });
  it("báo cáo tạo 00:30 giờ Việt Nam thì tính vào ngày hôm đó", () => {
    // 17:30 UTC ngày 07/12 = 00:30 giờ Việt Nam ngày 08/12.
    const s = summarizeDigestReports(
      [{ ...NEW_80, createdAt: "2026-12-07T17:30:00.000Z" }],
      "2026-12-08",
    );
    expect(s.totalActive).toBe(1);
    expect(s.olderActive).toBe(0);
  });
  it("bản tin mẫu nêu đúng điểm mới + điểm cũ chưa rút, không gán nhãn cũ là hôm nay", () => {
    const s = summarizeDigestReports([OLD_15, NEW_80], "2026-12-08");
    const text = buildDigestFallback(s, "Hôm nay ít mưa.");
    expect(text).toContain("Đường Lê Lai, Quận 1 (80 cm)");
    expect(text).not.toContain("15 cm");
    expect(text).toContain("từ hôm trước chưa rút");
  });
  it("không có báo cáo mới thì nói thẳng + vẫn báo điểm cũ chưa rút", () => {
    const s = summarizeDigestReports([OLD_15], "2026-12-08");
    const text = buildDigestFallback(s, "Hôm nay ít mưa.");
    expect(text).toContain("Hôm nay chưa có báo cáo ngập mới nào.");
    expect(text).toContain("Vẫn còn 1 điểm ngập từ hôm trước chưa rút.");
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
  const summary = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE], "2026-12-04");
  const rain = "Hôm nay ít mưa, khả năng mưa cao nhất 10%.";
  it("có báo cáo thì nhắc đường nặng nhất + quận nhiều nhất + mưa", () => {
    const text = buildDigestFallback(summary, rain);
    expect(text).toContain("3 điểm ngập");
    expect(text).toContain("Đường Hậu Giang, Quận 6 (45 cm)");
    expect(text).toContain("Quận 6 có nhiều điểm ngập nhất (2 điểm)");
    expect(text).toContain(rain);
  });
  it("không có báo cáo thì nói thẳng là chưa có", () => {
    const text = buildDigestFallback(summarizeDigestReports([], "2026-12-04"), rain);
    expect(text).toBe(`Hôm nay chưa có báo cáo ngập mới nào. ${rain}`);
  });
  it("không tải được danh sách thì không viết 'chưa có báo cáo'", () => {
    const text = buildDigestFallback(summarizeDigestReports([], "2026-12-04"), rain, false);
    expect(text).toContain("Chưa tải được danh sách báo cáo ngập lúc này");
    expect(text).not.toContain("chưa có báo cáo ngập nào");
  });
});

describe("buildDigestPrompt", () => {
  it("prompt mang đúng dữ liệu thật, không thêm số", () => {
    const summary = summarizeDigestReports([HAU_GIANG, MINH_PHUNG, NGUYEN_HUE], "2026-12-04");
    const prompt = buildDigestPrompt(summary, "Hôm nay ít mưa.");
    expect(prompt).toContain("Số điểm ngập mới báo hôm nay: 3.");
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
