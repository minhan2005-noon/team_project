# Neon PostgreSQL Migration & Verification Runbook (Prisma ORM 7)

## Overview & File Locations

This runbook covers **offline SQL migration generation/validation** and **Neon PostgreSQL deployment & verification** for the Flood Reporting database module (`PHY10615`, `Quân #3 - Database`).

| Artifact | Path | Purpose |
|---|---|---|
| Prisma 7 Schema | `database/prisma/schema.prisma` | Authoritative data model (`Role`, `Verdict`, `User`, `Session`, `Account`, `Verification`, `FloodReport`, `ReportVerification`) |
| Prisma 7 Config | `frontend/prisma.config.ts` | Configures `schema`, `migrations.path`, `migrations.seed`, and offline-safe `datasource.url` fallback |
| Migration Lock | `database/prisma/migrations/migration_lock.toml` | Locks Prisma Migrate provider to `postgresql` |
| Initial Migration DDL | `database/prisma/migrations/0001_init/migration.sql` | Pure UTF-8 (no BOM) PostgreSQL DDL generated offline from `schema.prisma` |
| Unused Placeholder | `database/do.sql` | Empty (`0`-byte) pre-existing placeholder — **do not use**; `0001_init/migration.sql` is the authoritative migration |

> **Windows PowerShell Note**: Run all Prisma CLI commands from `frontend/` using **`npx.cmd`** (not `npx`) so PowerShell does not invoke blocked `.ps1` shims.

---

## Section A — Offline Migration Generation & Validation (No Live Neon DB)

`frontend/prisma.config.ts` falls back to `postgresql://offline:offline@localhost:5432/offline` when `DATABASE_URL` is unset, allowing schema validation, client generation, and SQL diffing without a live PostgreSQL server.

### A1. Generate `0001_init/migration.sql` Offline

From `frontend/` with `DATABASE_URL` unset:

```powershell
Set-Location "frontend"
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path "..\database\prisma\migrations\0001_init" -Force | Out-Null
npx.cmd prisma migrate diff --from-empty --to-schema ../database/prisma/schema.prisma --script --output ../database/prisma/migrations/0001_init/migration.sql
```

#### Windows PowerShell UTF-8 (No BOM) & Banner Warning

- **Do NOT** use `>` (`Out-File`) in Windows PowerShell 5.1: `>` writes **UTF-16LE with BOM (`FF FE`)** and `Out-File -Encoding utf8` writes a **UTF-8 BOM (`EF BB BF`)**.
- **Do NOT** redirect `2>&1 >` into the SQL file: Prisma prints `Loaded Prisma config from prisma.config.ts.` to stderr, which would corrupt the SQL file.
- Always use `--output` (or `[System.IO.File]::WriteAllText(..., (New-Object System.Text.UTF8Encoding($false)))` for `migration_lock.toml`) and verify the leading bytes have no BOM (`2D 2D 20 43 72 65` = `-- Cre` for `migration.sql`; `23 20 50 6C 65 61` = `# Plea` for `migration_lock.toml`).

### A2. Offline Validation & Idempotency Checks

Run all checks from `frontend/` with `DATABASE_URL` unset:

```powershell
Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue

# 1. Validate Prisma schema syntax and relations
npx.cmd prisma validate

# 2. Regenerate Prisma 7 client into frontend/src/lib/generated/prisma
npx.cmd prisma generate

# 3. Verify schema self-diff is empty (exit code 0)
npx.cmd prisma migrate diff --from-schema ../database/prisma/schema.prisma --to-schema ../database/prisma/schema.prisma --script --exit-code

# 4. Offline idempotency / drift check against committed 0001_init/migration.sql
$tmpSql = Join-Path $env:TEMP "verify_0001_init.sql"
npx.cmd prisma migrate diff --from-empty --to-schema ../database/prisma/schema.prisma --script --output $tmpSql
$expected = (Get-Content -Raw "..\database\prisma\migrations\0001_init\migration.sql") -replace "`r`n", "`n"
$actual   = (Get-Content -Raw $tmpSql) -replace "`r`n", "`n"
if ($expected -ne $actual) { throw "Migration SQL drift detected!" }
Remove-Item $tmpSql -Force

