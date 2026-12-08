import { afterEach, expect, it, vi } from "vitest";
import { ageOpacity, displayAddress, distanceM, drainEstimateLine, filterReportForList, floodAdvice, formatDateVn, formatDistanceM, inMapBounds, onsiteCountLines, ONSITE_RADIUS_M, pinSeverityColor, severityOf, type ReportListFilter } from "./flood";
import type { StoredReport } from "./reports";
afterEach(() => vi.useRealTimers());
it.each([[14,"nhe"],[15,"vua"],[30,"vua"],[31,"nang"]])("classifies %i cm", (cm,key) => {
  expect(severityOf(Number(cm)).key).toBe(key);
});
it("shows the address when present", () => {
  expect(displayAddress({ address: "Hậu Giang", latitude: 10.75, longitude: 106.65 })).toBe("Hậu Giang");
});
it("shows coordinates when the address is empty (quick report)", () => {
  expect(displayAddress({ address: "", latitude: 10.75, longitude: 106.65 })).toBe("10.75000, 106.65000");
  expect(displayAddress({ address: "   ", latitude: 10.7769, longitude: 106.7009 })).toBe("10.77690, 106.70090");
});
it("fades reports across time boundaries", () => {
  vi.useFakeTimers();vi.setSystemTime(new Date("2026-11-26T12:00:00Z"));
  expect(ageOpacity("2026-11-26T11:30:00Z")).toBe(1);
  expect(ageOpacity("2026-11-26T11:00:00Z")).toBe(0.8);
  expect(ageOpacity("2026-11-26T06:00:00Z")).toBe(0.55);
  expect(ageOpacity("2026-11-25T12:00:00Z")).toBe(0.35);
});
it("measures on-site distance (haversine)", () => {
  expect(ONSITE_RADIUS_M).toBe(200);
  expect(distanceM(10.75, 106.65, 10.75, 106.65)).toBe(0);
  // Cung diem, lech ~15 m ve bac (0,00013 do vi ~ 14,5 m).
  const near = distanceM(10.75, 106.65, 10.75013, 106.65);
  expect(near).toBeGreaterThan(10);
  expect(near).toBeLessThan(20);
  // Cach nhau ~1 km thi vuot xa ban kinh 200 m.
  expect(distanceM(10.75, 106.65, 10.759, 106.65)).toBeGreaterThan(900);
});
it("formats distances for display", () => {
  expect(formatDistanceM(45)).toBe("45 m");
  expect(formatDistanceM(1234)).toBe("1,2 km");
});
it("formats a Vietnamese date for the flood-zone popup", () => {
  expect(formatDateVn("2026-12-03T10:00:00.000Z")).toBe("3/12/2026");
  expect(formatDateVn("khong-phai-ngay")).toBe("");
});
it("shows on-site confirmation counts only when someone confirmed", () => {
  expect(onsiteCountLines({})).toEqual([]);
  expect(onsiteCountLines({ onsiteConfirmCount: 0, onsiteClearedCount: 0 })).toEqual([]);
  expect(onsiteCountLines({ onsiteConfirmCount: 3 })).toEqual([
    "✓ 3 người xác nhận đang ngập tại chỗ",
  ]);
  expect(onsiteCountLines({ onsiteConfirmCount: 2, onsiteClearedCount: 1 })).toEqual([
    "✓ 2 người xác nhận đang ngập tại chỗ",
    "1 người báo đã rút nước",
  ]);
});
it("shows the drain-time estimate only when the server has one", () => {
  expect(drainEstimateLine(4)).toBe("Dự kiến rút trong ~4 giờ (ước lượng)");
  expect(drainEstimateLine(2.5)).toBe("Dự kiến rút trong ~2,5 giờ (ước lượng)");
  expect(drainEstimateLine(null)).toBe(null);
  expect(drainEstimateLine(undefined)).toBe(null);
  expect(drainEstimateLine(0)).toBe(null);
  expect(drainEstimateLine(-1)).toBe(null);
});
it("colors numbered map pins by severity (mockup palette)", () => {
  expect(pinSeverityColor(12, false)).toBe("#0EA5E9");
  expect(pinSeverityColor(28, false)).toBe("#EA580C");
  expect(pinSeverityColor(45, false)).toBe("#C45151");
  expect(pinSeverityColor(45, true)).toBe("#328A7B");
  expect(pinSeverityColor(8, true)).toBe("#328A7B");
});
it("gives a short driving tip by severity", () => {
  expect(floodAdvice(12, false)).toBe("xe máy đi được, đi chậm");
  expect(floodAdvice(28, false)).toBe("xe máy nên đi chậm");
  expect(floodAdvice(45, false)).toBe("không nên đi qua");
  expect(floodAdvice(45, true)).toBe("đã rút, đi được");
});
function sampleReport(over: Partial<StoredReport>): StoredReport {
  return {
    id: "r1",
    latitude: 10.75,
    longitude: 106.65,
    address: "Đường Hậu Giang",
    waterLevelCm: 28,
    createdAt: "2026-12-05T10:00:00.000Z",
    authorName: "Người dân",
    confirmCount: 3,
    disputeCount: 0,
    isOwner: false,
    myVerdict: null,
    hidden: false,
    duplicatePhoto: false,
    trustScore: 3,
    status: "ACTIVE",
    ...over,
  };
}
const BASE_FILTER: ReportListFilter = { statusFilter: "ALL", severityFilter: "all", query: "", isAdmin: false };
it("filters the list by the status chips (Tất cả / Đang ngập / Đã rút)", () => {
  const active = sampleReport({ status: "ACTIVE" });
  const resolved = sampleReport({ id: "r2", status: "RESOLVED", waterLevelCm: 10 });
  expect(filterReportForList(active, { ...BASE_FILTER, statusFilter: "ACTIVE" })).toBe(true);
  expect(filterReportForList(resolved, { ...BASE_FILTER, statusFilter: "ACTIVE" })).toBe(false);
  expect(filterReportForList(active, { ...BASE_FILTER, statusFilter: "RESOLVED" })).toBe(false);
  expect(filterReportForList(resolved, { ...BASE_FILTER, statusFilter: "RESOLVED" })).toBe(true);
  expect(filterReportForList(active, BASE_FILTER)).toBe(true);
  expect(filterReportForList(resolved, BASE_FILTER)).toBe(true);
});
it("never shows pending or rejected reports in the public list", () => {
  expect(filterReportForList(sampleReport({ status: "PENDING" }), BASE_FILTER)).toBe(false);
  expect(filterReportForList(sampleReport({ status: "REJECTED" }), BASE_FILTER)).toBe(false);
});
it("filters by severity and by the search box (street name, case-insensitive)", () => {
  const report = sampleReport({});
  expect(filterReportForList(report, { ...BASE_FILTER, severityFilter: "vua" })).toBe(true);
  expect(filterReportForList(report, { ...BASE_FILTER, severityFilter: "nhe" })).toBe(false);
  expect(filterReportForList(report, { ...BASE_FILTER, query: "hậu giang" })).toBe(true);
  expect(filterReportForList(report, { ...BASE_FILTER, query: "  HẬU GIANG  " })).toBe(true);
  expect(filterReportForList(report, { ...BASE_FILTER, query: "minh phụng" })).toBe(false);
});
it("shows hidden reports only in the disputed filter (or to owner/admin)", () => {
  const hidden = sampleReport({ hidden: true });
  expect(filterReportForList(hidden, BASE_FILTER)).toBe(false);
  expect(filterReportForList(hidden, { ...BASE_FILTER, statusFilter: "DISPUTED" })).toBe(true);
  expect(filterReportForList(sampleReport({ hidden: false }), { ...BASE_FILTER, statusFilter: "DISPUTED" })).toBe(false);
  expect(filterReportForList(hidden, { ...BASE_FILTER, isAdmin: true })).toBe(true);
  expect(filterReportForList(hidden, { ...BASE_FILTER, isAdmin: false, statusFilter: "ALL" })).toBe(false);
});
it("inMapBounds: chỉ giữ báo cáo trong khung bản đồ đang xem (lỗi 08/12/2026)", () => {
  // Khung Đà Nẵng: vĩ 16.0–16.1, kinh 108.1–108.3.
  const bounds: [[number, number], [number, number]] = [[16.0, 108.1], [16.1, 108.3]];
  expect(inMapBounds({ latitude: 16.05, longitude: 108.2 }, bounds)).toBe(true);
  // Báo cáo ở phía Nam (TP.HCM) thì ngoài khung Đà Nẵng.
  expect(inMapBounds({ latitude: 10.75, longitude: 106.65 }, bounds)).toBe(false);
  // Đúng biên thì vẫn tính là trong khung.
  expect(inMapBounds({ latitude: 16.0, longitude: 108.1 }, bounds)).toBe(true);
  // Chưa có khung (bản đồ chưa gắn xong) thì giữ hết, không ẩn danh sách.
  expect(inMapBounds({ latitude: 10.75, longitude: 106.65 }, null)).toBe(true);
  // Khung hẹp (zoom 16 trên điện thoại) nhưng báo cáo cách tâm ~1 km
  // thì vẫn tính là gần khu vực đang xem.
  const narrow: [[number, number], [number, number]] = [[16.045, 108.2], [16.05, 108.21]];
  expect(inMapBounds({ latitude: 16.0544, longitude: 108.2022 }, narrow, { lat: 16.047, lng: 108.207 })).toBe(true);
  // Cách tâm hơn 5 km thì ngoài, dù khung hẹp.
  expect(inMapBounds({ latitude: 16.15, longitude: 108.2 }, narrow, { lat: 16.047, lng: 108.207 })).toBe(false);
});
