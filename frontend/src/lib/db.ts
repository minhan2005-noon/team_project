import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "./generated/prisma/client";

const FALLBACK_OFFLINE_URL =
  "postgresql://offline:offline@localhost:5432/offline";

export function createPrismaClient(connectionString?: string): PrismaClient {
  const resolvedUrl =
    connectionString ?? process.env.DATABASE_URL ?? FALLBACK_OFFLINE_URL;
  const pool = new Pool({
    connectionString: resolvedUrl,
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", (err) => {
    console.error("Unexpected PostgreSQL pool error:", err);
  });
  const adapter = new PrismaPg(pool);
  return new PrismaClient({ adapter });
}

export function createSeedPrismaClient(connectionString?: string): {
  prisma: PrismaClient;
  pool: Pool;
} {
  const resolvedUrl =
    connectionString ?? process.env.DATABASE_URL ?? FALLBACK_OFFLINE_URL;
  const pool = new Pool({
    connectionString: resolvedUrl,
    connectionTimeoutMillis: 5000,
  });
  pool.on("error", (err) => {
    console.error("Unexpected PostgreSQL pool error:", err);
  });
  const adapter = new PrismaPg(pool);
  return {
    prisma: new PrismaClient({ adapter }),
    pool,
  };
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}

export default prisma;
