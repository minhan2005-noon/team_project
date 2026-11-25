import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  FloodReport,
  Prisma,
  PrismaClient,
  ReportVerification,
} from "../src/lib/generated/prisma/client";
import { ZodError } from "../src/lib/validators/flood";
import {
  DEFAULT_QUERY_LIMIT,
  createFloodReport,
  deleteFloodReportByOwner,
  findFloodReportsInBounds,
  listRecentFloodReports,
  listUserFloodReports,
  summarizeReportVerifications,
  upsertReportVerification,
  type FloodDbClient,
  type FloodReportWithVerifications,
} from "../src/lib/db-queries";

const mocks = vi.hoisted(() => {
  const poolOn = vi.fn();
  const MockPool = vi.fn(function (
    this: { options: unknown; on: typeof poolOn },
    options: unknown,
  ) {
    this.options = options;
    this.on = poolOn;
  });
  const MockPrismaPg = vi.fn(function (
    this: { pool: unknown },
    pool: unknown,
  ) {
    this.pool = pool;
  });
  const MockPrismaClient = vi.fn(function (
    this: { options: unknown },
    options: unknown,
  ) {
    this.options = options;
  });

  return { poolOn, MockPool, MockPrismaPg, MockPrismaClient };
});

vi.mock("pg", () => ({
  Pool: mocks.MockPool,
}));

vi.mock("@prisma/adapter-pg", () => ({
  PrismaPg: mocks.MockPrismaPg,
}));

vi.mock("../src/lib/generated/prisma/client", async (importOriginal) => {
  const actual =
    await importOriginal<
      typeof import("../src/lib/generated/prisma/client")
    >();
  return {
    ...actual,
    PrismaClient: mocks.MockPrismaClient,
  };
});

function createMockFloodDbClient() {
  return {
    floodReport: {
      findMany: vi.fn<FloodDbClient["floodReport"]["findMany"]>(
        async () => [],
      ),
      create: vi.fn<FloodDbClient["floodReport"]["create"]>(
        async ({ data }) => ({
          id: data.id ?? "report-created-1",
          userId: data.userId,
          latitude: data.latitude,
          longitude: data.longitude,
          address: data.address ?? null,
          waterLevelCm: data.waterLevelCm,
          photoUrl: data.photoUrl ?? null,
          description: data.description ?? null,
          createdAt:
            data.createdAt instanceof Date
              ? data.createdAt
              : new Date("2026-11-25T04:00:00.000Z"),
        }),
      ),
      deleteMany: vi.fn<FloodDbClient["floodReport"]["deleteMany"]>(
        async () => ({ count: 1 }),
      ),
    },
    reportVerification: {
      upsert: vi.fn<FloodDbClient["reportVerification"]["upsert"]>(
        async ({ where, create }) => ({
          id: "verif-created-1",
          reportId:
            create.reportId ?? where.reportId_userId?.reportId ?? "report-1",
          userId: create.userId ?? where.reportId_userId?.userId ?? "user-1",
          verdict: create.verdict,
          createdAt: new Date("2026-11-25T04:00:00.000Z"),
        }),
      ),
    },
  } satisfies FloodDbClient;
}

function makeReportWithVerifications(
  id: string,
  verdicts: Array<"TRUE" | "FALSE">,
): FloodReportWithVerifications {
  const now = new Date("2026-11-25T04:00:00.000Z");
  const verifications: ReportVerification[] = verdicts.map((verdict, idx) => ({
    id: `${id}-v-${idx}`,
    reportId: id,
    userId: `user-${idx}`,
    verdict,
    createdAt: now,
  }));

  const report: FloodReport = {
    id,
    userId: "seed-user-an",
    latitude: 10.7482,
    longitude: 106.6395,
    address: "Đường Hậu Giang, Quận 6",
    waterLevelCm: 40,
    photoUrl: null,
    description: null,
    createdAt: now,
  };

  return {
    ...report,
    verifications,
  };
}

// Compile-time verification that real PrismaClient & $transaction tx satisfy FloodDbClient without casts.
function _assertPrismaClientAssignable(
  prismaClient: PrismaClient,
  txClient: Prisma.TransactionClient,
): [FloodDbClient, FloodDbClient] {
  return [prismaClient, txClient];
}
void _assertPrismaClientAssignable;

