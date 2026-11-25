import { describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "../src/lib/generated/prisma/client";
import {
  DISTRICT_6_BOUNDS,
  ZodError,
  floodReportInputSchema,
  reportVerificationInputSchema,
  seedDatasetSchema,
  seedUserSchema,
  validateSeedDataset,
} from "../src/lib/validators/flood";
import {
  DEFAULT_SEED_REFERENCE_TIME,
  buildDistrict6SeedDataset,
  district6SeedDataset,
} from "../../database/prisma/seed-data";
import { seedDatabase } from "../../database/prisma/seed";

function createMockSeedPrismaClient() {
  return {
    user: {
      upsert: vi.fn(async ({ create }: { create: unknown }) => create),
    },
    floodReport: {
      upsert: vi.fn(async ({ create }: { create: unknown }) => create),
    },
    reportVerification: {
      upsert: vi.fn(async ({ create }: { create: unknown }) => create),
    },
  };
}

describe("Zod 4 validators and District 6 seed integrity", () => {
  it("validates District 6 seed dataset coverage across streets, roles, and 3 age buckets", () => {
    const validated = validateSeedDataset(district6SeedDataset);
    const rebuilt = buildDistrict6SeedDataset(DEFAULT_SEED_REFERENCE_TIME);

    expect(validated).toEqual(rebuilt);
    expect(validated.users.length).toBeGreaterThanOrEqual(4);
    expect(validated.users.some((u) => u.role === "MEMBER")).toBe(true);
    expect(validated.users.some((u) => u.role === "ADMIN")).toBe(true);
    expect(validated.reports.length).toBeGreaterThanOrEqual(12);
    expect(validated.verifications.length).toBeGreaterThanOrEqual(10);

    const addresses = validated.reports.map((r) => r.address);
    expect(addresses.some((a) => a.includes("Hậu Giang"))).toBe(true);
    expect(addresses.some((a) => a.includes("Minh Phụng"))).toBe(true);
    expect(addresses.some((a) => a.includes("Phạm Đình Hổ"))).toBe(true);

    const nowMs = DEFAULT_SEED_REFERENCE_TIME.getTime();
    const hourMs = 60 * 60 * 1000;
    const agesMs = validated.reports.map(
      (r) => nowMs - r.createdAt.getTime(),
    );

    expect(agesMs.some((age) => age > 0 && age < hourMs)).toBe(true);
    expect(agesMs.some((age) => age >= hourMs && age <= 24 * hourMs)).toBe(
      true,
    );
    expect(agesMs.some((age) => age > 24 * hourMs)).toBe(true);

    for (const report of validated.reports) {
      expect(report.latitude).toBeGreaterThanOrEqual(DISTRICT_6_BOUNDS.minLat);
      expect(report.latitude).toBeLessThanOrEqual(DISTRICT_6_BOUNDS.maxLat);
      expect(report.longitude).toBeGreaterThanOrEqual(DISTRICT_6_BOUNDS.minLng);
      expect(report.longitude).toBeLessThanOrEqual(DISTRICT_6_BOUNDS.maxLng);
    }
  });

  it("enforces floodReportInputSchema District 6 bounds, water level limits, URL protocol, and strict keys", () => {
    const valid = floodReportInputSchema.parse({
      latitude: 10.7482,
      longitude: 106.6395,
      address: "  Đường Hậu Giang, Quận 6  ",
      waterLevelCm: 45,
      photoUrl: "https://example.com/flood.jpg",
      description: "Ngập nửa bánh xe",
      createdAt: "2026-11-25T03:50:00.000Z",
    });

    expect(valid.address).toBe("Đường Hậu Giang, Quận 6");
    expect(valid.createdAt).toBeInstanceOf(Date);

    const invalidCases: unknown[] = [
      { latitude: 10.71, longitude: 106.6395, waterLevelCm: 30 },
      { latitude: 10.78, longitude: 106.6395, waterLevelCm: 30 },
      { latitude: 10.7482, longitude: 106.6, waterLevelCm: 30 },
      { latitude: Number.NaN, longitude: 106.6395, waterLevelCm: 30 },
      { latitude: 10.7482, longitude: Number.POSITIVE_INFINITY, waterLevelCm: 30 },
      { latitude: 10.7482, longitude: 106.6395, waterLevelCm: 0 },
      { latitude: 10.7482, longitude: 106.6395, waterLevelCm: 301 },
      { latitude: 10.7482, longitude: 106.6395, waterLevelCm: 12.5 },
      {
        latitude: 10.7482,
        longitude: 106.6395,
        waterLevelCm: 25,
        photoUrl: "javascript:alert(1)",
      },
      {
        latitude: 10.7482,
        longitude: 106.6395,
        waterLevelCm: 25,
        address: "   ",
      },
      {
        latitude: 10.7482,
        longitude: 106.6395,
        waterLevelCm: 25,
        extraField: "disallowed",
      },
    ];

    for (const payload of invalidCases) {
      const result = floodReportInputSchema.safeParse(payload);
      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error).toBeInstanceOf(ZodError);
        expect(result.error.issues.length).toBeGreaterThan(0);
        expect("errors" in result.error).toBe(false);
      }
    }
  });

  it("validates reportVerificationInputSchema and seedUserSchema strictly", () => {
    expect(
      reportVerificationInputSchema.parse({
        reportId: " seed-report-01 ",
        verdict: "TRUE",
      }),
    ).toEqual({ reportId: "seed-report-01", verdict: "TRUE" });

    expect(
      seedUserSchema.parse({
        id: "seed-user-1",
        name: "Nguyễn Văn An",
        email: "an@example.com",
        emailVerified: true,
        role: "ADMIN",
      }),
    ).toMatchObject({ role: "ADMIN" });

    expect(
      reportVerificationInputSchema.safeParse({
        reportId: "seed-report-01",
        verdict: "MAYBE",
      }).success,
    ).toBe(false);

    expect(
      reportVerificationInputSchema.safeParse({
        reportId: "   ",
        verdict: "FALSE",
      }).success,
    ).toBe(false);

    expect(
      seedUserSchema.safeParse({
        id: "u1",
        name: "An",
        email: "not-an-email",
        emailVerified: true,
        role: "MEMBER",
      }).success,
    ).toBe(false);
  });

  it("rejects duplicate (reportId, userId), dangling references, and duplicate emails via seedDatasetSchema", () => {
    const base = buildDistrict6SeedDataset(DEFAULT_SEED_REFERENCE_TIME);

    const dupPair = structuredClone(base);
    dupPair.verifications.push({
      id: "seed-verif-dup",
      reportId: base.verifications[0].reportId,
      userId: base.verifications[0].userId,
      verdict: "FALSE",
    });
    const dupPairResult = seedDatasetSchema.safeParse(dupPair);
    expect(dupPairResult.success).toBe(false);
    if (!dupPairResult.success) {
      expect(
        dupPairResult.error.issues.some((i) =>
          i.message.includes("Duplicate verification pair"),
        ),
      ).toBe(true);
    }

    const danglingReportUser = structuredClone(base);
    danglingReportUser.reports[0].userId = "non-existent-user";
    expect(seedDatasetSchema.safeParse(danglingReportUser).success).toBe(false);

    const danglingVerifReport = structuredClone(base);
    danglingVerifReport.verifications[0].reportId = "non-existent-report";
    expect(seedDatasetSchema.safeParse(danglingVerifReport).success).toBe(false);

    const dupEmail = structuredClone(base);
    dupEmail.users[1].email = dupEmail.users[0].email.toUpperCase();
    expect(seedDatasetSchema.safeParse(dupEmail).success).toBe(false);
  });

  it("runs seedDatabase idempotently across double execution with reportId_userId composite keys", async () => {
    const mockClient = createMockSeedPrismaClient();
    const prismaLike = mockClient as unknown as PrismaClient;

    const first = await seedDatabase(prismaLike, {
      referenceNow: DEFAULT_SEED_REFERENCE_TIME,
    });
    const second = await seedDatabase(prismaLike, {
      referenceNow: DEFAULT_SEED_REFERENCE_TIME,
    });

    expect(first).toEqual({ users: 4, reports: 12, verifications: 10 });
    expect(second).toEqual({ users: 4, reports: 12, verifications: 10 });

    expect(mockClient.user.upsert).toHaveBeenCalledTimes(8);
    expect(mockClient.floodReport.upsert).toHaveBeenCalledTimes(24);
    expect(mockClient.reportVerification.upsert).toHaveBeenCalledTimes(20);

    expect(mockClient.reportVerification.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          reportId_userId: {
            reportId: "seed-report-01",
            userId: "seed-user-binh",
          },
        },
      }),
    );
  });

  it("rejects invalid seed dataset in seedDatabase before issuing any Prisma upserts", async () => {
    const mockClient = createMockSeedPrismaClient();
    const invalidDataset = buildDistrict6SeedDataset(
      DEFAULT_SEED_REFERENCE_TIME,
    );
    invalidDataset.reports[0].userId = "missing-user";

    await expect(
      seedDatabase(mockClient as unknown as PrismaClient, {
        dataset: invalidDataset,
      }),
    ).rejects.toThrow(ZodError);

    expect(mockClient.user.upsert).not.toHaveBeenCalled();
    expect(mockClient.floodReport.upsert).not.toHaveBeenCalled();
    expect(mockClient.reportVerification.upsert).not.toHaveBeenCalled();
  });
});
