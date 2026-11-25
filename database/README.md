# Database — Schema + Migration + Seed

**Người phụ trách:** Quân (#3 - Database)

## Tổng quan

Module Database cung cấp lược đồ Prisma ORM 7 cho PostgreSQL (Neon), migration SQL offline, dữ liệu seed mẫu Quận 6, và bộ kiểm thử offline Vitest 5. Phục vụ đồ án "Bản đồ điểm ngập do người dân báo" (PHY10615).

## Stack kỹ thuật

| Thành phần | Phiên bản | Ghi chú |
|---|---|---|
| Prisma ORM | 7.10.1 | Generator `prisma-client`, adapter `@prisma/adapter-pg` |
| PostgreSQL | Neon (Free) | Kết nối qua `pg` pool |
| Zod | ^4.6.7 | Validate dữ liệu seed đầu vào |
| Vitest | ^5.1.1 | 23 unit tests chạy offline (không cần DB thật) |
| TypeScript | ^5.8.3 | Strict mode |

## Schema đã triển khai

### Bảng Auth (tương thích Better Auth 1.7)

- **User** — id, name, email, emailVerified, image, **role** (`MEMBER` / `ADMIN`), createdAt, updatedAt.
- **Session** — id, expiresAt, token (unique), ipAddress, userAgent, userId → User (Cascade).
- **Account** — id, accountId, providerId, userId → User (Cascade), accessToken, refreshToken, ...
- **Verification** — id, identifier, value, expiresAt (bảng auth của Better Auth, **không** dùng cho xác minh điểm ngập).

### Model nghiệp vụ (2 model — đợt M2 sẽ bổ sung thêm ≥ 2 model để đủ yêu cầu ≥ 4)

- **FloodReport** — id, userId → User (Cascade), latitude (`Float`), longitude (`Float`), address, waterLevelCm (`Int`), photoUrl, description, createdAt.
  - Index: `[latitude, longitude]`, `[createdAt]`, `[userId]`.
- **ReportVerification** — id, reportId → FloodReport (Cascade), userId → User (Cascade), verdict (`TRUE` / `FALSE`), createdAt.
  - Ràng buộc: `@@unique([reportId, userId])` (1 người chỉ xác minh 1 lần cho 1 báo cáo).
  - Quan hệ **n–n** giữa User và FloodReport (qua bảng trung gian này).

## Cấu trúc thư mục

```
database/
├── prisma/
│   ├── schema.prisma          # Lược đồ Prisma 7
│   ├── migrations/
│   │   └── 0001_init/
│   │       └── migration.sql  # Migration SQL offline
│   ├── seed.ts                # Script seed (upsert, idempotent)
│   └── seed-data.ts           # Dữ liệu mẫu Quận 6
├── README.md                  # File này
├── RUNBOOK_NEON.md            # Hướng dẫn chạy migration trên Neon Console
└── TESTING.md                 # Đặc tả kiểm thử offline

frontend/
├── package.json               # Dependencies (Prisma 7, Zod 4, Vitest 5, ...)
├── prisma.config.ts           # Cấu hình Prisma 7 (DATABASE_URL)
├── tsconfig.json              # TypeScript config
├── src/lib/
│   ├── db.ts                  # PrismaClient singleton (adapter-pg)
│   ├── env.ts                 # Load biến môi trường
│   ├── validators/
│   │   └── flood.ts           # Zod 4 schema validate seed data
│   └── generated/prisma/      # Prisma Client sinh ra (gitignore)
└── tests/
    ├── schema-config.test.ts       # Test schema/config invariants
    ├── migration-ddl.test.ts       # Test SQL DDL (FK, UNIQUE, INDEX)
    ├── validators-seed.test.ts     # Test Zod 4 + dữ liệu seed Quận 6
    └── db-client-queries.test.ts   # Test query helpers / client logic
```

## Dữ liệu seed mẫu Quận 6

| Điểm ngập | Tọa độ | Mức nước (cm) |
|---|---|---|
| Hậu Giang (gần chợ) | 10.7488°N, 106.6327°E | 35 |
| Minh Phụng (giữa đường) | 10.7515°N, 106.6355°E | 20 |
| Phạm Đình Hổ (ngã ba) | 10.7542°N, 106.6381°E | 45 |
| Bình Tiên (cầu) | 10.7460°N, 106.6410°E | 15 |

Seed script sử dụng `upsert` → chạy nhiều lần không bị trùng lặp. Chạy với `--dry-run` hoặc `--validate-only` để kiểm tra offline mà không cần DATABASE_URL.

## Hướng dẫn chạy

### Cài đặt dependencies

```powershell
cd frontend
npm install
```

### Sinh Prisma Client

```powershell
cd frontend
npx.cmd prisma generate
```

### Chạy migration trên Neon

Xem chi tiết tại [RUNBOOK_NEON.md](./RUNBOOK_NEON.md). Tóm tắt:
1. Copy nội dung `database/prisma/migrations/0001_init/migration.sql`.
2. Dán vào **Neon Console → SQL Editor** và chạy.

### Chạy seed (cần DATABASE_URL)

```powershell
cd frontend
npx.cmd tsx ../database/prisma/seed.ts
```

### Chạy bộ kiểm thử offline (không cần DATABASE_URL)

```powershell
cd frontend
npx.cmd vitest run
```

Kết quả mong đợi: **23/23 tests pass**.

## Các nhánh PR đã tạo

| # | Nhánh | Commit | Nội dung |
|---|---|---|---|
| 1 | `feat/db-schema` | `62c0043` | Prisma 7 schema, packages, pg adapter client |
| 2 | `feat/db-migration` | `a3ca7cd` | Migration SQL offline + Neon runbook |
| 3 | `feat/db-seed` | `e99a9e6` | Seed Quận 6 + Zod 4 validation |
| 4 | `feat/db-indexes-tests` | `e31be39` | Query helpers + 23 Vitest 5 unit tests |
| 5 | `feat/db-docs-fixes` | *(PR này)* | Cập nhật README, AI_LOG, PR template |

## Phần còn thiếu (sẽ bổ sung ở milestone tiếp theo)

- [ ] Bổ sung `≥ 2` model nghiệp vụ nữa (ví dụ: `WatchedArea`, `ModerationLog`) để đạt yêu cầu `≥ 4` model nghiệp vụ ngoài bảng auth.
- [ ] Kết nối thật với Neon DB và chạy migration + seed trên DB production.
- [ ] Tích hợp với Backend (#2 - Phát): Server Actions, `requireUser()`, phân quyền MEMBER/ADMIN.
- [ ] Tích hợp với Frontend (#1 - Ân): Hiển thị bản đồ, form báo cáo, danh sách lọc.
- [ ] Tích hợp với AI (#4 - Tuấn): Logic chấm điểm tin cậy, tự động ẩn báo cáo sai.
