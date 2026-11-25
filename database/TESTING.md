# Offline Database Testing Specification (Vitest 5 + Prisma 7 + Zod 4)

## 1. Purpose & Offline Scope

This document defines the offline automated test suite and verification procedure for the Flood Reporting database module (`PHY10615`, `Quân #3 - Database`) on branch `feat/db-indexes-tests`.

- **Zero live database dependency**: All checks execute with `DATABASE_URL` unset (`Remove-Item Env:DATABASE_URL`) and make zero TCP connections to Neon PostgreSQL.
- **Cross-reference to Neon SQL / Migration Runbook**: Live PostgreSQL deployment, Neon Console SQL Editor verification (`pg_indexes`, `pg_constraint`, `BEGIN; ... ROLLBACK;`), and offline `prisma migrate diff` drift checks are documented in [`database/RUNBOOK_NEON.md`](./RUNBOOK_NEON.md) (Sections A–C) and are intentionally not duplicated here.

> **Windows PowerShell Note**: Run all commands from `frontend/` using `npm.cmd` and `npx.cmd` (not `npm` or `npx`) so PowerShell does not invoke blocked `.ps1` shims.

---

## 2. Vitest 5 & TypeScript Configuration

| File | Role | Key Settings |
|---|---|---|
| `frontend/vitest.config.ts` | Vitest 5 runner config | `environment: "node"`, `include: ["tests/**/*.test.ts"]`, excludes `src/lib/generated/**`, `clearMocks: true`, `globals: false` |
| `frontend/tsconfig.json` | Strict TypeScript config | Keeps `types: ["node"]` (no `vitest/globals`); `include` covers `src/**/*.ts`, `prisma.config.ts`, `vitest.config.ts`, `tests/**/*.ts`, `../database/prisma/**/*.ts` |
| `frontend/package.json` | Test scripts | Adds `"test": "vitest run"` and `"test:watch": "vitest"` without installing extra npm packages (`package-lock.json` unchanged) |
| `frontend/src/lib/db-queries.ts` | Query & verification helpers | Non-generic structural `FloodDbClient` DI interface (`findMany`, `create`, `deleteMany`, `upsert`), Zod 4 input/bounds validation, `summarizeReportVerifications` |

### Vitest 5 Mocking Rules

1. **Explicit imports (`globals: false`)**: Every test file imports `{ describe, it, expect, vi, ... }` explicitly from `"vitest"` so `frontend/src/**` and `database/prisma/**` stay free of ambient test globals.
2. **Constructor mocks (`pg.Pool`, `PrismaPg`, `PrismaClient`)**: Vitest 5 enforces `Reflect.construct` when a mock is called with `new`. Always use `vi.fn(function (...) { ... })` or `class` inside `vi.hoisted(...)` + top-level `vi.mock(...)` — never arrow functions or `.mockReturnValue(...)`.
3. **`clearMocks: true` & singleton tests (`db.ts`)**: Vitest 5 clears `.mock.calls` before each `it(...)` while keeping mock implementations intact. Because `frontend/src/lib/db.ts` initializes `globalThis.prisma` at module import time, singleton tests delete `globalThis.prisma`, call `vi.resetModules()`, and dynamically `await import("../src/lib/db")` inside the test body.
4. **Structural DI (`FloodDbClient`)**: `db-queries.ts` accepts any client matching `FloodDbClient` (`PromiseLike` return types, concrete `include: { verifications: true }` on `findMany`). Compile-time typechecking (`tsc --noEmit`) verifies both real `PrismaClient` / `Prisma.TransactionClient` and plain `vi.fn(...)` doubles satisfy `FloodDbClient` with zero `as any` casts.
5. **Zod 4 error inspection**: Zod 4 (`4.6.7`) exposes validation failures via `error.issues` (`.errors` does not exist).
6. **Per-test timeout for dynamic `prisma.config.ts` imports**: The two `prisma.config.ts` tests in `tests/schema-config.test.ts` (`T05`, `T06`) each specify a `15_000` ms per-test timeout so cold Vite transforms and `"prisma/config"` / `effect` module loading never exceed Vitest's `5000ms` default under parallel worker contention.

---

## 3. Offline Test Matrix (24 Tests Across 4 Files)

