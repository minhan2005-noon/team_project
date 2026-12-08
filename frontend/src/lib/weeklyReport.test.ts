import { describe, expect, it } from "vitest";
import {
  buildWeeklyReport,
  districtOf,
  formatVnDate,
  formatVnDateStamp,
  statusLabel,
  streetOf,
  wardOf,
  type WeeklyReportInput,
} from "./weeklyReport";

function report(over: Partial<WeeklyReportInput> & { id: string }): WeeklyReportInput {
  return {
    address: "Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM",
    waterLevelCm: 15,
    status: "ACTIVE",
    createdAt: new Date("2026-12-07T10:00:00Z"),
    ...over,
  };
}

describe("wardOf", () => {
  it.each([
    ["Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM", "Phường Bình Tây"],
    ["227 Đinh Bộ Lĩnh, Phường 26, Bình Thạnh, TP.HCM", "Phường 26"],
    ["Phạm Đình Hổ, Quận 6, TP.HCM", "Quận 6"],
    ["10.93108, 106.54747", "Chưa rõ khu vực"],
  ])("%s -> %s", (input, expected) => {
    expect(wardOf(input)).toBe(expected);
  });
});

describe("streetOf", () => {
  it.each([
    ["227 Đinh Bộ Lĩnh, Phường 26, Bình Thạnh, TP.HCM", "Đinh Bộ Lĩnh"],
    ["12/3 Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM", "Hậu Giang"],
    ["Đường Phạm Đình Hổ, Quận 6, TP.HCM", "Phạm Đình Hổ"],
    ["10.93108, 106.54747", "Chưa rõ đường"],
  ])("%s -> %s", (input, expected) => {
    expect(streetOf(input)).toBe(expected);
  });
});

describe("districtOf", () => {
  it("nhận tên quận có sẵn trong danh sách", () => {
    expect(districtOf("Nguyễn Văn Cừ, Phường 1, Gò Vấp, TP.HCM")).toBe("Gò Vấp");
  });
  it("nhận Quận + số", () => {
    expect(districtOf("Hậu Giang, Phường 11, Quận 6, TP.HCM")).toBe("Quận 6");
  });
});

describe("statusLabel", () => {
  it.each([
    ["ACTIVE", "Đã duyệt"],
    ["RESOLVED", "Đã rút"],
    ["PENDING", "Chờ duyệt"],
    ["REJECTED", "Từ chối"],
  ])("%s -> %s", (input, expected) => {
    expect(statusLabel(input)).toBe(expected);
  });
});

describe("buildWeeklyReport", () => {
  const from = new Date("2026-12-01T00:00:00Z");
  const to = new Date("2026-12-08T00:00:00Z");

  it("đếm đúng tổng và từng trạng thái", () => {
    const data = buildWeeklyReport(
      [
        report({ id: "1", status: "ACTIVE" }),
        report({ id: "2", status: "RESOLVED" }),
        report({ id: "3", status: "PENDING" }),
        report({ id: "4", status: "REJECTED" }),
        report({ id: "5", status: "ACTIVE" }),
      ],
      from,
      to,
    );
    expect(data.total).toBe(5);
    expect(data.approved).toBe(2);
    expect(data.resolved).toBe(1);
    expect(data.pending).toBe(1);
    expect(data.rejected).toBe(1);
  });

  it("xếp phường theo số báo, đường theo mức sâu nhất, điểm theo cm", () => {
    const data = buildWeeklyReport(
      [
        report({ id: "1", address: "Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM", waterLevelCm: 45 }),
        report({ id: "2", address: "Phạm Đình Hổ, Phường Bình Tây, Quận 6, TP.HCM", waterLevelCm: 30 }),
        report({ id: "3", address: "Minh Phụng, Phường 9, Quận 6, TP.HCM", waterLevelCm: 20 }),
        report({ id: "4", address: "Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM", waterLevelCm: 15 }),
      ],
      from,
      to,
    );
    expect(data.topWards[0]).toEqual({ name: "Phường Bình Tây", count: 3, maxCm: 45 });
    expect(data.topWards[1]).toEqual({ name: "Phường 9", count: 1, maxCm: 20 });
    expect(data.topStreets[0]).toEqual({ name: "Hậu Giang", count: 2, maxCm: 45 });
    expect(data.topPoints[0].waterLevelCm).toBe(45);
    expect(data.topPoints).toHaveLength(4);
  });

  it("không có báo cáo thì toàn 0 và danh sách rỗng", () => {
    const data = buildWeeklyReport([], from, to);
    expect(data.total).toBe(0);
    expect(data.topWards).toEqual([]);
    expect(data.topStreets).toEqual([]);
    expect(data.topPoints).toEqual([]);
  });

  it("giữ đúng kỳ báo cáo", () => {
    const data = buildWeeklyReport([], from, to);
    expect(data.from).toBe("2026-12-01T00:00:00.000Z");
    expect(data.to).toBe("2026-12-08T00:00:00.000Z");
  });
});

describe("định dạng ngày giờ Việt Nam", () => {
  it("formatVnDate ra dd/mm/yyyy theo giờ Việt Nam", () => {
    // 2026-12-07T17:00:00Z = 08/12/2026 00:00 giờ Việt Nam.
    expect(formatVnDate("2026-12-07T17:00:00Z")).toBe("08/12/2026");
  });
  it("formatVnDateStamp ra yyyy-mm-dd theo giờ Việt Nam", () => {
    expect(formatVnDateStamp("2026-12-07T17:00:00Z")).toBe("2026-12-08");
  });
});
