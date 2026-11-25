import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("dotenv/config", () => ({}));

const TESTS_DIR = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(TESTS_DIR, "..");
const REPO_ROOT = path.resolve(FRONTEND_DIR, "..");
const SCHEMA_PATH = path.join(REPO_ROOT, "database", "prisma", "schema.prisma");
const PACKAGE_JSON_PATH = path.join(FRONTEND_DIR, "package.json");

function extractBlock(source: string, headerPattern: RegExp): string {
  const match = headerPattern.exec(source);
  if (!match || match.index === undefined) {
    throw new Error(`Block not found for pattern: ${headerPattern}`);
  }
  const openBrace = source.indexOf("{", match.index);
  if (openBrace === -1) {
    throw new Error(`Opening brace not found for pattern: ${headerPattern}`);
  }

  let depth = 0;
  for (let i = openBrace; i < source.length; i += 1) {
    if (source[i] === "{") {
      depth += 1;
    } else if (source[i] === "}") {
      depth -= 1;
      if (depth === 0) {
        return source.slice(openBrace + 1, i);
      }
    }
  }

  throw new Error(`Unclosed block for pattern: ${headerPattern}`);
}

describe("Prisma 7 schema, package pins, and prisma.config.ts invariants", () => {
  const originalDatabaseUrl = process.env.DATABASE_URL;

  afterEach(() => {
    if (originalDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = originalDatabaseUrl;
    }
    vi.resetModules();
  });

  it("pins Prisma 7 (< 8.0.0), @prisma/adapter-pg, Zod 4, and Vitest 5 in frontend/package.json", () => {
    const raw = fs.readFileSync(PACKAGE_JSON_PATH, "utf8");
    const pkg = JSON.parse(raw) as {
      type: string;
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };

    expect(pkg.type).toBe("module");
    expect(pkg.scripts.test).toBe("vitest run");
    expect(pkg.scripts["prisma:validate"]).toBe("prisma validate");
    expect(pkg.scripts["prisma:generate"]).toBe("prisma generate");

    expect(pkg.dependencies["@prisma/client"]).toMatch(/^7\.\d+\.\d+$/);
    expect(pkg.dependencies["@prisma/adapter-pg"]).toMatch(/^7\.\d+\.\d+$/);
    expect(pkg.devDependencies.prisma).toMatch(/^7\.\d+\.\d+$/);
    expect(pkg.dependencies.pg).toBeDefined();
    expect(pkg.dependencies.dotenv).toBeDefined();
    expect(pkg.dependencies.zod).toMatch(/^\^?4\./);
    expect(pkg.devDependencies.vitest).toMatch(/^\^?5\./);
    expect(pkg.devDependencies.typescript).toBeDefined();
    expect(pkg.devDependencies.tsx).toBeDefined();
  });

  it("configures Prisma 7 generator output in frontend/src/lib and datasource without url", () => {
    const schema = fs.readFileSync(SCHEMA_PATH, "utf8");
    const generatorBlock = extractBlock(schema, /^generator\s+client\s*\{/m);
    const datasourceBlock = extractBlock(schema, /^datasource\s+db\s*\{/m);

    expect(generatorBlock).toMatch(/provider\s*=\s*"prisma-client"/);
    expect(generatorBlock).toMatch(
      /output\s*=\s*"\.\.\/\.\.\/frontend\/src\/lib\/generated\/prisma"/,
    );
    expect(generatorBlock).toMatch(/moduleFormat\s*=\s*"esm"/);

    expect(datasourceBlock).toMatch(/provider\s*=\s*"postgresql"/);
    expect(datasourceBlock).not.toMatch(/\burl\s*=/);
  });

  it("formats Role and Verdict enum values strictly one value per line", () => {
    const schema = fs.readFileSync(SCHEMA_PATH, "utf8");

    const roleLines = extractBlock(schema, /^enum\s+Role\s*\{/m)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("//"));

    const verdictLines = extractBlock(schema, /^enum\s+Verdict\s*\{/m)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0 && !line.startsWith("//"));

    expect(roleLines).toEqual(["MEMBER", "ADMIN"]);
    expect(verdictLines).toEqual(["TRUE", "FALSE"]);
    for (const line of [...roleLines, ...verdictLines]) {
      expect(line).toMatch(/^[A-Z0-9_]+$/);
    }
  });

  it("defines Better Auth 1.7 tables and 2 business models with cascade deletes, composite unique, and indexes", () => {
    const schema = fs.readFileSync(SCHEMA_PATH, "utf8");
    const modelNames = Array.from(
      schema.matchAll(/^model\s+([A-Za-z0-9_]+)\s*\{/gm),
      (match) => match[1],
    );

    expect(modelNames).toEqual([
      "User",
      "Session",
      "Account",
      "Verification",
      "FloodReport",
      "ReportVerification",
    ]);

    const userBlock = extractBlock(schema, /^model\s+User\s*\{/m);
    expect(userBlock).toMatch(/role\s+Role\s+@default\(MEMBER\)/);
    expect(userBlock).toMatch(/@@map\("user"\)/);

    const sessionBlock = extractBlock(schema, /^model\s+Session\s*\{/m);
    expect(sessionBlock).toMatch(/onDelete:\s*Cascade/);

    const accountBlock = extractBlock(schema, /^model\s+Account\s*\{/m);
    expect(accountBlock).toMatch(/onDelete:\s*Cascade/);

    const floodReportBlock = extractBlock(schema, /^model\s+FloodReport\s*\{/m);
    expect(floodReportBlock).toMatch(/latitude\s+Float/);
    expect(floodReportBlock).toMatch(/longitude\s+Float/);
    expect(floodReportBlock).toMatch(/waterLevelCm\s+Int/);
    expect(floodReportBlock).toMatch(/onDelete:\s*Cascade/);
    expect(floodReportBlock).toMatch(/@@index\(\[latitude,\s*longitude\]\)/);
    expect(floodReportBlock).toMatch(/@@index\(\[createdAt\]\)/);
    expect(floodReportBlock).toMatch(/@@index\(\[userId\]\)/);

    const verificationBlock = extractBlock(
      schema,
      /^model\s+ReportVerification\s*\{/m,
    );
    expect(verificationBlock).toMatch(/@@unique\(\[reportId,\s*userId\]\)/);
    const cascadeMatches = verificationBlock.match(/onDelete:\s*Cascade/g) ?? [];
    expect(cascadeMatches).toHaveLength(2);
  });

  it("loads offline fallback URL in prisma.config.ts when DATABASE_URL is unset", async () => {
    delete process.env.DATABASE_URL;
    vi.resetModules();
    const offlineConfigModule = await import("../prisma.config");
    const offlineConfig = offlineConfigModule.default;

    expect(offlineConfig.schema).toBe("../database/prisma/schema.prisma");
    expect(offlineConfig.migrations?.path).toBe("../database/prisma/migrations");
    expect(offlineConfig.migrations?.seed).toBe("tsx ../database/prisma/seed.ts");
    expect(offlineConfig.datasource?.url).toBe(
      "postgresql://offline:offline@localhost:5432/offline",
    );
  }, 15_000);

  it("honors DATABASE_URL env overrides in prisma.config.ts", async () => {
    const overrideUrl =
      "postgresql://tester:secret@ep-demo.ap-southeast-1.aws.neon.tech/flood_db?sslmode=require";
    process.env.DATABASE_URL = overrideUrl;
    vi.resetModules();
    const envConfigModule = await import("../prisma.config");

    expect(envConfigModule.default.datasource?.url).toBe(overrideUrl);
  }, 15_000);
});
