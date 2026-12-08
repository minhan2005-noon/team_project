import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const { sessionMock, findManyMock } = vi.hoisted(() => ({
  sessionMock: vi.fn(),
  findManyMock: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({
  auth: { api: { getSession: sessionMock } },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { floodReport: { findMany: findManyMock } },
}));

import { GET } from "./route";

function request() {
  return new NextRequest("https://app.example/api/admin/weekly-report");
}

const ROWS = [
  {
    id: "1",
    address: "Hậu Giang, Phường Bình Tây, Quận 6, TP.HCM",
    waterLevelCm: 45,
    status: "ACTIVE",
    createdAt: new Date("2026-12-07T10:00:00Z"),
  },
];

beforeEach(() => {
  vi.clearAllMocks();
  findManyMock.mockResolvedValue(ROWS);
});

describe("GET /api/admin/weekly-report", () => {
  it("chưa đăng nhập -> 401, không chạm DB", async () => {
    sessionMock.mockResolvedValue(null);
    const res = await GET(request());
    expect(res.status).toBe(401);
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("tài khoản thường -> 403, không chạm DB", async () => {
    sessionMock.mockResolvedValue({ user: { id: "u1", role: "MEMBER" } });
    const res = await GET(request());
    expect(res.status).toBe(403);
    expect(findManyMock).not.toHaveBeenCalled();
  });

  it("quản trị viên -> 200, trả file PDF đính kèm", async () => {
    sessionMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    const res = await GET(request());
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toBe("application/pdf");
    expect(res.headers.get("Content-Disposition")).toMatch(
      /^attachment; filename="bao-cao-ngap-tuan-\d{4}-\d{2}-\d{2}\.pdf"$/,
    );
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });

  it("chỉ truy vấn báo cáo trong 7 ngày qua", async () => {
    sessionMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    const before = Date.now();
    await GET(request());
    const where = findManyMock.mock.calls[0][0].where.createdAt;
    expect(where.lte.getTime()).toBeGreaterThanOrEqual(before);
    expect(where.lte.getTime() - where.gte.getTime()).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("không có báo cáo vẫn trả PDF 200", async () => {
    sessionMock.mockResolvedValue({ user: { id: "u1", role: "ADMIN" } });
    findManyMock.mockResolvedValue([]);
    const res = await GET(request());
    expect(res.status).toBe(200);
    const bytes = new Uint8Array(await res.arrayBuffer());
    expect(Buffer.from(bytes.subarray(0, 5)).toString("latin1")).toBe("%PDF-");
  });
});