| ID | Test File | Component Under Test | Scenario / Invariant Verified |
|---|---|---|---|
| T01 | `tests/schema-config.test.ts` | `frontend/package.json` | Prisma 7 (`< 8.0.0`), `@prisma/adapter-pg`, `pg`, `dotenv`, Zod 4, Vitest 5 pins and `"test": "vitest run"` script |
| T02 | `tests/schema-config.test.ts` | `database/prisma/schema.prisma` | `generator client` (`prisma-client`, `output = "../../frontend/src/lib/generated/prisma"`, `esm`) and `datasource db` without `url` |
| T03 | `tests/schema-config.test.ts` | `database/prisma/schema.prisma` | `enum Role` (`MEMBER`, `ADMIN`) and `enum Verdict` (`TRUE`, `FALSE`) formatted one value per line |
| T04 | `tests/schema-config.test.ts` | `database/prisma/schema.prisma` | Better Auth 1.7 (`User`, `Session`, `Account`, `Verification`) + 2 domain models (`FloodReport`, `ReportVerification`), `onDelete: Cascade`, `@@unique([reportId, userId])`, `[latitude, longitude]`, `[createdAt]`, `[userId]` |
| T05 | `tests/schema-config.test.ts` | `frontend/prisma.config.ts` | Loads offline fallback URL and schema/migration/seed paths when `DATABASE_URL` is unset (`15_000` ms timeout) |
| T06 | `tests/schema-config.test.ts` | `frontend/prisma.config.ts` | Honors `DATABASE_URL` env override after `vi.resetModules()` (`15_000` ms timeout) |
| T07 | `tests/migration-ddl.test.ts` | `0001_init/migration.sql`, `migration_lock.toml` | Zero UTF-8/UTF-16 BOM, expected ASCII headers, `provider = "postgresql"` lock |
| T08 | `tests/migration-ddl.test.ts` | `0001_init/migration.sql` | `CREATE TYPE "Role"`, `CREATE TYPE "Verdict"`, and 6 `CREATE TABLE` DDL definitions |
| T09 | `tests/migration-ddl.test.ts` | `0001_init/migration.sql` | Spatial, timestamp, userId, verification, and `report_verification_reportId_userId_key` unique indexes |
| T10 | `tests/migration-ddl.test.ts` | `0001_init/migration.sql` | All 5 foreign key constraints enforce `ON DELETE CASCADE` (no `RESTRICT`/`SET NULL`) |
| T11 | `tests/validators-seed.test.ts` | `database/prisma/seed-data.ts` | District 6 dataset (`>= 4` users with `MEMBER` & `ADMIN`, `>= 12` reports across Hậu Giang, Minh Phụng, Phạm Đình Hổ, all 3 age buckets `<1h`, `1h-24h`, `>24h`) |
| T12 | `tests/validators-seed.test.ts` | `floodReportInputSchema` | Valid payload + boundary rejections (District 6 lat/lng, `NaN`/`Infinity`, `waterLevelCm` `0`/`301`/`12.5`, non-HTTP `photoUrl`, blank strings, extra keys) |
| T13 | `tests/validators-seed.test.ts` | `reportVerificationInputSchema`, `seedUserSchema` | `TRUE`/`FALSE`, `MEMBER`/`ADMIN`, trimmed IDs, invalid verdict/email/whitespace rejection |
| T14 | `tests/validators-seed.test.ts` | `seedDatasetSchema` | Cross-entity `.superRefine` rejects duplicate `(reportId, userId)`, dangling `userId`/`reportId`, duplicate emails |
| T15 | `tests/validators-seed.test.ts` | `seedDatabase` (`database/prisma/seed.ts`) | Idempotent double-run upserts (`4` users, `12` reports, `10` verifications per run) with `reportId_userId` composite key |
| T16 | `tests/validators-seed.test.ts` | `seedDatabase` (`database/prisma/seed.ts`) | Rejects invalid dataset with `ZodError` before issuing any Prisma upsert (`0` calls) |
| T17 | `tests/db-client-queries.test.ts` | `createPrismaClient`, `createSeedPrismaClient` (`src/lib/db.ts`) | Instantiates `pg.Pool({ connectionString, connectionTimeoutMillis: 5000 })`, registers `pool.on("error")`, wraps `PrismaPg(pool)`, passes `{ adapter }` to `PrismaClient` |
| T18 | `tests/db-client-queries.test.ts` | `prisma` singleton (`src/lib/db.ts`) | Uses offline fallback URL when `DATABASE_URL` is unset and reuses `globalThis.prisma` across `vi.resetModules()` |
| T19 | `tests/db-client-queries.test.ts` | `findFloodReportsInBounds` (`src/lib/db-queries.ts`) | Spatial `gte`/`lte`, `orderBy: { createdAt: "desc" }`, optional `since`/`minWaterLevelCm`/`limit`, `excludeHidden`, inverted-bounds guard, compile-time `PrismaClient` assignability |
| T20 | `tests/db-client-queries.test.ts` | `listRecentFloodReports`, `listUserFloodReports` | Descending `createdAt` ordering, `userId` index filter, trimming, blank `userId` rejection |
| T21 | `tests/db-client-queries.test.ts` | `createFloodReport` | Pre-DB Zod 4 rejection (`0` `create` calls), optional `null` normalization, `userId` attachment |
| T22 | `tests/db-client-queries.test.ts` | `upsertReportVerification` | Pre-DB Zod 4 guard + composite `reportId_userId` upsert |
| T23 | `tests/db-client-queries.test.ts` | `deleteFloodReportByOwner` | Atomic `deleteMany({ where: { id, userId } })` alignment with `onDelete: Cascade`, `deleted` boolean mapping |
| T24 | `tests/db-client-queries.test.ts` | `summarizeReportVerifications` | Computes `trueCount`, `falseCount`, `totalCount`, `netScore`, and `shouldHide` (`falseCount - trueCount >= 3`) across boundaries (`0`, `2`, `3`, `5`) |

---

## 4. Offline Execution Runbook (PowerShell)

Run from `C:\Users\Admin\.gemini\antigravity\scratch\team_project\frontend` with `DATABASE_URL` unset:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue

npx.cmd prisma validate
npx.cmd prisma generate
npx.cmd tsc --noEmit
npm.cmd run seed:validate
npx.cmd vitest run
npm.cmd test
```

### Pass Criteria
- `npx.cmd prisma validate` exits `0` (`schema.prisma is valid`).
- `npx.cmd prisma generate` exits `0` into `frontend/src/lib/generated/prisma`.
- `npx.cmd tsc --noEmit` exits `0` with zero diagnostics across `src/`, `tests/`, `vitest.config.ts`, `prisma.config.ts`, and `../database/prisma/`.
- `npm.cmd run seed:validate` outputs `[seed:validate] Validated District 6 dataset: 4 users, 12 flood reports, 10 verifications.` and exits `0`.
- `npx.cmd vitest run` and `npm.cmd test` exit `0` with all `24` tests passing across `4` test files (`0` skipped, `0` failed, `0` live DB calls).
