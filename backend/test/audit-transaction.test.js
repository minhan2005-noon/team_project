import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import test from "node:test";
import pg from "pg";
import { createApi } from "../src/app.js";
import { transaction } from "../src/reports.js";

async function listen(server, t) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("Giao dịch và nhật ký cùng hoàn tác khi ghi nhật ký bắt buộc gặp lỗi", {
  skip: !process.env.TEST_DATABASE_URL && "Cần TEST_DATABASE_URL trỏ đến PostgreSQL kiểm thử",
}, async t => {
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const connectionString = process.env.TEST_DATABASE_URL;
  const admin = new pg.Pool({ connectionString });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({
    connectionString,
    options: `-c search_path=${schema}`,
    max: 1,
    connectionTimeoutMillis: 2000,
  });
  t.after(async () => {
    await pool.end();
    try {
      await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    } finally {
      await admin.end();
    }
  });

  for (const path of [
    "frontend/prisma/migrations/auth.sql",
    "database/do.sql",
    "database/photos.sql",
    "database/security_audit.sql",
  ]) {
    await pool.query(await readFile(new URL("../../" + path, import.meta.url), "utf8"));
  }
  const userId = "audit-fixture-owner";
  const reportId = "audit-fixture-report";
  await pool.query(
    'INSERT INTO "user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())',
    [userId, userId + "@example.test"],
  );
  await pool.query(
    'INSERT INTO flood_report (id,"userId",latitude,longitude,address,"waterLevelCm") VALUES ($1,$2,10,106,$3,25)',
    [reportId, userId, "Đường thử nghiệm"],
  );
  const reportPath = "/api/reports/" + reportId;
  const authUrl = await listen(createServer((req, res) => {
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({
      user: { id: userId },
      session: { id: "fixture-session", expiresAt: new Date(Date.now() + 600_000).toISOString() },
    }));
  }), t);
  const api = await listen(createApi({
    pool,
    authUrl,
    allowEmptyInternalSecret: true,
    rateLimits: { read: { max: 1, windowMs: 60_000 } },
  }), t);
  const headers = { cookie: "id=" + userId };

  await pool.query(`ALTER TABLE audit_log ADD CONSTRAINT test_audit_storage_failure
    CHECK (action <> 'REPORT_DELETE' AND status <> 'BLOCKED')`);
  const notSaved = await fetch(api + reportPath, { method: "DELETE", headers });
  assert.equal(notSaved.status, 503);
  await notSaved.json();
  assert.equal((await pool.query("SELECT id FROM flood_report WHERE id = $1", [reportId])).rowCount, 1);

  const history = await fetch(api + "/api/audit", { headers });
  assert.equal(history.status, 200);
  assert.deepEqual((await history.json()).logs, []);
  const blocked = await fetch(api + "/api/audit", { headers });
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("Retry-After")) > 0);
  await blocked.json();

  // PostgreSQL reports ROLLBACK when COMMIT is issued on an aborted transaction.
  await assert.rejects(transaction(pool, async db => {
    await db.query("DELETE FROM flood_report WHERE id = $1", [reportId]);
    await assert.rejects(db.query("SELECT 1 / 0"), { code: "22012" });
  }), /transaction did not commit/);
  assert.equal((await pool.query("SELECT id FROM flood_report WHERE id = $1", [reportId])).rowCount, 1);

  await pool.query("ALTER TABLE audit_log DROP CONSTRAINT test_audit_storage_failure");
  assert.equal((await fetch(api + reportPath, { method: "DELETE", headers })).status, 204);
  assert.equal((await pool.query("SELECT id FROM flood_report WHERE id = $1", [reportId])).rowCount, 0);
  assert.deepEqual((await pool.query('SELECT action, "targetId" FROM audit_log')).rows, [
    { action: "REPORT_DELETE", targetId: reportId },
  ]);
});