# 5. Confirm zero BOM on migration.sql and migration_lock.toml
$sqlBytes  = [System.IO.File]::ReadAllBytes("..\database\prisma\migrations\0001_init\migration.sql")
$lockBytes = [System.IO.File]::ReadAllBytes("..\database\prisma\migrations\migration_lock.toml")
($sqlBytes[0..5]  | ForEach-Object { $_.ToString("X2") }) -join " "   # Expect: 2D 2D 20 43 72 65
($lockBytes[0..5] | ForEach-Object { $_.ToString("X2") }) -join " "   # Expect: 23 20 50 6C 65 61
```

> **Why `--from-migrations` is NOT used offline**: In Prisma `7.10.1`, running `prisma migrate diff --from-migrations ../database/prisma/migrations ...` requires a live shadow database (`Error: You must set datasource.shadowDatabaseUrl in your prisma.config.ts if you want to diff a migrations directory.`). Therefore, offline drift verification compares regenerated `--from-empty --to-schema` output against `0001_init/migration.sql`.

---

## Section B — Applying to Neon PostgreSQL

### Direct (Unpooled) vs. `-pooler` Connection Strings

Neon provides two connection string variants under **Connect** in the Neon Console:

| Connection String | Hostname Pattern | Use Case |
|---|---|---|
| **Direct (Unpooled)** | `ep-...region.aws.neon.tech` (**no** `-pooler`) | **Required** for Prisma Migrate CLI (`migrate deploy`, `migrate resolve`, `migrate status`) because PgBouncer transaction pooling breaks PostgreSQL session advisory locks (`pg_advisory_lock`). |
| **Pooled (`-pooler`)** | `ep-...-pooler.region.aws.neon.tech` | Runtime application traffic (`PrismaClient` + `@prisma/adapter-pg` + `pg.Pool` in Next.js / Vercel). |

- Always include `?sslmode=require` on Neon connection strings.
- **Security**: Never commit `.env`, `.env.*`, `he_thong_moi_truong/`, or `tài_liệu_dự_án/` to Git. Store `DATABASE_URL` only in local untracked `frontend/.env` or hosting environment variables.

---

### Scenario 1: TCP Port `5432` Is Blocked (Neon Console SQL Editor Fallback)

Use this workflow when campus/corporate firewalls block outbound PostgreSQL TCP port `5432` (Neon Console communicates over HTTPS `443`):

1. Open your Neon project in the browser -> select the target **Branch** and **Database** -> open **SQL Editor**.
2. Open `database/prisma/migrations/0001_init/migration.sql`, copy its **entire contents**, paste into the Neon SQL Editor, and click **Run**.
3. Run the read-only and transactional verification queries in **Section C** inside the Neon SQL Editor to confirm all enums, tables, indexes, unique indexes, and `ON DELETE CASCADE` foreign keys exist.
4. **Later, when TCP port `5432` is reachable** (e.g., home network, hotspot, or CI/CD runner), reconcile Prisma's `_prisma_migrations` history table using the **direct (unpooled)** `DATABASE_URL` **before** running any future `prisma migrate deploy`:

   ```powershell
   Set-Location "frontend"
   $env:DATABASE_URL = "postgresql://<user>:<password>@<direct-host-without-pooler>/<db>?sslmode=require"
   npx.cmd prisma migrate resolve --applied 0001_init
   npx.cmd prisma migrate status
   ```

   Expected: `0001_init` is recorded in `_prisma_migrations` without re-executing `migration.sql`, and `prisma migrate status` reports `Database schema is up to date!`.

---

### Scenario 2: TCP Port `5432` Is Reachable (Direct Deploy on Fresh Neon DB)

Use this workflow when applying directly to a clean Neon database over TCP `5432`:

1. Put the **direct (unpooled)** Neon connection string in `frontend/.env` (untracked) or `$env:DATABASE_URL`:
   ```env
   DATABASE_URL="postgresql://<user>:<password>@<direct-host-without-pooler>/<db>?sslmode=require"
   ```
2. From `frontend/`, run:
   ```powershell
   Set-Location "frontend"
   npx.cmd prisma migrate deploy
   npx.cmd prisma migrate status
   ```
3. Switch `DATABASE_URL` to the **`-pooler`** connection string for runtime Next.js / serverless deployment if desired, and run **Section C** queries in Neon Console SQL Editor to verify.

> **Troubleshooting Failed Migrations**: Do **not** edit `database/prisma/migrations/0001_init/migration.sql` after it has been applied to Neon. If a deployment fails partway on a direct connection, inspect the partial state, clean up or complete it, and use `npx.cmd prisma migrate resolve --rolled-back <migration_name>` (or `--applied <migration_name>`) before retrying `npx.cmd prisma migrate deploy`.

---

## Section C — PostgreSQL Verification Queries (Neon Console SQL Editor)

All queries below are copy-pasteable directly into the **Neon Console SQL Editor**.

### C1. Verify Tables (6) & Enums (2)

```sql
-- Expect 6 application tables: account, flood_report, report_verification, session, user, verification
-- (plus _prisma_migrations if applied/resolved via Prisma Migrate CLI)
SELECT table_name, table_type
FROM information_schema.tables
WHERE table_schema = 'public'
  AND table_type = 'BASE TABLE'
