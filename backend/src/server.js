import pg from "pg";
import { createApi } from "./app.js";

const { DATABASE_URL, AUTH_BASE_URL = "", AI_SERVICE_URL, INTERNAL_API_SECRET = "" } = process.env;
if (!DATABASE_URL || !AI_SERVICE_URL || (!AUTH_BASE_URL && !INTERNAL_API_SECRET)) {
  throw new Error("Cần khai báo DATABASE_URL, AI_SERVICE_URL và AUTH_BASE_URL (hoặc INTERNAL_API_SECRET).");
}
if (!INTERNAL_API_SECRET) {
  console.error("[SECURITY CRITICAL] INTERNAL_API_SECRET is empty; backend will reject internal calls (fail-closed).");
}
const pool = new pg.Pool({
  connectionString: DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: 12000,
});
pool.on("error", error => console.error("Idle database connection lost:", error.code ?? error.name));
const server = createApi({
  pool,
  authUrl: AUTH_BASE_URL ? new URL(AUTH_BASE_URL) : null,
  aiUrl: new URL(AI_SERVICE_URL),
  internalSecret: INTERNAL_API_SECRET,
  allowEmptyInternalSecret: false,
});
const port = Number(process.env.PORT ?? 4000);
server.listen(port, process.env.HOST ?? "0.0.0.0", () => console.log(`Flood API listening on port ${port}`));

function stop() {
  server.close(() => pool.end());
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
