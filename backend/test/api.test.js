import test from "node:test";
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import pg from "pg";
import sharp from "sharp";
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
  await pool.query('UPDATE "user" SET role = $1 WHERE id = $2', ["ADMIN", "admin"]);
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
  function assertPrivateReportFields(report) {
    for (const field of ["authorId", "confirmRecent", "disputeRecent", "authorPriorConfirm", "authorPriorDispute"]) {
      assert.equal(Object.hasOwn(report, field), false, `Unexpected internal report field: ${field}`);
    }
  }
  await request("GET", "/health", null, undefined, 200);
  const list = "/api/reports";
  await request("GET", list, null, undefined, 401);
  const photo = await sharp({ create: { width: 7, height: 3, channels: 3, background: "#12ab34" } })
    .png()
    .withExif({ IFD0: { Software: "Fixture device" } })
    .toBuffer();
  assert.ok((await sharp(photo).metadata()).exif);
  const data = { address: "Hậu Giang", latitude: 10.75, longitude: 106.65, waterLevelCm: 22,
    photoData: "data:image/png;base64," + photo.toString("base64") };
  await request("POST", list, "author", { ...data, waterLevelCm: -1 }, 400);
  await request("POST", list, "author", { ...data, photoData: "data:image/png;base64,YWJj" }, 415);
  await request("POST", list, "author", { ...data, photoUrl: "https://images.example.test/tracker.png" }, 400);
  const first = (await request("POST", list, "author", data, 201)).report;
  assert.equal(first.isOwner, true);
  assert.equal(first.duplicatePhoto, false);
  assertPrivateReportFields(first);
  const path = list + "/" + first.id;
  await request("PATCH", path, "author", { photoUrl: "https://images.example.test/tracker.png" }, 400);
  const { rows: [stored] } = await pool.query('SELECT data, hash, "sanitizationVersion", "sanitizedHash" FROM report_photo WHERE "reportId" = $1', [first.id]);
  assert.equal(stored.sanitizationVersion, 1);
  assert.equal(stored.hash, createHash("sha256").update(photo).digest("hex"));
  assert.notDeepEqual(stored.data, photo);
  assert.equal((await sharp(stored.data).metadata()).exif, undefined);
  assert.deepEqual(await request("GET", path + "/photo", "reader", undefined, 200), stored.data);

  // An old worker replaces only the original columns during a rolling deploy.
  // The existing version marker remains 1, but its checksum must no longer be trusted.
  await pool.query('UPDATE report_photo SET data = $2, mime = $3, hash = $4 WHERE "reportId" = $1',
    [first.id, photo, "image/png", createHash("sha256").update(photo).digest("hex")]);
  const mixedVersion = await request("GET", path + "/photo", "reader", undefined, 200);
  assert.notDeepEqual(mixedVersion, photo);
  assert.equal((await sharp(mixedVersion).metadata()).exif, undefined);

  await pool.query('UPDATE report_photo SET data = $2, "sanitizationVersion" = 0 WHERE "reportId" = $1', [first.id, photo]);
  const legacy = await request("GET", path + "/photo", "reader", undefined, 200);
  assert.notDeepEqual(legacy, photo);
  assert.equal((await sharp(legacy).metadata()).exif, undefined);
  const second = (await request("POST", list, "author", data, 201)).report;
  assert.equal(second.duplicatePhoto, true);
  const detail = (await request("GET", path, "reader", undefined, 200)).report;
  assert.equal(detail.duplicatePhoto, true);
  assertPrivateReportFields(detail);
  const page1 = await request("GET", list + "?limit=1", "reader", undefined, 200);
  assert.equal(page1.reports.length, 1);
  assertPrivateReportFields(page1.reports[0]);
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
  assertPrivateReportFields(third);
  await request("GET", path, "reader", undefined, 404);
  await request("GET", path + "/photo", "reader", undefined, 404);
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, 1);
  assert.equal((await request("GET", path, "voter1", undefined, 200)).report.myVerdict, "SAI");

  // Quản trị viên: xem báo cáo bị ẩn, sửa và đổi trạng thái báo của người khác
  const adminView = (await request("GET", path, "admin", undefined, 200)).report;
  assert.equal(adminView.id, first.id);
  assert.equal(adminView.isOwner, false);
  assert.equal(adminView.canResolve, true);
  assert.equal(adminView.canReopen, false);
  assertPrivateReportFields(adminView);
  await request("GET", path + "/photo", "admin", undefined, 200);
  assert.equal((await request("GET", list, "admin", undefined, 200)).reports.length, 2);
  const adminEdit = (await request("PATCH", path, "admin", { address: "Admin kiểm duyệt" }, 200)).report;
  assert.equal(adminEdit.address, "Admin kiểm duyệt");
  assert.equal(adminEdit.canResolve, true);
  const adminResolve = (await request("PATCH", path + "/resolve", "admin", { status: "RESOLVED" }, 200)).report;
  assert.equal(adminResolve.status, "RESOLVED");
  assert.equal(adminResolve.canResolve, false);
  assert.equal(adminResolve.canReopen, true);
  const adminReopen = (await request("PATCH", path + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(adminReopen.status, "ACTIVE");
  assert.equal(adminReopen.canResolve, true);
  assert.equal(adminReopen.canReopen, false);
  const adminVote = (await request("POST", vote, "admin", { verdict: "SAI" }, 201)).report;
  assert.equal(adminVote.canResolve, true);
  const adminRetraction = (await request("DELETE", vote, "admin", undefined, 200)).report;
  assert.equal(adminRetraction.canResolve, true);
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

  const statusPath = path + "/resolve";
  const activeReport = (await request("GET", path, "author", undefined, 200)).report;
  assert.equal(activeReport.canResolve, true);
  assert.equal(activeReport.canReopen, false);
  await request("PATCH", statusPath, "author", { status: "INVALID" }, 400);
  const ownerClosed = (await request("PATCH", statusPath, "author", { status: "RESOLVED" }, 200)).report;
  assert.equal(ownerClosed.status, "RESOLVED");
  assert.equal(ownerClosed.canResolve, false);
  assert.equal(ownerClosed.canReopen, true);
  assert.ok(ownerClosed.resolvedAt);
  const reopened = (await request("PATCH", statusPath, "author", { status: "ACTIVE" }, 200)).report;
  assert.equal(reopened.status, "ACTIVE");
  assert.equal(reopened.resolvedAt, null);

  await request("PATCH", vote, "voter1", { verdict: "DUNG" }, 200);
  await request("POST", vote, "voter2", { verdict: "DUNG" }, 201);
  await request("PATCH", statusPath, "voter1", { status: "RESOLVED" }, 403);
  const thirdConfirmation = (await request("PATCH", vote, "voter3", { verdict: "DUNG" }, 200)).report;
  assert.equal(thirdConfirmation.canResolve, true);
  const activeReports = await request("GET", list + "?status=ACTIVE", "voter1", undefined, 200);
  assert.equal(activeReports.reports.find(report => report.id === first.id).canResolve, true);
  await request("PATCH", statusPath, "reader", { status: "RESOLVED" }, 403);

  const [{ report: closed }, { report: retry }] = await Promise.all(
    ["voter1", "voter1"].map(user => request("PATCH", statusPath, user, { status: "RESOLVED" }, 200)),
  );
  assert.equal(closed.status, "RESOLVED");
  assert.equal(closed.canResolve, false);
  assert.equal(closed.canReopen, false);
  assert.ok(closed.resolvedAt);
  assert.equal(retry.resolvedAt, closed.resolvedAt);
  assert.equal(retry.updatedAt, closed.updatedAt);
  await request("PATCH", statusPath, "voter1", { status: "ACTIVE" }, 403);
  const resolvedReports = await request("GET", list + "?status=RESOLVED", "reader", undefined, 200);
  assert.deepEqual(resolvedReports.reports.map(report => report.id), [first.id]);
  const { rows: communityEvents } = await pool.query(
    `SELECT metadata FROM audit_log WHERE action = 'REPORT_RESOLVE' AND "targetId" = $1 AND "actorUserId" = $2`,
    [first.id, "voter1"],
  );
  assert.deepEqual(communityEvents, [{ metadata: { previousStatus: "ACTIVE", status: "RESOLVED", byAdmin: false } }]);

  const removed = (await request("PATCH", path, "author", { photoData: null }, 200)).report;
  assert.equal(removed.photoUrl, "");
  await request("GET", path + "/photo", "author", undefined, 404);
  const legacyUrl = "https://images.example.test/legacy-photo.png";
  await pool.query('UPDATE flood_report SET "photoUrl" = $2 WHERE id = $1', [first.id, legacyUrl]);
  assert.equal((await request("GET", path, "reader", undefined, 200)).report.photoUrl, "");
  const reportList = await request("GET", list, "reader", undefined, 200);
  assert.equal(reportList.reports.find(report => report.id === first.id).photoUrl, "");
  assert.equal((await pool.query('SELECT "photoUrl" FROM flood_report WHERE id = $1', [first.id])).rows[0].photoUrl, legacyUrl);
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
  await pool.query(demoSql);
  await pool.query(demoSql);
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

  // Author-only comment edits, stable pagination, and audit history.
  const targetId = demo.reports[0].id;
  const commentListPath = `${list}/${targetId}/comments`;
  const { comment } = await request("POST", commentListPath, "reader", { content: "Nước rút bớt rồi" }, 201);
  const { comment: otherComment } = await request("POST", commentListPath, "voter1", { content: "Cảm ơn đã cập nhật" }, 201);
  const commentPath = `${commentListPath}/${comment.id}`;
  await request("GET", commentListPath, null, undefined, 401);
  assert.equal(comment.content, "Nước rút bớt rồi");
  assert.equal((await request("GET", commentListPath, "reader", undefined, 200)).nextCursor, null);
  await pool.query('UPDATE report_comment SET "createdAt" = $1 WHERE "reportId" = $2', ["2026-01-01T00:00:00.000Z", targetId]);

  const recentCommentPage = await request("GET", commentListPath + "?limit=1", "reader", undefined, 200);
  const olderCommentPage = await request("GET", commentListPath + "?limit=1&cursor=" + recentCommentPage.nextCursor, "reader", undefined, 200);
  assert.deepEqual(
    [...recentCommentPage.comments, ...olderCommentPage.comments].map(row => row.id),
    [comment.id, otherComment.id].sort().reverse(),
  );
  assert.equal(olderCommentPage.nextCursor, null);
  await request("GET", commentListPath + "?limit=51", "reader", undefined, 400);
  await request("GET", commentListPath + "?cursor=bad", "reader", undefined, 400);

  const corrected = { content: " Xe máy đã đi qua được " };
  await request("PATCH", commentPath, "reader", { content: " " }, 400);
  await request("PATCH", commentPath, "voter1", corrected, 403);
  await request("PATCH", `${list}/${demo.reports[1].id}/comments/${comment.id}`, "reader", corrected, 404);
  const edited = (await request("PATCH", commentPath, "reader", corrected, 200)).comment;
  assert.equal(edited.content, "Xe máy đã đi qua được");
  assert.equal(edited.createdAt, "2026-01-01T00:00:00.000Z");
  assert.equal(edited.isOwner, true);
  assert.equal((await request("PATCH", commentPath, "reader", corrected, 200)).comment.content, edited.content);
  const commentAudit = await pool.query('SELECT action FROM audit_log WHERE "targetId" = $1 AND action = $2', [comment.id, "COMMENT_UPDATE"]);
  assert.equal(commentAudit.rowCount, 1);
  assert.equal((await request("GET", commentListPath, "voter2", undefined, 200)).comments.find(row => row.id === comment.id).content, edited.content);
  await request("DELETE", commentPath, "voter1", undefined, 403);
  await request("DELETE", commentPath, "reader", undefined, 204);
  const otherCommentPath = `${commentListPath}/${otherComment.id}`;
  await request("PATCH", otherCommentPath, "admin", corrected, 403);
  await request("DELETE", otherCommentPath, "admin", undefined, 204);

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

  await t.test("Giữ hàng đồng thời, hết hạn và hoàn kho đúng một lần", async () => {
    const reservePath = "/api/shop/reservations";
    const productId = firstProduct.id;
    const getStock = async () => (await pool.query("SELECT stock FROM shop_product WHERE id = $1", [productId])).rows[0].stock;
    const getStatus = async id => (await pool.query("SELECT status FROM shop_reservation WHERE id = $1", [id])).rows[0].status;
    const markExpired = id => pool.query(
      'UPDATE shop_reservation SET "expiresAt" = now() - interval \'1 second\' WHERE id = $1', [id],
    );

    await pool.query("UPDATE shop_product SET stock = 1 WHERE id = $1", [productId]);
    await pool.query('UPDATE pickup_point SET "isActive" = false WHERE id = $1', [firstProduct.pickupPointId]);
    await request("POST", reservePath, "reader", { productId }, 404);
    assert.equal(await getStock(), 1);
    await pool.query('UPDATE pickup_point SET "isActive" = true WHERE id = $1', [firstProduct.pickupPointId]);

    const buyers = ["reader", "voter1"];
    const results = await Promise.all(buyers.map(async user => {
      const res = await fetch(api + reservePath, {
        method: "POST",
        headers: { cookie: "id=" + user, "Content-Type": "application/json" },
        body: JSON.stringify({ productId }),
      });
      return { user, status: res.status, body: await res.json() };
    }));
    assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
    const winner = results.find(result => result.status === 201);
    const winnerPath = reservePath + "/" + winner.body.reservation.id;
    const otherBuyer = buyers.find(user => user !== winner.user);
    assert.equal(await getStock(), 0);
    await request("DELETE", winnerPath, otherBuyer, undefined, 403);
    assert.equal(await getStock(), 0);

    await markExpired(winner.body.reservation.id);
    await request("DELETE", winnerPath, winner.user, undefined, 409);
    assert.equal(await getStatus(winner.body.reservation.id), "EXPIRED");
    assert.equal(await getStock(), 1);

    const { reservation: racing } = await request("POST", reservePath, winner.user, { productId }, 201);
    await markExpired(racing.id);
    const [, catalog] = await Promise.all([
      request("DELETE", reservePath + "/" + racing.id, winner.user, undefined, 409),
      request("GET", "/api/shop", winner.user, undefined, 200),
    ]);
    assert.equal(catalog.reservations.find(row => row.id === racing.id).status, "EXPIRED");
    assert.equal(await getStatus(racing.id), "EXPIRED");
    assert.equal(await getStock(), 1);

    const { reservation: stale } = await request("POST", reservePath, winner.user, { productId }, 201);
    await markExpired(stale.id);
    const { reservation: renewed } = await request("POST", reservePath, winner.user, { productId }, 201);
    assert.equal(await getStatus(stale.id), "EXPIRED");
    assert.equal(await getStatus(renewed.id), "ACTIVE");
    assert.equal(await getStock(), 0);

    await pool.query("UPDATE shop_product SET stock = 1 WHERE id = $1", [productId]);
    const { reservation: other } = await request("POST", reservePath, otherBuyer, { productId }, 201);
    await markExpired(other.id);
    await request("POST", reservePath, winner.user, { productId }, 409);
    assert.equal(await getStatus(other.id), "EXPIRED");
    assert.equal(await getStock(), 1);
  });

  // AI insights & personal audit log
  const insights = await request("GET", `${list}/insights`, "reader", undefined, 200);
  assert.equal(insights.totalActive, 3);
  const audit = await request("GET", "/api/audit", "reader", undefined, 200);
  assert.ok(audit.logs.length >= 3);

  // Audit history is scoped to the authenticated user and uses a stable keyset.
  const fixtures = [
    ["audit-old", "reader", "AUDIT_TEST", "BLOCKED", "2026-04-01T23:59:59.999Z"],
    ["audit-a", "reader", "AUDIT_TEST", "BLOCKED", "2026-04-02T00:00:00.000Z"],
    ["audit-c", "reader", "AUDIT_TEST", "BLOCKED", "2026-04-02T00:00:00.000Z"],
    ["audit-end", "reader", "AUDIT_TEST", "SUCCESS", "2026-04-02T23:59:59.999Z"],
    ["audit-next-day", "reader", "AUDIT_TEST", "BLOCKED", "2026-04-03T00:00:00.000Z"],
    ["audit-other", "voter1", "AUDIT_TEST", "BLOCKED", "2026-04-02T23:59:59.999Z"],
    ["audit-other-action", "reader", "REPORT_TEST", "BLOCKED", "2026-04-02T23:59:59.999Z"],
  ];
  const insertAudit = `INSERT INTO audit_log (id, "actorUserId", action, status, "createdAt", "targetType")
     VALUES ($1, $2, $3, $4, $5, 'test')`;
  for (const row of fixtures) await pool.query(insertAudit, row);
  const range = "/api/audit?action=AUDIT_TEST&from=2026-04-02&to=2026-04-02";
  const filtered = range + "&status=BLOCKED&limit=1";
  const firstAuditPage = await request("GET", filtered, "reader", undefined, 200);
  assert.deepEqual(firstAuditPage.logs.map(row => row.id), ["audit-c"]);
  assert.equal(firstAuditPage.summary.totalEvents, audit.summary.totalEvents + 6);
  assert.equal(firstAuditPage.securityControls.immutableAuditTrail, true);
  assert.ok(firstAuditPage.nextCursor);

  await pool.query(insertAudit, ["audit-new", "reader", "AUDIT_TEST", "BLOCKED", "2026-04-02T12:00:00.000Z"]);
  const secondAuditPage = await request("GET", filtered + "&cursor=" + firstAuditPage.nextCursor, "reader", undefined, 200);
  assert.deepEqual(secondAuditPage.logs.map(row => row.id), ["audit-a"]);
  assert.equal(secondAuditPage.nextCursor, null);
  assert.deepEqual((await request("GET", range, "reader", undefined, 200)).logs.map(row => row.id),
    ["audit-end", "audit-new", "audit-c", "audit-a"]);
  assert.deepEqual((await request("GET", filtered, "voter1", undefined, 200)).logs.map(row => row.id), ["audit-other"]);
  await request("GET", filtered, null, undefined, 401);

  const invalidCursor = Buffer.from(JSON.stringify(["2026-04-02T00:00:00.000Z", "a\0b"])).toString("base64url");
  const zeroYearCursor = Buffer.from(JSON.stringify(["0000-04-02T00:00:00.000Z", "audit-a"])).toString("base64url");
  for (const query of ["limit=101", "status=OPEN", "action=audit", "from=2026-02-30",
    "from=2026-04-03&to=2026-04-02", "cursor=invalid", "cursor=" + invalidCursor, "cursor=" + zeroYearCursor]) {
    await request("GET", "/api/audit?" + query, "reader", undefined, 400);
  }
});
