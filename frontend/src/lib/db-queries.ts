import { z } from "zod";
import {
  Verdict,
  type FloodReport,
  type Prisma,
  type ReportVerification,
} from "./generated/prisma/client";
import {
  floodReportInputSchema,
  MAX_WATER_LEVEL_CM,
  MIN_WATER_LEVEL_CM,
  reportVerificationInputSchema,
  type FloodReportInput,
  type ReportVerificationInput,
} from "./validators/flood";

export const DEFAULT_QUERY_LIMIT = 100;
export const MAX_QUERY_LIMIT = 500;
export const HIDE_FALSE_EXCESS_THRESHOLD = 3;

export const entityIdSchema = (label: string) =>
  z
    .string({ error: `${label} must be a string` })
    .trim()
    .min(1, { error: `${label} cannot be empty` })
    .max(128, { error: `${label} cannot exceed 128 characters` });

export const boundingBoxSchema = z
  .strictObject(
    {
      minLat: z
        .number({ error: "minLat must be a finite number" })
        .finite({ error: "minLat must be a finite number" })
        .min(-90, { error: "minLat must be >= -90" })
        .max(90, { error: "minLat must be <= 90" }),
      maxLat: z
        .number({ error: "maxLat must be a finite number" })
        .finite({ error: "maxLat must be a finite number" })
        .min(-90, { error: "maxLat must be >= -90" })
        .max(90, { error: "maxLat must be <= 90" }),
      minLng: z
        .number({ error: "minLng must be a finite number" })
        .finite({ error: "minLng must be a finite number" })
        .min(-180, { error: "minLng must be >= -180" })
        .max(180, { error: "minLng must be <= 180" }),
      maxLng: z
        .number({ error: "maxLng must be a finite number" })
        .finite({ error: "maxLng must be a finite number" })
        .min(-180, { error: "maxLng must be >= -180" })
        .max(180, { error: "maxLng must be <= 180" }),
    },
    { error: "Invalid bounding box payload" },
  )
  .refine((bounds) => bounds.minLat <= bounds.maxLat, {
    error: "minLat must be less than or equal to maxLat",
    path: ["minLat"],
  })
  .refine((bounds) => bounds.minLng <= bounds.maxLng, {
    error: "minLng must be less than or equal to maxLng",
    path: ["minLng"],
  });

export const reportQueryOptionsSchema = z.strictObject(
  {
    limit: z
      .number({ error: "limit must be an integer" })
      .int({ error: "limit must be an integer" })
      .min(1, { error: "limit must be at least 1" })
      .max(MAX_QUERY_LIMIT, {
        error: `limit cannot exceed ${MAX_QUERY_LIMIT}`,
      })
      .optional(),
    since: z
      .date({ error: "since must be a valid Date" })
      .refine((value) => Number.isFinite(value.getTime()), {
        error: "since must be a valid Date",
      })
      .optional(),
    userId: entityIdSchema("User ID").optional(),
    minWaterLevelCm: z
      .number({ error: "minWaterLevelCm must be an integer" })
      .int({ error: "minWaterLevelCm must be an integer" })
      .min(MIN_WATER_LEVEL_CM, {
        error: `minWaterLevelCm must be at least ${MIN_WATER_LEVEL_CM}`,
      })
      .max(MAX_WATER_LEVEL_CM, {
        error: `minWaterLevelCm cannot exceed ${MAX_WATER_LEVEL_CM}`,
      })
      .optional(),
    /** When `true`, filters hidden reports (`shouldHide`) in memory after Prisma applies `take: limit`. */
    excludeHidden: z
      .boolean({ error: "excludeHidden must be a boolean" })
      .optional(),
  },
  { error: "Invalid report query options" },
);

const userReportQueryOptionsSchema = reportQueryOptionsSchema.omit({
  userId: true,
});

export type BoundingBox = z.infer<typeof boundingBoxSchema>;
/**
 * Optional filters for flood-report queries (`orderBy: { createdAt: "desc" }`).
 * Note: `excludeHidden: true` filters hidden reports in memory after Prisma `take: limit`.
 */
export type ReportQueryOptions = z.infer<typeof reportQueryOptionsSchema>;

export interface VerificationSummary {
  trueCount: number;
  falseCount: number;
  totalCount: number;
  netScore: number;
  shouldHide: boolean;
}

export type FloodReportWithVerifications = Prisma.FloodReportGetPayload<{
  include: { verifications: true };
}>;

export type FloodReportWithSummary = FloodReportWithVerifications & {
  verificationSummary: VerificationSummary;
};

export interface DeleteFloodReportResult {
  deleted: boolean;
  count: number;
}

export interface FloodDbClient {
  floodReport: {
    findMany(args: {
      where?: Prisma.FloodReportWhereInput;
      orderBy?:
        | Prisma.FloodReportOrderByWithRelationInput
        | Prisma.FloodReportOrderByWithRelationInput[];
      take?: number;
      include: { verifications: true };
    }): PromiseLike<FloodReportWithVerifications[]>;
    create(args: {
      data: Prisma.FloodReportUncheckedCreateInput;
    }): PromiseLike<FloodReport>;
    deleteMany(
      args?: Prisma.FloodReportDeleteManyArgs,
    ): PromiseLike<{ count: number }>;
  };
  reportVerification: {
    upsert(
      args: Prisma.ReportVerificationUpsertArgs,
    ): PromiseLike<ReportVerification>;
  };
}

