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

test("Báo cáo, xác minh, ảnh và rollback trên PostgreSQL", {
  skip: !process.env.TEST_DATABASE_URL && "Cần TEST_DATABASE_URL trỏ đến PostgreSQL kiểm thử",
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
    await pool.query(sql); // An existing database volume receives the same migrations on restart.
  }
  const users = ["author", "voter1", "voter2", "voter3", "reader", "admin"];
  for (const id of users) {
    await pool.query('INSERT INTO "user" (id,name,email,"emailVerified","createdAt","updatedAt") VALUES ($1,$1,$2,true,now(),now())',
      [id, id + "@example.test"]);
  }
  const auth = await listen(createServer((req, res) => {
    const id = req.headers.cookie?.slice(3);
    assert.equal(req.url, "/api/auth/get-session");
    res.end(JSON.stringify(users.includes(id) ? { user: { id, role: id === "admin" ? "ADMIN" : "MEMBER" }, session: { id: "test-session" } } : null));
  }), t);
  let scoringAvailable = true;
  const ai = await listen(createServer(async (req, res) => {
    if (!scoringAvailable) { res.writeHead(503); return res.end(); }
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const { reports } = JSON.parse(Buffer.concat(chunks).toString());
    if (req.url === "/insights") {
      return res.end(JSON.stringify({ totalActive: reports.length, severeCount: 0, suspiciousCount: 0, resolvedCount: 0, riskLevel: "MODERATE", advisory: "ok", hotspots: [] }));
    }
    assert.equal(req.url, "/score");
    res.end(JSON.stringify({ results: reports.map(({ id, confirmCount, disputeCount }) =>
      ({ id, trustScore: confirmCount - disputeCount, hidden: disputeCount - confirmCount >= 3, confidenceLevel: "MEDIUM", riskFlags: [], aiReason: "test" })) }));
  }), t);
  const api = await listen(createApi({ pool, authUrl: auth, aiUrl: ai, allowEmptyInternalSecret: true }), t);
  async function request(method, path, user, data, status) {
    const headers = user ? { cookie: "id=" + user } : {};
    if (data !== undefined) headers["Content-Type"] = "application/json";
    const res = await fetch(api + path, { method, headers, body: JSON.stringify(data) });
    const payload = res.status === 204 ? null : res.headers.get("Content-Type")?.startsWith("image/")
      ? Buffer.from(await res.arrayBuffer()) : await res.json();
    assert.equal(res.status, status, method + " " + path + ": " + JSON.stringify(payload));
    return payload;
  }
  await request("GET", "/health", null, undefined, 200);
  const list = "/api/reports";
  await request("GET", list, null, undefined, 200); // Ban do cong khai (02/12/2026): xem danh sach khong can dang nhap.
  const photo = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a1f8AAAAASUVORK5CYII=";
  const data = { address: "Hậu Giang", latitude: 10.75, longitude: 106.65, waterLevelCm: 22,
    photoData: "data:image/png;base64," + photo };
  await request("POST", list, "author", { ...data, waterLevelCm: -1 }, 400);
  await request("POST", list, "author", { ...data, photoData: "data:image/png;base64,YWJj" }, 415);
  const first = (await request("POST", list, "author", data, 201)).report;
  assert.equal(first.isOwner, true);
  assert.equal(first.duplicatePhoto, false);
  const path = list + "/" + first.id;
  // Hang doi duyet: bao cao moi la PENDING, chua hien cong khai.
  assert.equal(first.status, "PENDING");
  await request("GET", path, "reader", undefined, 404);
  await request("GET", path + "/photo", "reader", undefined, 404);
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, 0);
  await request("POST", path + "/verification", "voter1", { verdict: "DUNG" }, 403);
  await request("PATCH", path + "/resolve", "author", { status: "ACTIVE" }, 403);
  const approved = (await request("PATCH", path + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(approved.status, "ACTIVE");
  assert.deepEqual(await request("GET", path + "/photo", "reader", undefined, 200), Buffer.from(photo, "base64"));
  const second = (await request("POST", list, "author", data, 201)).report;
  assert.equal(second.duplicatePhoto, true);
  assert.equal(second.status, "PENDING");
  const approvedSecond = (await request("PATCH", list + "/" + second.id + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(approvedSecond.status, "ACTIVE");
  assert.equal((await request("GET", path, "reader", undefined, 200)).report.duplicatePhoto, true);
  // Tu choi: admin tu choi bao cao thu 3, nguoi thuong khong thay nua, tac
  // gia van xem duoc bao cao cua minh; xoa luon de cac dem sau khong lech.
  const toReject = (await request("POST", list, "author", data, 201)).report;
  assert.equal(toReject.status, "PENDING");
  const rejected = (await request("PATCH", list + "/" + toReject.id + "/resolve", "admin", { status: "REJECTED" }, 200)).report;
  assert.equal(rejected.status, "REJECTED");
  await request("GET", list + "/" + toReject.id, "reader", undefined, 404);
  assert.equal((await request("GET", list + "/" + toReject.id, "author", undefined, 200)).report.status, "REJECTED");
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, 2);
  assert.equal((await request("GET", list, "admin", undefined, 200)).reports.length, 3);
  await request("DELETE", list + "/" + toReject.id, "admin", undefined, 204);
  const page1 = await request("GET", list + "?limit=1", "reader", undefined, 200);
  assert.equal(page1.reports.length, 1);
  const page2 = await request("GET", list + "?limit=1&cursor=" + page1.nextCursor, "reader", undefined, 200);
  assert.equal(page2.nextCursor, null);
  assert.notEqual(page1.reports[0].id, page2.reports[0].id);
  await request("PATCH", path, "reader", { address: "test" }, 403);
  await request("DELETE", path, "reader", undefined, 403);
  const edit = (await request("PATCH", path, "author", { waterLevelCm: 26 }, 200)).report;
  assert.equal(edit.waterLevelCm, 26);
  assert.equal(edit.photoUrl, path + "/photo");
  const vote = path + "/verification";
  await request("POST", vote, "author", { verdict: "SAI" }, 403);
  const parallel = await Promise.all([1, 2].map(() => fetch(api + vote, { method: "POST",
    headers: { cookie: "id=voter1", "Content-Type": "application/json" }, body: JSON.stringify({ verdict: "SAI" }) })));
  assert.deepEqual(parallel.map(r => r.status).sort(), [201, 409]);
  for (const r of parallel) await r.text();
  await request("POST", vote, "voter2", { verdict: "SAI" }, 201);
  const third = (await request("POST", vote, "voter3", { verdict: "SAI" }, 201)).report;
  assert.equal(third.disputeCount, 3);
  assert.equal(third.hidden, true);
  await request("GET", path, "reader", undefined, 404);
  await request("GET", path + "/photo", "reader", undefined, 404);
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, 1);
  assert.equal((await request("GET", path, "voter1", undefined, 200)).report.myVerdict, "SAI");

  // Quản trị viên: xem báo cáo bị ẩn, sửa và đổi trạng thái báo của người khác
  assert.equal((await request("GET", path, "admin", undefined, 200)).report.id, first.id);
  assert.equal((await request("GET", list, "admin", undefined, 200)).reports.length, 2);
  const adminEdit = (await request("PATCH", path, "admin", { address: "Admin kiểm duyệt" }, 200)).report;
  assert.equal(adminEdit.address, "Admin kiểm duyệt");
  const adminResolve = (await request("PATCH", path + "/resolve", "admin", { status: "RESOLVED" }, 200)).report;
  assert.equal(adminResolve.status, "RESOLVED");
  const adminReopen = (await request("PATCH", path + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(adminReopen.status, "ACTIVE");
  const revised = (await request("PATCH", vote, "voter2", { verdict: "DUNG" }, 200)).report;
  assert.equal(revised.hidden, false);
  assert.equal(revised.disputeCount, 2);
  assert.equal((await request("DELETE", vote, "voter2", undefined, 200)).report.myVerdict, null);
  scoringAvailable = false;
  const fallbackPatch = await request("PATCH", path, "author", { address: "Fallback OK" }, 200);
  assert.equal(fallbackPatch.report.aiFallback, true);
  scoringAvailable = true;
  await request("PATCH", path, "author", { address: "Hậu Giang" }, 200);
  assert.equal((await request("GET", path, "author", undefined, 200)).report.address, "Hậu Giang");
  await request("GET", path + "/photo", "author", undefined, 200);
  assert.equal((await request("GET", list, "author", undefined, 200)).reports.length, 2);
  const removed = (await request("PATCH", path, "author", { photoData: null }, 200)).report;
  assert.equal(removed.photoUrl, "");
  await request("GET", path + "/photo", "author", undefined, 404);
  await request("DELETE", path, "author", undefined, 204);
  await request("DELETE", list + "/" + second.id, "admin", undefined, 204);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM report_verification")).rows[0].n, 0);
  const historyBeforeDeletion = (await pool.query(
    'SELECT * FROM audit_log WHERE "actorUserId" = $1 ORDER BY id', ["author"])).rows;
  assert.ok(historyBeforeDeletion.length > 0);
  await pool.query('DELETE FROM "user" WHERE id = $1', ["author"]);
  const historyAfterDeletion = (await pool.query(
    'SELECT * FROM audit_log WHERE "actorUserId" = $1 ORDER BY id', ["author"])).rows;
  assert.deepEqual(historyAfterDeletion, historyBeforeDeletion);
  await assert.rejects(pool.query('UPDATE audit_log SET action = $1 WHERE id = $2',
    ["CHANGED", historyBeforeDeletion[0].id]), /append-only/);
  await assert.rejects(pool.query('DELETE FROM audit_log WHERE id = $1',
    [historyBeforeDeletion[0].id]), /append-only/);
  assert.equal((await pool.query("SELECT count(*)::int AS n FROM report_photo")).rows[0].n, 0);
  const demoSql = await readFile(new URL("../../database/seed-demo.sql", import.meta.url), "utf8");
  // Seed mau la opt-in (SET app.seed_demo = 'on'); phai bat co tren dung
  // 1 connection vi pool co the doi connection giua cac query.
  const seedClient = await pool.connect();
  try {
    await seedClient.query("SET app.seed_demo = 'on'");
    await seedClient.query(demoSql);
    await seedClient.query(demoSql);
  } finally {
    seedClient.release();
  }
  const demo = await request("GET", list, "reader", undefined, 200);
  assert.equal(demo.reports.length, 3);
  assert.ok(demo.reports.every(report => report.address.startsWith("[DỮ LIỆU MẪU]")));

  // SSRF URL block + audit trail
  await request("POST", list, "author", {
    address: "SSRF test",
    latitude: 10.75,
    longitude: 106.65,
    waterLevelCm: 20,
    photoUrl: "http://169.254.169.254/latest/meta-data/",
  }, 400);

  // Comments + resolve on demo report
  const targetId = demo.reports[0].id;
  const commentRes = await request("POST", `${list}/${targetId}/comments`, "reader", { content: "Nước rút bớt rồi" }, 201);
  assert.equal(commentRes.comment.content, "Nước rút bớt rồi");
  const commentsList = await request("GET", `${list}/${targetId}/comments`, "reader", undefined, 200);
  assert.equal(commentsList.comments.length, 1);
  await request("DELETE", `${list}/${targetId}/comments/${commentRes.comment.id}`, "voter1", undefined, 403);
  await request("DELETE", `${list}/${targetId}/comments/${commentRes.comment.id}`, "reader", undefined, 204);
  const comment2 = await request("POST", `${list}/${targetId}/comments`, "voter1", { content: "Bình luận để admin xóa" }, 201);
  await request("DELETE", `${list}/${targetId}/comments/${comment2.comment.id}`, "admin", undefined, 204);

  // Shop catalog + atomic 30-min reservation + duplicate guard + cancel restock
  const catalogBefore = await request("GET", "/api/shop", "reader", undefined, 200);
  const firstProduct = catalogBefore.products[0];
  assert.ok(firstProduct.stock > 0);
  const reserved = await request("POST", "/api/shop/reservations", "reader", { productId: firstProduct.id }, 201);
  assert.ok(reserved.reservation.code.startsWith("RSV-"));
  await request("POST", "/api/shop/reservations", "reader", { productId: firstProduct.id }, 409);
  const catalogDuring = await request("GET", "/api/shop", "reader", undefined, 200);
  assert.equal(catalogDuring.products.find(p => p.id === firstProduct.id).stock, firstProduct.stock - 1);
  await request("DELETE", `/api/shop/reservations/${reserved.reservation.id}`, "reader", undefined, 204);
  const catalogAfter = await request("GET", "/api/shop", "reader", undefined, 200);
  assert.equal(catalogAfter.products.find(p => p.id === firstProduct.id).stock, firstProduct.stock);

  // AI insights & audit log (chi quan tri vien tu dot cong khai 02/12/2026)
  await request("GET", `${list}/insights`, "reader", undefined, 403);
  const insights = await request("GET", `${list}/insights`, "admin", undefined, 200);
  assert.equal(insights.totalActive, 3);
  await request("GET", "/api/audit", "reader", undefined, 403);
  const audit = await request("GET", "/api/audit", "admin", undefined, 200);
  assert.ok(audit.logs.length >= 3);
});
