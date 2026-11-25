import "../../frontend/src/lib/env";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  validateSeedDataset,
  type SeedDataset,
} from "../../frontend/src/lib/validators/flood";
import type { PrismaClient } from "../../frontend/src/lib/generated/prisma/client";
import {
  buildDistrict6SeedDataset,
  DEFAULT_SEED_REFERENCE_TIME,
} from "./seed-data";

export interface SeedSummary {
  users: number;
  reports: number;
  verifications: number;
}

export interface SeedDatabaseOptions {
  referenceNow?: Date;
  dataset?: unknown;
}

export async function seedDatabase(
  prismaClient: PrismaClient,
  options: SeedDatabaseOptions = {},
): Promise<SeedSummary> {
  const rawDataset =
    options.dataset ??
    buildDistrict6SeedDataset(options.referenceNow ?? new Date());
  const validated: SeedDataset = validateSeedDataset(rawDataset);

  for (const user of validated.users) {
    await prismaClient.user.upsert({
      where: { id: user.id },
      create: {
        id: user.id,
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        image: user.image ?? null,
      },
      update: {
        name: user.name,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        image: user.image ?? null,
      },
    });
  }

  for (const report of validated.reports) {
    await prismaClient.floodReport.upsert({
      where: { id: report.id },
      create: {
        id: report.id,
        userId: report.userId,
        latitude: report.latitude,
        longitude: report.longitude,
        address: report.address,
        waterLevelCm: report.waterLevelCm,
        photoUrl: report.photoUrl ?? null,
        description: report.description ?? null,
        createdAt: report.createdAt,
      },
      update: {
        userId: report.userId,
        latitude: report.latitude,
        longitude: report.longitude,
        address: report.address,
        waterLevelCm: report.waterLevelCm,
        photoUrl: report.photoUrl ?? null,
        description: report.description ?? null,
        createdAt: report.createdAt,
      },
    });
  }

  for (const verification of validated.verifications) {
    await prismaClient.reportVerification.upsert({
      where: {
        reportId_userId: {
          reportId: verification.reportId,
          userId: verification.userId,
        },
      },
      create: {
        id: verification.id,
        reportId: verification.reportId,
        userId: verification.userId,
        verdict: verification.verdict,
        ...(verification.createdAt ? { createdAt: verification.createdAt } : {}),
      },
      update: {
        verdict: verification.verdict,
      },
    });
  }

  return {
    users: validated.users.length,
    reports: validated.reports.length,
    verifications: validated.verifications.length,
  };
}

export function isDirectExecution(): boolean {
  const entry = process.argv[1];
  if (!entry) {
    return false;
  }

  try {
    const resolvedEntry = fs.realpathSync(path.resolve(entry));
    const resolvedSelf = fs.realpathSync(fileURLToPath(import.meta.url));
    if (process.platform === "win32") {
      return resolvedEntry.toLowerCase() === resolvedSelf.toLowerCase();
    }
    return resolvedEntry === resolvedSelf;
  } catch {
    return false;
  }
}

async function runCli(argv: string[] = process.argv.slice(2)): Promise<void> {
  const isValidationOnly =
    argv.includes("--dry-run") || argv.includes("--validate-only");

  if (isValidationOnly) {
    const validated = validateSeedDataset(
      buildDistrict6SeedDataset(DEFAULT_SEED_REFERENCE_TIME),
    );
    console.log(
      `[seed:validate] Validated District 6 dataset: ${validated.users.length} users, ${validated.reports.length} flood reports, ${validated.verifications.length} verifications.`,
    );
    return;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error(
      "DATABASE_URL environment variable is required when running database seed without --dry-run or --validate-only.",
    );
  }

  const { createSeedPrismaClient } = await import("../../frontend/src/lib/db");
  const { prisma, pool } = createSeedPrismaClient(databaseUrl);

  try {
    const summary = await seedDatabase(prisma);
    console.log(
      `[seed] Seeded District 6 dataset: ${summary.users} users, ${summary.reports} flood reports, ${summary.verifications} verifications.`,
    );
  } finally {
    await prisma.$disconnect();
    if (!pool.ended) {
      await pool.end();
    }
  }
}

if (isDirectExecution()) {
  runCli().catch((error: unknown) => {
    console.error("Database seed failed:", error);
    process.exitCode = 1;
  });
}
