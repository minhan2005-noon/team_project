import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(TESTS_DIR, "..", "..");
const MIGRATIONS_DIR = path.join(REPO_ROOT, "database", "prisma", "migrations");
const MIGRATION_LOCK_PATH = path.join(MIGRATIONS_DIR, "migration_lock.toml");
const INIT_MIGRATION_PATH = path.join(
  MIGRATIONS_DIR,
  "0001_init",
  "migration.sql",
);

function hasAnyBom(bytes: Buffer): boolean {
  const utf8Bom =
    bytes.length >= 3 &&
    bytes[0] === 0xef &&
    bytes[1] === 0xbb &&
    bytes[2] === 0xbf;
  const utf16LeBom = bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe;
  const utf16BeBom = bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff;
  return utf8Bom || utf16LeBom || utf16BeBom;
}

describe("Offline PostgreSQL DDL migration invariants", () => {
  it("stores 0001_init/migration.sql and migration_lock.toml as BOM-free UTF-8 locked to postgresql", () => {
    const sqlBytes = fs.readFileSync(INIT_MIGRATION_PATH);
    const lockBytes = fs.readFileSync(MIGRATION_LOCK_PATH);

    expect(hasAnyBom(sqlBytes)).toBe(false);
    expect(hasAnyBom(lockBytes)).toBe(false);
    expect(sqlBytes.subarray(0, 6).toString("ascii")).toBe("-- Cre");
    expect(lockBytes.subarray(0, 6).toString("ascii")).toBe("# Plea");
    expect(lockBytes.toString("utf8")).toMatch(/provider\s*=\s*"postgresql"/);
  });

  it("declares Role and Verdict enums and all 6 application tables in SQL", () => {
    const sql = fs.readFileSync(INIT_MIGRATION_PATH, "utf8");

    expect(sql).toContain(
      `CREATE TYPE "Role" AS ENUM ('MEMBER', 'ADMIN');`,
    );
    expect(sql).toContain(
      `CREATE TYPE "Verdict" AS ENUM ('TRUE', 'FALSE');`,
    );

    const expectedTables = [
      "user",
      "session",
      "account",
      "verification",
      "flood_report",
      "report_verification",
    ];
    for (const tableName of expectedTables) {
      expect(sql).toContain(`CREATE TABLE "${tableName}"`);
    }

    expect(sql).toMatch(/"role"\s+"Role"\s+NOT NULL\s+DEFAULT\s+'MEMBER'/);
    expect(sql).toMatch(/"latitude"\s+DOUBLE PRECISION\s+NOT NULL/);
    expect(sql).toMatch(/"longitude"\s+DOUBLE PRECISION\s+NOT NULL/);
    expect(sql).toMatch(/"waterLevelCm"\s+INTEGER\s+NOT NULL/);
    expect(sql).toMatch(/"verdict"\s+"Verdict"\s+NOT NULL/);
  });

  it("creates spatial, timestamp, userId, and composite unique SQL indexes", () => {
    const sql = fs.readFileSync(INIT_MIGRATION_PATH, "utf8");

    expect(sql).toContain(
      `CREATE INDEX "flood_report_latitude_longitude_idx" ON "flood_report"("latitude", "longitude");`,
    );
    expect(sql).toContain(
      `CREATE INDEX "flood_report_createdAt_idx" ON "flood_report"("createdAt");`,
    );
    expect(sql).toContain(
      `CREATE INDEX "flood_report_userId_idx" ON "flood_report"("userId");`,
    );
    expect(sql).toContain(
      `CREATE INDEX "report_verification_userId_idx" ON "report_verification"("userId");`,
    );
    expect(sql).toContain(
      `CREATE INDEX "report_verification_reportId_idx" ON "report_verification"("reportId");`,
    );
    expect(sql).toContain(
      `CREATE UNIQUE INDEX "report_verification_reportId_userId_key" ON "report_verification"("reportId", "userId");`,
    );
  });

  it("enforces ON DELETE CASCADE across all 5 foreign keys", () => {
    const sql = fs.readFileSync(INIT_MIGRATION_PATH, "utf8");
    const fkStatements =
      sql.match(/ALTER TABLE\s+"[^"]+"\s+ADD CONSTRAINT\s+[^;]+;/g) ?? [];

    expect(fkStatements).toHaveLength(5);
    for (const stmt of fkStatements) {
      expect(stmt).toContain("FOREIGN KEY");
      expect(stmt).toContain("ON DELETE CASCADE");
      expect(stmt).not.toContain("ON DELETE RESTRICT");
      expect(stmt).not.toContain("ON DELETE SET NULL");
    }

    expect(sql).toContain(
      `ALTER TABLE "flood_report" ADD CONSTRAINT "flood_report_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;`,
    );
    expect(sql).toContain(
      `ALTER TABLE "report_verification" ADD CONSTRAINT "report_verification_reportId_fkey" FOREIGN KEY ("reportId") REFERENCES "flood_report"("id") ON DELETE CASCADE ON UPDATE CASCADE;`,
    );
    expect(sql).toContain(
      `ALTER TABLE "report_verification" ADD CONSTRAINT "report_verification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "user"("id") ON DELETE CASCADE ON UPDATE CASCADE;`,
    );
  });
});
