import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { createApi } from "../src/app.js";

async function listen(server, t) {
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));
  return `http://127.0.0.1:${server.address().port}`;
}

test("Dang ky theo doi, canh bao ngap moi va export votes/labels", {
  skip: !process.env.TEST_DATABASE_URL && "Can TEST_DATABASE_URL tro den PostgreSQL kiem thu",
}, async t => {
  const schema = "test_" + randomUUID().replaceAll("-", "");
  const admin = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
  await admin.query(`CREATE SCHEMA "${schema}"`);
  const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL, options: `-c search_path=${schema}` });
  t.after(async () => {
    await pool.end();
    await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  });
  for (const file of [
    "frontend/prisma/migrations/auth.sql",
    "frontend/prisma/migrations/roles.sql",
    "database/do.sql",
    "database/photos.sql",
    "database/security_audit.sql",
    "database/shop.sql",
    "database/alerts.sql",
  ]) {
    const sql = await readFile(new URL("../../" + file, import.meta.url), "utf8");
    await pool.query(sql);
    await pool.query(sql); // Migration chay lai an toan tren cung database.
  }
  const users = ["author", "subscriber", "other", "voter1", "admin"];
  for (const id of users) {
    await pool.query('INSERT INTO "user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())',
      [id, id + "@example.test"]);
  }
  const auth = await listen(createServer((req, res) => {
    const id = req.headers.cookie?.slice(3);
    assert.equal(req.url, "/api/auth/get-session");
    res.end(JSON.stringify(users.includes(id) ? { user: { id, role: id === "admin" ? "ADMIN" : "MEMBER" }, session: { id: "test-session" } } : null));
  }), t);
  const ai = await listen(createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { reports } = JSON.parse(Buffer.concat(chunks).toString());
    res.end(JSON.stringify({ results: reports.map(({ id, confirmCount, disputeCount }) =>
      ({ id, trustScore: confirmCount - disputeCount, hidden: disputeCount - confirmCount >= 3, confidenceLevel: "MEDIUM", riskFlags: [], aiReason: "test" })) }));
  }), t);
  const api = await listen(createApi({ pool, authUrl: auth, aiUrl: ai, allowEmptyInternalSecret: true }), t);
  async function request(method, path, user, data, status) {
    const headers = user ? { cookie: "id=" + user } : {};
    if (data !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(api + path, { method, headers, body: JSON.stringify(data) });
    const payload = res.status === 204 ? null : await res.json();
    assert.equal(res.status, status, method + " " + path + ": " + JSON.stringify(payload));
    return payload;
  }

  // Chua dang nhap: 401 o moi endpoint canh bao va export.
  await request("GET", "/api/alert-subscriptions", null, undefined, 401);
  await request("POST", "/api/alert-subscriptions", null, { latitude: 10.75, longitude: 106.65, radiusM: 1000 }, 401);
  await request("GET", "/api/alerts", null, undefined, 401);
  await request("GET", "/api/admin/export-votes", null, undefined, 401);

  // Tao dang ky: sai du lieu tra 400, dung tra 201.
  await request("POST", "/api/alert-subscriptions", "subscriber", { latitude: 10.75, longitude: 106.65, radiusM: 50 }, 400);
  await request("POST", "/api/alert-subscriptions", "subscriber", { latitude: 100, longitude: 106.65, radiusM: 1000 }, 400);
  const sub = (await request("POST", "/api/alert-subscriptions", "subscriber",
    { latitude: 10.75, longitude: 106.65, radiusM: 1000 }, 201)).subscription;
  assert.equal(sub.radiusM, 1000);
  assert.equal((await request("GET", "/api/alert-subscriptions", "subscriber", undefined, 200)).subscriptions.length, 1);
  assert.equal((await request("GET", "/api/alert-subscriptions", "other", undefined, 200)).subscriptions.length, 0);

  // Chi chu so huu duoc xoa dang ky cua minh.
  await request("DELETE", "/api/alert-subscriptions/" + sub.id, "other", undefined, 403);
  await request("DELETE", "/api/alert-subscriptions/" + sub.id, "subscriber", undefined, 204);
  await request("DELETE", "/api/alert-subscriptions/" + sub.id, "subscriber", undefined, 404);
  const sub2 = (await request("POST", "/api/alert-subscriptions", "subscriber",
    { latitude: 10.75, longitude: 106.65, radiusM: 1000 }, 201)).subscription;

  // Bao cao moi trong ban kinh 1 km sinh thong bao cho subscriber, khong sinh cho tac gia.
  // Hang doi duyet: bao cao moi la PENDING, chua bao cho nguoi theo doi;
  // quan tri vien duyet thi moi sinh thong bao (luc duyet).
  const photo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1f8AAAAASUVORK5CYII=";
  const near = (await request("POST", "/api/reports", "author", {
    address: "Hau Giang", latitude: 10.751, longitude: 106.651, waterLevelCm: 25,
    photoData: "data:image/png;base64," + photo,
  }, 201)).report;
  await request("PATCH", "/api/reports/" + near.id + "/resolve", "admin", { status: "ACTIVE" }, 200);
  const alerts = (await request("GET", "/api/alerts", "subscriber", undefined, 200)).alerts;
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].reportId, near.id);
  assert.equal(alerts[0].read, false);
  assert.equal(alerts[0].readAt, null);
  assert.equal(alerts[0].report.address, "Hau Giang");
  assert.equal(alerts[0].report.waterLevelCm, 25);
  assert.equal((await request("GET", "/api/alerts", "author", undefined, 200)).alerts.length, 0);

  // Bao cao xa hon ban kinh khong sinh thong bao moi.
  await request("POST", "/api/reports", "other", {
    address: "Xa", latitude: 11.5, longitude: 107.5, waterLevelCm: 10,
  }, 201);
  assert.equal((await request("GET", "/api/alerts", "subscriber", undefined, 200)).alerts.length, 1);

  // Danh dau da doc: nguoi khac tra 403, chu so huu tra 200 va read = true.
  await request("POST", "/api/alerts/" + alerts[0].id + "/read", "other", undefined, 403);
  const read = (await request("POST", "/api/alerts/" + alerts[0].id + "/read", "subscriber", undefined, 200)).alert;
  assert.equal(read.read, true);
  assert.ok(read.readAt);
  assert.equal((await request("GET", "/api/alerts", "subscriber", undefined, 200)).alerts[0].read, true);
  await request("POST", "/api/alerts/" + randomUUID(), "subscriber", undefined, 404);

  // Export: thanh vien thuong 403, admin 200 dung dinh dang.
  await request("GET", "/api/admin/export-votes", "subscriber", undefined, 403);
  await request("POST", "/api/reports/" + near.id + "/verification", "voter1", { verdict: "DUNG" }, 201);
  const exported = await request("GET", "/api/admin/export-votes", "admin", undefined, 200);
  assert.deepEqual(Object.keys(exported).sort(), ["exportedAt", "labels", "reports", "votes"]);
  assert.equal(exported.reports.length, 2);
  const exportedNear = exported.reports.find(r => r.id === near.id);
  assert.equal(exportedNear.waterLevelCm, 25);
  assert.equal(exportedNear.hidden, false);
  assert.deepEqual(Object.keys(exportedNear).sort(), ["createdAt", "hidden", "id", "latitude", "longitude", "waterLevelCm"]);
  const vote = exported.votes.find(v => v.reportId === near.id);
  assert.equal(vote.userId, "voter1");
  assert.equal(vote.verdict, "DUNG");
  assert.deepEqual(Object.keys(vote).sort(), ["createdAt", "reportId", "userId", "verdict"]);
  const label = exported.labels.find(l => l.reportId === near.id);
  assert.equal(label.photoId, near.id);
  assert.equal(label.reportedWaterLevelCm, 25);
  assert.deepEqual(Object.keys(label).sort(), ["createdAt", "photoId", "reportId", "reportedWaterLevelCm"]);

  // A3 (06/12/2026): bao AN DANH duoc duyet cung sinh alert cho subscriber
  // trong ban kinh (truoc day `WHERE userId <> NULL` luon NULL -> 0 dong);
  // tac gia tu dang ky theo doi van khong tu bao ve chinh bao cua minh.
  const anon = (await request("POST", "/api/reports", null, {
    address: "An danh", latitude: 10.751, longitude: 106.651, waterLevelCm: 25,
  }, 201)).report;
  await request("PATCH", "/api/reports/" + anon.id + "/resolve", "admin", { status: "ACTIVE" }, 200);
  const alertsAfterAnon = (await request("GET", "/api/alerts", "subscriber", undefined, 200)).alerts;
  assert.equal(alertsAfterAnon.length, 2);
  assert.equal(alertsAfterAnon[0].reportId, anon.id);
  assert.equal((await request("GET", "/api/alerts", "author", undefined, 200)).alerts.length, 0);
  await request("POST", "/api/alert-subscriptions", "author",
    { latitude: 10.75, longitude: 106.65, radiusM: 1000 }, 201);
  const self = (await request("POST", "/api/reports", "author", {
    address: "Tu bao minh", latitude: 10.751, longitude: 106.651, waterLevelCm: 15,
  }, 201)).report;
  await request("PATCH", "/api/reports/" + self.id + "/resolve", "admin", { status: "ACTIVE" }, 200);
  assert.equal((await request("GET", "/api/alerts", "author", undefined, 200)).alerts.length, 0);
  assert.equal((await request("GET", "/api/alerts", "subscriber", undefined, 200)).alerts.length, 3);

  // Sua bao cao kem anh moi cap nhat nhan theo muc nuoc moi.
  await request("PATCH", "/api/reports/" + near.id, "author", { waterLevelCm: 30, photoData: "data:image/png;base64," + photo }, 200);
  const exported2 = await request("GET", "/api/admin/export-votes", "admin", undefined, 200);
  assert.equal(exported2.labels.find(l => l.reportId === near.id).reportedWaterLevelCm, 30);

  // Xoa dang ky cua minh xong.
  await request("DELETE", "/api/alert-subscriptions/" + sub2.id, "subscriber", undefined, 204);
});