ORDER BY table_name;

-- Expect 2 enums: Role (MEMBER, ADMIN) and Verdict (TRUE, FALSE)
SELECT t.typname AS enum_name, e.enumlabel AS enum_value, e.enumsortorder
FROM pg_type t
JOIN pg_enum e ON t.oid = e.enumtypid
JOIN pg_namespace n ON n.oid = t.typnamespace
WHERE n.nspname = 'public'
ORDER BY t.typname, e.enumsortorder;
```

### C2. Verify Indexes (`pg_indexes`)

Confirms the 2 spatial/time indexes on `flood_report`, the composite unique index on `report_verification`, all FK indexes, and auth indexes (`17` total indexes including the `6` primary keys):

```sql
SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
ORDER BY tablename, indexname;
```

Key indexes to verify in the result:
- `flood_report`: `flood_report_latitude_longitude_idx`, `flood_report_createdAt_idx`, `flood_report_userId_idx`, `flood_report_pkey`
- `report_verification`: `report_verification_reportId_userId_key`, `report_verification_reportId_idx`, `report_verification_userId_idx`, `report_verification_pkey`
- Auth tables: `user_email_key`, `session_token_key`, `session_userId_idx`, `account_userId_idx`, `verification_identifier_idx`

### C3. Verify `ON DELETE CASCADE` Foreign Keys (5) & Unique Indexes (3)

```sql
-- Verify all 5 foreign keys use confdeltype = 'c' (ON DELETE CASCADE) via pg_constraint
SELECT
    con.conname AS constraint_name,
    src.relname AS source_table,
    tgt.relname AS referenced_table,
    con.confdeltype AS delete_action_code -- 'c' = CASCADE
FROM pg_constraint con
JOIN pg_class src ON src.oid = con.conrelid
JOIN pg_class tgt ON tgt.oid = con.confrelid
JOIN pg_namespace ns ON ns.oid = con.connamespace
WHERE ns.nspname = 'public'
  AND con.contype = 'f'
ORDER BY src.relname, con.conname;

-- Cross-check via information_schema.referential_constraints (expect 5 rows with delete_rule = 'CASCADE')
SELECT
    rc.constraint_name,
    kcu.table_name AS source_table,
    rc.delete_rule,
    rc.update_rule
FROM information_schema.referential_constraints rc
JOIN information_schema.key_column_usage kcu
  ON rc.constraint_name = kcu.constraint_name
 AND rc.constraint_schema = kcu.constraint_schema
WHERE rc.constraint_schema = 'public'
ORDER BY kcu.table_name, rc.constraint_name;

-- Verify the 3 non-PK UNIQUE indexes via pg_index
-- NOTE: Prisma emits CREATE UNIQUE INDEX (not ADD CONSTRAINT ... UNIQUE),
-- so SELECT ... FROM pg_constraint WHERE contype = 'u' intentionally returns 0 rows.
SELECT
    tbl.relname AS table_name,
    idx.relname AS unique_index_name,
    i.indisunique
