import { describe, expect, it } from "vitest";
import { buildWeeklyPdf } from "./weeklyPdf";
import { buildWeeklyReport, type WeeklyReportInput } from "./weeklyReport";

const FROM = new Date("2026-12-01T00:00:00Z");
const TO = new Date("2026-12-08T00:00:00Z");

function sampleData() {
  const reports: WeeklyReportInput[] = [
    {
      id: "1",
      address: "Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM",
      waterLevelCm: 45,
      status: "ACTIVE",
      createdAt: new Date("2026-12-07T10:00:00Z"),
    },
    {
      id: "2",
      address: "Phạm Đình Hổ, Phường Bình Tây, Quận 6, TP.HCM",
      waterLevelCm: 30,
      status: "RESOLVED",
      createdAt: new Date("2026-12-06T09:00:00Z"),
    },
    {
      id: "3",
      address: "Minh Phụng, Phường 9, Quận 6, TP.HCM",
      waterLevelCm: 20,
      status: "PENDING",
      createdAt: new Date("2026-12-05T08:00:00Z"),
    },
  ];
  return buildWeeklyReport(reports, FROM, TO);
}

describe("buildWeeklyPdf", () => {
  it("trả về PDF hợp lệ, có nhúng font Noto Sans", () => {
    const bytes = new Uint8Array(buildWeeklyPdf(sampleData()));
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(5000);
    // Font tiếng Việt đã nhúng trong file.
    expect(Buffer.from(bytes).toString("latin1")).toContain("NotoSans");
  });

  it("không có báo cáo vẫn xuất được PDF", () => {
    const empty = buildWeeklyReport([], FROM, TO);
    const bytes = new Uint8Array(buildWeeklyPdf(empty));
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(1000);
  });

  it("nhiều điểm vẫn xuất được (ngắt trang không lỗi)", () => {
    const reports: WeeklyReportInput[] = Array.from({ length: 40 }, (_, i) => ({
      id: String(i),
      address: `Đường số ${i}, Phường ${i % 5}, Quận 6, TP.HCM`,
      waterLevelCm: 10 + (i % 40),
      status: i % 2 === 0 ? "ACTIVE" : "RESOLVED",
      createdAt: new Date("2026-12-07T10:00:00Z"),
    }));
    const bytes = new Uint8Array(buildWeeklyPdf(buildWeeklyReport(reports, FROM, TO)));
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
    expect(bytes.byteLength).toBeGreaterThan(5000);
  });
});