describe("Database client adapter wiring and Prisma 7 query helpers", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;
  const originalNodeEnv = process.env.NODE_ENV;
  const globalForPrisma = globalThis as unknown as { prisma?: unknown };

  afterEach(() => {
    delete globalForPrisma.prisma;
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    if (originalNodeEnv === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = originalNodeEnv;
    }
    vi.resetModules();
  });

  it("constructs pg.Pool, PrismaPg adapter, and PrismaClient({ adapter }) in createPrismaClient and createSeedPrismaClient", async () => {
    delete globalForPrisma.prisma;
    vi.resetModules();
    const { createPrismaClient, createSeedPrismaClient } = await import(
      "../src/lib/db"
    );
    mocks.MockPool.mockClear();
    mocks.MockPrismaPg.mockClear();
    mocks.MockPrismaClient.mockClear();
    mocks.poolOn.mockClear();

    const customUrl = "postgresql://user:pass@localhost:5432/custom";
    createPrismaClient(customUrl);
    const seedClient = createSeedPrismaClient(customUrl);

    expect(mocks.MockPool).toHaveBeenCalledTimes(2);
    expect(mocks.MockPool).toHaveBeenNthCalledWith(1, {
      connectionString: customUrl,
      connectionTimeoutMillis: 5000,
    });
    expect(mocks.poolOn).toHaveBeenCalledTimes(2);
    expect(mocks.poolOn).toHaveBeenCalledWith("error", expect.any(Function));
    expect(mocks.MockPrismaPg).toHaveBeenCalledTimes(2);
    expect(mocks.MockPrismaClient).toHaveBeenNthCalledWith(1, {
      adapter: mocks.MockPrismaPg.mock.instances[0],
    });
    expect(seedClient.pool).toBe(mocks.MockPool.mock.instances[1]);
  });

  it("uses offline fallback URL in db.ts and reuses globalThis.prisma singleton across module reloads", async () => {
    delete process.env.DATABASE_URL;
    process.env.NODE_ENV = "test";
    delete globalForPrisma.prisma;
    vi.resetModules();

    const firstImport = await import("../src/lib/db");
    expect(mocks.MockPool).toHaveBeenCalledTimes(1);
    expect(mocks.MockPool).toHaveBeenCalledWith({
      connectionString: "postgresql://offline:offline@localhost:5432/offline",
      connectionTimeoutMillis: 5000,
    });
    expect(globalForPrisma.prisma).toBe(firstImport.prisma);

    vi.resetModules();
    const secondImport = await import("../src/lib/db");
    expect(secondImport.prisma).toBe(firstImport.prisma);
    expect(mocks.MockPool).toHaveBeenCalledTimes(1);
  });

  it("queries spatial bounds with createdAt desc ordering, filters, and rejects inverted bounds", async () => {
    const client = createMockFloodDbClient();
    const hiddenReport = makeReportWithVerifications("r-hidden", [
      "FALSE",
      "FALSE",
      "FALSE",
    ]);
    const visibleReport = makeReportWithVerifications("r-visible", [
      "TRUE",
      "FALSE",
    ]);
    client.floodReport.findMany.mockResolvedValueOnce([
      hiddenReport,
      visibleReport,
    ]);

    const since = new Date("2026-11-25T00:00:00.000Z");
    const results = await findFloodReportsInBounds(
      client,
      { minLat: 10.72, maxLat: 10.77, minLng: 106.61, maxLng: 106.66 },
      { since, minWaterLevelCm: 20, limit: 25, excludeHidden: true },
    );

    expect(client.floodReport.findMany).toHaveBeenCalledWith({
      where: {
        latitude: { gte: 10.72, lte: 10.77 },
        longitude: { gte: 106.61, lte: 106.66 },
        createdAt: { gte: since },
        waterLevelCm: { gte: 20 },
      },
      orderBy: { createdAt: "desc" },
      take: 25,
      include: { verifications: true },
    });
    expect(results.map((r) => r.id)).toEqual(["r-visible"]);

    await expect(
      findFloodReportsInBounds(client, {
        minLat: 10.78,
        maxLat: 10.72,
        minLng: 106.61,
        maxLng: 106.66,
      }),
    ).rejects.toThrow(ZodError);

    await expect(
      findFloodReportsInBounds(
        client,
        { minLat: 10.72, maxLat: 10.77, minLng: 106.61, maxLng: 106.66 },
        { limit: 0 },
      ),
    ).rejects.toThrow(ZodError);

    expect(client.floodReport.findMany).toHaveBeenCalledTimes(1);
  });

  it("queries recent and user-owned flood reports using createdAt and userId index filters", async () => {
    const client = createMockFloodDbClient();
    const sample = makeReportWithVerifications("r-1", ["TRUE"]);
    client.floodReport.findMany.mockResolvedValue([sample]);

    const recent = await listRecentFloodReports(client);
    expect(client.floodReport.findMany).toHaveBeenNthCalledWith(1, {
      where: {},
      orderBy: { createdAt: "desc" },
      take: DEFAULT_QUERY_LIMIT,
      include: { verifications: true },
    });
    expect(recent[0].verificationSummary.trueCount).toBe(1);

    await listUserFloodReports(client, "  seed-user-an  ", { limit: 10 });
    expect(client.floodReport.findMany).toHaveBeenNthCalledWith(2, {
      where: { userId: "seed-user-an" },
      orderBy: { createdAt: "desc" },
      take: 10,
      include: { verifications: true },
    });

    await expect(listUserFloodReports(client, "   ")).rejects.toThrow(ZodError);
    expect(client.floodReport.findMany).toHaveBeenCalledTimes(2);
  });

  it("validates createFloodReport inputs with Zod 4 before create and normalizes optional fields to null", async () => {
    const client = createMockFloodDbClient();

    await expect(
      createFloodReport(client, "seed-user-an", {
        latitude: 10.7,
        longitude: 106.6395,
        waterLevelCm: 35,
      }),
    ).rejects.toThrow(ZodError);
    expect(client.floodReport.create).not.toHaveBeenCalled();

    const created = await createFloodReport(client, "  seed-user-an  ", {
      latitude: 10.7482,
      longitude: 106.6395,
      address: "  Đường Hậu Giang  ",
      waterLevelCm: 45,
    });

    expect(client.floodReport.create).toHaveBeenCalledWith({
      data: {
        userId: "seed-user-an",
        latitude: 10.7482,
        longitude: 106.6395,
        address: "Đường Hậu Giang",
        waterLevelCm: 45,
        photoUrl: null,
        description: null,
      },
    });
    expect(created.userId).toBe("seed-user-an");
  });

  it("enforces composite reportId_userId upsert and Zod 4 validation in upsertReportVerification", async () => {
    const client = createMockFloodDbClient();

    await expect(
      upsertReportVerification(client, "seed-user-binh", {
        reportId: "   ",
        verdict: "TRUE",
      }),
    ).rejects.toThrow(ZodError);
    expect(client.reportVerification.upsert).not.toHaveBeenCalled();

    await upsertReportVerification(client, "seed-user-binh", {
      reportId: "seed-report-01",
      verdict: "FALSE",
    });

    expect(client.reportVerification.upsert).toHaveBeenCalledWith({
      where: {
        reportId_userId: {
          reportId: "seed-report-01",
          userId: "seed-user-binh",
        },
      },
      create: {
        reportId: "seed-report-01",
        userId: "seed-user-binh",
        verdict: "FALSE",
      },
      update: {
        verdict: "FALSE",
      },
    });
  });

  it("scopes deleteFloodReportByOwner atomically by { id, userId } and returns deleted flag", async () => {
    const client = createMockFloodDbClient();
    client.floodReport.deleteMany
      .mockResolvedValueOnce({ count: 1 })
      .mockResolvedValueOnce({ count: 0 });

    const ownedResult = await deleteFloodReportByOwner(
      client,
      "seed-report-01",
      "seed-user-an",
    );
    expect(ownedResult).toEqual({ deleted: true, count: 1 });
    expect(client.floodReport.deleteMany).toHaveBeenNthCalledWith(1, {
      where: { id: "seed-report-01", userId: "seed-user-an" },
    });

    const nonOwnerResult = await deleteFloodReportByOwner(
      client,
      "seed-report-01",
      "seed-user-other",
    );
    expect(nonOwnerResult).toEqual({ deleted: false, count: 0 });

    await expect(
      deleteFloodReportByOwner(client, "", "seed-user-an"),
    ).rejects.toThrow(ZodError);
    expect(client.floodReport.deleteMany).toHaveBeenCalledTimes(2);
  });

  it("computes summarizeReportVerifications netScore and falseCount - trueCount >= 3 hide threshold", () => {
    expect(summarizeReportVerifications([])).toEqual({
      trueCount: 0,
      falseCount: 0,
      totalCount: 0,
      netScore: 0,
      shouldHide: false,
    });

    expect(
      summarizeReportVerifications([
        { verdict: "TRUE" },
        { verdict: "TRUE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
      ]),
    ).toEqual({
      trueCount: 2,
      falseCount: 2,
      totalCount: 4,
      netScore: 0,
      shouldHide: false,
    });

    expect(
      summarizeReportVerifications([
        { verdict: "TRUE" },
        { verdict: "TRUE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
      ]),
    ).toEqual({
      trueCount: 2,
      falseCount: 4,
      totalCount: 6,
      netScore: -2,
      shouldHide: false,
    });

    expect(
      summarizeReportVerifications([
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
      ]),
    ).toEqual({
      trueCount: 0,
      falseCount: 3,
      totalCount: 3,
      netScore: -3,
      shouldHide: true,
    });

    expect(
      summarizeReportVerifications([
        { verdict: "TRUE" },
        { verdict: "TRUE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
        { verdict: "FALSE" },
      ]),
    ).toEqual({
      trueCount: 2,
      falseCount: 5,
      totalCount: 7,
      netScore: -3,
      shouldHide: true,
    });
  });
});