export function summarizeReportVerifications(
  verifications: ReadonlyArray<Pick<ReportVerification, "verdict">>,
): VerificationSummary {
  let trueCount = 0;
  let falseCount = 0;

  for (const verification of verifications) {
    if (verification.verdict === Verdict.TRUE) {
      trueCount += 1;
    } else if (verification.verdict === Verdict.FALSE) {
      falseCount += 1;
    }
  }

  const totalCount = trueCount + falseCount;
  const netScore = trueCount - falseCount;
  const shouldHide = falseCount - trueCount >= HIDE_FALSE_EXCESS_THRESHOLD;

  return {
    trueCount,
    falseCount,
    totalCount,
    netScore,
    shouldHide,
  };
}

function attachVerificationSummaries(
  reports: ReadonlyArray<FloodReportWithVerifications>,
  excludeHidden: boolean | undefined,
): FloodReportWithSummary[] {
  const enriched = reports.map((report) => ({
    ...report,
    verificationSummary: summarizeReportVerifications(report.verifications),
  }));

  if (excludeHidden === true) {
    return enriched.filter((report) => !report.verificationSummary.shouldHide);
  }

  return enriched;
}

function buildOptionalReportWhereFilters(
  options: Omit<ReportQueryOptions, "limit" | "excludeHidden">,
): Prisma.FloodReportWhereInput {
  return {
    ...(options.since !== undefined
      ? { createdAt: { gte: options.since } }
      : {}),
    ...(options.userId !== undefined ? { userId: options.userId } : {}),
    ...(options.minWaterLevelCm !== undefined
      ? { waterLevelCm: { gte: options.minWaterLevelCm } }
      : {}),
  };
}

export async function findFloodReportsInBounds(
  client: FloodDbClient,
  bounds: BoundingBox,
  options: ReportQueryOptions = {},
): Promise<FloodReportWithSummary[]> {
  const validBounds = boundingBoxSchema.parse(bounds);
  const validOptions = reportQueryOptionsSchema.parse(options);

  const reports = await client.floodReport.findMany({
    where: {
      latitude: {
        gte: validBounds.minLat,
        lte: validBounds.maxLat,
      },
      longitude: {
        gte: validBounds.minLng,
        lte: validBounds.maxLng,
      },
      ...buildOptionalReportWhereFilters(validOptions),
    },
    orderBy: { createdAt: "desc" },
    take: validOptions.limit ?? DEFAULT_QUERY_LIMIT,
    include: { verifications: true },
  });

  return attachVerificationSummaries(reports, validOptions.excludeHidden);
}

export async function listRecentFloodReports(
  client: FloodDbClient,
  options: ReportQueryOptions = {},
): Promise<FloodReportWithSummary[]> {
  const validOptions = reportQueryOptionsSchema.parse(options);

  const reports = await client.floodReport.findMany({
    where: buildOptionalReportWhereFilters(validOptions),
    orderBy: { createdAt: "desc" },
    take: validOptions.limit ?? DEFAULT_QUERY_LIMIT,
    include: { verifications: true },
  });

  return attachVerificationSummaries(reports, validOptions.excludeHidden);
}

export async function listUserFloodReports(
  client: FloodDbClient,
  userId: string,
  options: Omit<ReportQueryOptions, "userId"> = {},
): Promise<FloodReportWithSummary[]> {
  const validUserId = entityIdSchema("User ID").parse(userId);
  const validOptions = userReportQueryOptionsSchema.parse(options);

  const reports = await client.floodReport.findMany({
    where: {
      userId: validUserId,
      ...buildOptionalReportWhereFilters(validOptions),
    },
    orderBy: { createdAt: "desc" },
    take: validOptions.limit ?? DEFAULT_QUERY_LIMIT,
    include: { verifications: true },
  });

  return attachVerificationSummaries(reports, validOptions.excludeHidden);
}

export async function createFloodReport(
  client: FloodDbClient,
  userId: string,
  input: FloodReportInput,
): Promise<FloodReport> {
  const validUserId = entityIdSchema("User ID").parse(userId);
  const validInput = floodReportInputSchema.parse(input);

  return client.floodReport.create({
    data: {
      userId: validUserId,
      latitude: validInput.latitude,
      longitude: validInput.longitude,
      address: validInput.address ?? null,
      waterLevelCm: validInput.waterLevelCm,
      photoUrl: validInput.photoUrl ?? null,
      description: validInput.description ?? null,
      ...(validInput.createdAt !== undefined
        ? { createdAt: validInput.createdAt }
        : {}),
    },
  });
}

export async function upsertReportVerification(
  client: FloodDbClient,
  userId: string,
  input: ReportVerificationInput,
): Promise<ReportVerification> {
  const validUserId = entityIdSchema("User ID").parse(userId);
  const validInput = reportVerificationInputSchema.parse(input);

  return client.reportVerification.upsert({
    where: {
      reportId_userId: {
        reportId: validInput.reportId,
        userId: validUserId,
      },
    },
    create: {
      reportId: validInput.reportId,
      userId: validUserId,
      verdict: validInput.verdict,
    },
    update: {
      verdict: validInput.verdict,
    },
  });
}

export async function deleteFloodReportByOwner(
  client: FloodDbClient,
  reportId: string,
  userId: string,
): Promise<DeleteFloodReportResult> {
  const validReportId = entityIdSchema("Report ID").parse(reportId);
  const validUserId = entityIdSchema("User ID").parse(userId);

  const result = await client.floodReport.deleteMany({
    where: {
      id: validReportId,
      userId: validUserId,
    },
  });

  return {
    deleted: result.count > 0,
    count: result.count,
  };
}