FROM pg_index i
JOIN pg_class idx ON idx.oid = i.indexrelid
JOIN pg_class tbl ON tbl.oid = i.indrelid
JOIN pg_namespace ns ON ns.oid = tbl.relnamespace
WHERE ns.nspname = 'public'
  AND i.indisunique = true
  AND i.indisprimary = false
ORDER BY tbl.relname, idx.relname;
```

### C4. Safe Transactional Cascade & Unique Verification (`BEGIN; ... ROLLBACK;`)

This self-contained transaction tests:
1. Inserting a temporary `"user"` (with explicit `"updatedAt" = CURRENT_TIMESTAMP`, since `"updatedAt"` has no SQL `DEFAULT`), `"session"`, `"flood_report"`, and `"report_verification"`.
2. Verifying duplicate `(reportId, userId)` rejection inside `SAVEPOINT sp_unique; ... ROLLBACK TO SAVEPOINT sp_unique;` without aborting the outer transaction (`25P02`).
3. Deleting the temporary `"user"` and verifying `ON DELETE CASCADE` removes all child rows in `"session"`, `"flood_report"`, and `"report_verification"` (`0` remaining).
4. Rolling back the entire transaction (`ROLLBACK;`) so **zero test rows** remain in the database.

```sql
BEGIN;

-- 1. Insert temporary test user ("updatedAt" is NOT NULL without SQL DEFAULT)
INSERT INTO "user" ("id", "name", "email", "emailVerified", "role", "updatedAt")
VALUES ('test_user_m2', 'M2 Cascade Test User', 'm2-cascade-test@example.com', true, 'MEMBER', CURRENT_TIMESTAMP);

-- 2. Insert child session, flood_report, and report_verification
INSERT INTO "session" ("id", "expiresAt", "token", "updatedAt", "userId")
VALUES ('test_session_m2', CURRENT_TIMESTAMP + INTERVAL '1 day', 'test_token_m2', CURRENT_TIMESTAMP, 'test_user_m2');

INSERT INTO "flood_report" ("id", "userId", "latitude", "longitude", "address", "waterLevelCm")
VALUES ('test_report_m2', 'test_user_m2', 10.7469, 106.6352, 'Duong Hau Giang, Quan 6', 35);

INSERT INTO "report_verification" ("id", "reportId", "userId", "verdict")
VALUES ('test_verif_m2_1', 'test_report_m2', 'test_user_m2', 'TRUE'::"Verdict");

-- 3. Test UNIQUE ("reportId", "userId") rejection safely using SAVEPOINT
SAVEPOINT sp_unique;
DO $$
BEGIN
    INSERT INTO "report_verification" ("id", "reportId", "userId", "verdict")
    VALUES ('test_verif_m2_dup', 'test_report_m2', 'test_user_m2', 'FALSE'::"Verdict");
    RAISE EXCEPTION 'ERROR: Duplicate (reportId, userId) insert should have failed!';
EXCEPTION
    WHEN unique_violation THEN
        RAISE NOTICE 'PASS: Duplicate (reportId, userId) rejected with unique_violation (23505)';
END $$;
ROLLBACK TO SAVEPOINT sp_unique;

-- 4. Delete test user and verify ON DELETE CASCADE drops child counts to 0
DELETE FROM "user" WHERE "id" = 'test_user_m2';

SELECT
    (SELECT COUNT(*) FROM "user"                WHERE "id"       = 'test_user_m2')   AS remaining_users,
    (SELECT COUNT(*) FROM "session"             WHERE "userId"   = 'test_user_m2')   AS remaining_sessions,
    (SELECT COUNT(*) FROM "flood_report"        WHERE "userId"   = 'test_user_m2')   AS remaining_reports,
    (SELECT COUNT(*) FROM "report_verification" WHERE "reportId" = 'test_report_m2') AS remaining_verifications;
-- Expected: 0, 0, 0, 0

ROLLBACK;
```
