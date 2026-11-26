import { spawnSync } from "node:child_process";

if (!process.env.POSTGRES_PASSWORD) throw new Error("Load the root .env before running database tests.");
const url = new URL(`postgresql://flood@127.0.0.1:${process.env.TEST_DB_PORT || "55432"}/flood`);
url.password = process.env.POSTGRES_PASSWORD;
const result = spawnSync("npm", ["test"], {
  cwd: new URL("../backend", import.meta.url),
  env: { ...process.env, TEST_DATABASE_URL: url.href },
  stdio: "inherit",
});
if (result.error) throw result.error;
process.exit(result.status ?? 1);
