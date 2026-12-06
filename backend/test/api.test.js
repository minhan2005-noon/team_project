import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import pg from "pg";
import { createApi } from "../src/app.js";
import { createOnsiteConfirm, transaction } from "../src/reports.js";
import { clusterFloodZones, ZONE_MIN_REPORTS, ZONE_RADIUS_M } from "../src/zones.js";
import { DRAIN_CITY_MIN, DRAIN_NEARBY_MIN, DRAIN_NEARBY_RADIUS_M, estimateDrainHours } from "../src/drain.js";
import { isValidVietnamesePhone, normalizeVietnamesePhone } from "../src/validation.js";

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
    "frontend/prisma/migrations/reporter_contact.sql",
    "frontend/prisma/migrations/quick_report_address.sql",
    "frontend/prisma/migrations/onsite_confirmation.sql",
    "frontend/prisma/migrations/onsite_confirmation_drop_coordinates.sql",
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
  // Bao nhanh (05/12/2026): tao bao cao khong co dia chi, chi co toa do —
  // nhan 201, PENDING, dia chi luu ""; thieu ca toa do thi 400.
  await request("POST", list, "author", { waterLevelCm: 15 }, 400);
  const quick = (await request("POST", list, "author", { latitude: 10.76, longitude: 106.66, waterLevelCm: 15 }, 201)).report;
  assert.equal(quick.status, "PENDING");
  assert.equal(quick.address, "");
  const approvedQuick = (await request("PATCH", list + "/" + quick.id + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(approvedQuick.status, "ACTIVE");
  assert.equal((await request("GET", list + "/" + quick.id, "reader", undefined, 200)).report.address, "");
  await request("DELETE", list + "/" + quick.id, "admin", undefined, 204);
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
  // A1 (06/12/2026): tac gia khong tu mo lai bao cao bi tu choi —
  // REJECTED doi xu nhu PENDING, chi admin moi doi trang thai duoc.
  await request("PATCH", list + "/" + toReject.id + "/resolve", "author", { status: "ACTIVE" }, 403);
  await request("PATCH", list + "/" + toReject.id + "/resolve", "author", { status: "RESOLVED" }, 403);
  assert.equal((await request("GET", list + "/" + toReject.id, "author", undefined, 200)).report.status, "REJECTED");
  // Admin duyet lai (REJECTED -> ACTIVE, nut "Duyet lai" o AdminPanel) van
  // 200, bao cao hien cong khai; tra lai REJECTED de cac dem sau khong lech.
  const reapprovedRejected = (await request("PATCH", list + "/" + toReject.id + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(reapprovedRejected.status, "ACTIVE");
  assert.equal((await request("GET", list + "/" + toReject.id, "reader", undefined, 200)).report.status, "ACTIVE");
  const reRejected = (await request("PATCH", list + "/" + toReject.id + "/resolve", "admin", { status: "REJECTED" }, 200)).report;
  assert.equal(reRejected.status, "REJECTED");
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

  // A2 (06/12/2026): ?includeDisputed=true khong mo bao an cho nguoi
  // thuong — chi admin moi thay bao an qua tham so nay (AdminPanel).
  assert.equal((await request("GET", list + "?includeDisputed=true", null, undefined, 200)).reports.length, 1);
  assert.equal((await request("GET", list + "?includeDisputed=true", "reader", undefined, 200)).reports.some(r => r.id === first.id), false);
  await request("GET", path + "?includeDisputed=true", null, undefined, 404);
  await request("GET", path + "?includeDisputed=true", "reader", undefined, 404);
  const adminDisputedList = (await request("GET", list + "?includeDisputed=true", "admin", undefined, 200)).reports;
  assert.equal(adminDisputedList.some(r => r.id === first.id), true);
  assert.equal((await request("GET", path + "?includeDisputed=true", "admin", undefined, 200)).report.hidden, true);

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

  // Ten + sdt nguoi bao (reporter contact): chuan hoa sdt VN, sdt sai thi
  // tu dong tu choi thay vi tra 400, sdt chi admin thay.
  assert.equal(normalizeVietnamesePhone("090 123.4567"), "0901234567");
  assert.equal(normalizeVietnamesePhone("+84 901-234-567"), "0901234567");
  assert.equal(normalizeVietnamesePhone("(090) 123 4567"), "0901234567");
  assert.equal(normalizeVietnamesePhone(""), "");
  assert.equal(normalizeVietnamesePhone(null), "");
  assert.equal(normalizeVietnamesePhone(undefined), "");
  assert.equal(isValidVietnamesePhone("+84901234567"), true);
  assert.equal(isValidVietnamesePhone("090 123.4567"), true);
  assert.equal(isValidVietnamesePhone("0123456789"), false);
  assert.equal(isValidVietnamesePhone("090123456"), false);
  assert.equal(isValidVietnamesePhone("090123456a"), false);
  assert.equal(isValidVietnamesePhone(""), false);
  assert.equal(isValidVietnamesePhone(null), false);

  const baselineReader = (await request("GET", list, "reader", undefined, 200)).reports.length;
  const baselineAdmin = (await request("GET", list, "admin", undefined, 200)).reports.length;
  assert.equal(baselineReader, 3); // 3 bao cao demo (ACTIVE)
  assert.equal(baselineAdmin, 3);

  // 1. Sdt hop le: PENDING, ten hien cong khai; chi admin thay sdt.
  const named = (await request("POST", list, "reader",
    { ...data, reporterName: "An", reporterPhone: "0901234567" }, 201)).report;
  assert.equal(named.status, "PENDING");
  assert.equal(named.authorName, "An");
  assert.equal(named.reporterPhone, undefined); // nguoi tao (khong phai admin) khong thay sdt
  const namedAdmin = (await request("GET", list + "/" + named.id, "admin", undefined, 200)).report;
  assert.equal(namedAdmin.reporterPhone, "0901234567");
  assert.equal(namedAdmin.authorName, "An");
  await request("GET", list + "/" + named.id, "voter1", undefined, 404); // PENDING: nguoi la (khong phai tac gia/admin) chua thay
  const approvedNamed = (await request("PATCH", list + "/" + named.id + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(approvedNamed.status, "ACTIVE");
  assert.equal(approvedNamed.reporterPhone, "0901234567");
  const readerListAfterNamed = (await request("GET", list, "reader", undefined, 200)).reports;
  assert.equal(readerListAfterNamed.length, baselineReader + 1);
  const namedPublic = readerListAfterNamed.find(r => r.id === named.id);
  assert.equal(namedPublic.authorName, "An");
  assert.equal(namedPublic.reporterPhone, undefined);
  const adminListAfterNamed = (await request("GET", list, "admin", undefined, 200)).reports;
  assert.equal(adminListAfterNamed.find(r => r.id === named.id).reporterPhone, "0901234567");

  // 2. Dang +84 co khoang trang: chuan hoa ve 090... truoc khi luu.
  const plus84 = (await request("POST", list, "reader",
    { ...data, reporterName: "Binh", reporterPhone: "+84 901 234 567" }, 201)).report;
  assert.equal(plus84.status, "PENDING");
  assert.equal(plus84.authorName, "Binh");
  const plus84Admin = (await request("GET", list + "/" + plus84.id, "admin", undefined, 200)).report;
  assert.equal(plus84Admin.reporterPhone, "0901234567");
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, baselineReader + 1);
  assert.equal((await request("GET", list, "admin", undefined, 200)).reports.length, baselineAdmin + 2);

  // 3. Sdt khong hop le: van 201 nhung tu dong REJECTED, co ly do; nguoi
  // thuong khong thay; admin duyet lai ACTIVE thi xoa ly do, hien cong khai.
  const badPhone = (await request("POST", list, "reader",
    { ...data, reporterName: "Chi", reporterPhone: "0123456789" }, 201)).report;
  assert.equal(badPhone.status, "REJECTED");
  assert.equal(badPhone.rejectReason, "Số điện thoại không hợp lệ");
  assert.equal(badPhone.authorName, "Chi");
  await request("GET", list + "/" + badPhone.id, "voter1", undefined, 404); // REJECTED: nguoi la (khong phai tac gia/admin) khong thay
  const readerListBad = (await request("GET", list, "reader", undefined, 200)).reports;
  assert.equal(readerListBad.some(r => r.id === badPhone.id), false);
  const adminListBad = (await request("GET", list, "admin", undefined, 200)).reports;
  const badAdmin = adminListBad.find(r => r.id === badPhone.id);
  assert.equal(badAdmin.rejectReason, "Số điện thoại không hợp lệ");
  assert.equal(badAdmin.reporterPhone, "0123456789"); // luu nguyen van da go de admin doi chieu
  const reapproved = (await request("PATCH", list + "/" + badPhone.id + "/resolve", "admin", { status: "ACTIVE" }, 200)).report;
  assert.equal(reapproved.status, "ACTIVE");
  assert.equal(reapproved.rejectReason, null);
  assert.equal((await request("GET", list + "/" + badPhone.id, "reader", undefined, 200)).report.status, "ACTIVE");
  assert.equal((await request("GET", list, "reader", undefined, 200)).reports.length, baselineReader + 2);

  // 4. Khong ten, khong sdt (an danh): PENDING, ten hien "Người dân".
  const anon = (await request("POST", list, null, data, 201)).report;
  assert.equal(anon.status, "PENDING");
  assert.equal(anon.authorName, "Người dân");
  assert.equal(anon.reporterName, null);
  assert.equal(anon.rejectReason, null);
  const anonAdmin = (await request("GET", list + "/" + anon.id, "admin", undefined, 200)).report;
  assert.equal(anonAdmin.reporterPhone, null);
  assert.equal(anonAdmin.reporterName, null);
  assert.equal((await request("GET", list, "admin", undefined, 200)).reports.length, baselineAdmin + 4);

  // 5. PATCH: sdt khong hop le -> 400; dang +84 -> chuan hoa khi luu.
  await request("PATCH", list + "/" + named.id, "reader", { reporterPhone: "0123456789" }, 400);
  const patched = (await request("PATCH", list + "/" + named.id, "reader", { reporterPhone: "+84 912 345 678" }, 200)).report;
  assert.equal(patched.status, "ACTIVE");
  assert.equal((await request("GET", list + "/" + named.id, "admin", undefined, 200)).report.reporterPhone, "0912345678");

  // Xac nhan tai cho (05/12/2026): an danh, can dung gan diem (<= 200 m,
  // server tinh khoang cach); 1 IP chi xac nhan 1 lan moi loai; 2 IP khac
  // nhau bao "da rut" trong 24h thi tu dong RESOLVED.
  const pendingOnsite = (await request("POST", list, "reader", data, 201)).report;
  assert.equal(pendingOnsite.status, "PENDING");
  await request("POST", `${list}/${pendingOnsite.id}/onsite-confirm`, null,
    { verdict: "CONFIRM", latitude: 10.7501, longitude: 106.6501 }, 403);
  await request("DELETE", list + "/" + pendingOnsite.id, "admin", undefined, 204);
  const onsiteReport = (await request("POST", list, "reader", data, 201)).report;
  await request("PATCH", list + "/" + onsiteReport.id + "/resolve", "admin", { status: "ACTIVE" }, 200);
  // O xa hon 200 m (10.75,106.65 -> 11.0,107.0 la hang chuc km) thi 400.
  await request("POST", `${list}/${onsiteReport.id}/onsite-confirm`, null,
    { verdict: "CONFIRM", latitude: 11.0, longitude: 107.0 }, 400);
  // Dung gan (~15 m) thi 201, dem xac nhan tang len 1.
  const confirmed = (await request("POST", `${list}/${onsiteReport.id}/onsite-confirm`, null,
    { verdict: "CONFIRM", latitude: 10.7501, longitude: 106.6501 }, 201)).report;
  assert.equal(confirmed.onsiteConfirmCount, 1);
  assert.equal(confirmed.onsiteClearedCount, 0);
  // A4 (06/12/2026): hang xac nhan khong luu toa do — 2 cot
  // latitude/longitude da bo khoi bang onsite_confirmation.
  const onsiteCols = await pool.query(
    "SELECT column_name FROM information_schema.columns WHERE table_name = 'onsite_confirmation' AND column_name IN ('latitude', 'longitude')");
  assert.equal(onsiteCols.rowCount, 0);
  const storedConfirm = await pool.query(
    'SELECT "ipHash", verdict FROM onsite_confirmation WHERE "reportId" = $1', [onsiteReport.id]);
  assert.equal(storedConfirm.rowCount, 1);
  assert.equal(storedConfirm.rows[0].verdict, "CONFIRM");
  assert.ok(storedConfirm.rows[0].ipHash);
  // Cung IP xac nhan lai cung loai thi 409 (test HTTP chi co 1 IP).
  await request("POST", `${list}/${onsiteReport.id}/onsite-confirm`, null,
    { verdict: "CONFIRM", latitude: 10.7501, longitude: 106.6501 }, 409);
  // 1 IP bao "da rut" qua HTTP; IP thu 2 goi truc tiep ham (de co IP khac)
  // -> du 2 IP khac nhau thi bao cao tu dong RESOLVED.
  const cleared = (await request("POST", `${list}/${onsiteReport.id}/onsite-confirm`, null,
    { verdict: "CLEARED", latitude: 10.7502, longitude: 106.6502 }, 201)).report;
  assert.equal(cleared.onsiteClearedCount, 1);
  assert.equal(cleared.status, "ACTIVE");
  await transaction(pool, db => createOnsiteConfirm(db, ai, onsiteReport.id,
    { verdict: "CLEARED", latitude: 10.7501, longitude: 106.6501 },
    { ipAddress: "203.0.113.10", requestId: "test-onsite-2", userAgent: "test" }, ""));
  const afterCleared = (await request("GET", list + "/" + onsiteReport.id, "reader", undefined, 200)).report;
  assert.equal(afterCleared.status, "RESOLVED");
  assert.equal(afterCleared.onsiteClearedCount, 2);
  assert.equal(afterCleared.onsiteConfirmCount, 1);
  await request("DELETE", list + "/" + onsiteReport.id, "admin", undefined, 204);

  // Vung hay ngap (05/12/2026): chi tinh tu bao cao da duyet, gom nhom
  // trong 300 m, can tu 3 bao cao tro len; PENDING khong dem vao vung.
  // Luu y: diem mau Pham Dinh Ho (10.7501,106.6513) cach 2 bao cao that
  // o (10.75,106.65) chi ~143 m nen chung da tao san 1 vung dem 3 —
  // vung test moi la vung thu 2.
  const zoneBase = { address: "Đường Vùng Hay Ngập", latitude: 10.76, longitude: 106.66, waterLevelCm: 20 };
  const zoneIds = [];
  for (let i = 0; i < 3; i++) {
    const created = (await request("POST", list, "reader", zoneBase, 201)).report;
    await request("PATCH", list + "/" + created.id + "/resolve", "admin", { status: "ACTIVE" }, 200);
    zoneIds.push(created.id);
  }
  const zones = await request("GET", "/api/flood-zones", null, undefined, 200);
  assert.equal(zones.zones.length, 2);
  const mine = zones.zones.find((z) => z.streets.includes("Đường Vùng Hay Ngập"));
  assert.equal(mine.count, 3);
  assert.deepEqual(mine.streets, ["Đường Vùng Hay Ngập"]);
  assert.ok(mine.radiusM >= 50);
  // Bao cao thu 4 cung cho, chua duyet (PENDING) thi vung van dem 3.
  const pendingZone = (await request("POST", list, "reader", zoneBase, 201)).report;
  assert.equal((await request("GET", "/api/flood-zones", null, undefined, 200)).zones.find((z) => z.streets.includes("Đường Vùng Hay Ngập")).count, 3);
  for (const id of [...zoneIds, pendingZone.id]) {
    await request("DELETE", list + "/" + id, "admin", undefined, 204);
  }
  // Sau khi xoa 4 bao cao test: chi con vung Pham Dinh Ho + 2 bao cao that.
  const afterCleanup = await request("GET", "/api/flood-zones", null, undefined, 200);
  assert.equal(afterCleanup.zones.length, 1);
  assert.equal(afterCleanup.zones[0].count, 3);
  assert.deepEqual(afterCleanup.zones[0].streets, ["[DỮ LIỆU MẪU] Đường Phạm Đình Hổ, Quận 6", "Hậu Giang"]);

  // Du bao rut nuoc (05/12/2026): uoc luong chi tu lich su rut nuoc
  // that — chen truc tiep 5 bao cao RESOLVED co createdAt/resolvedAt
  // co dinh (test moi co the dat gio rut chinh xac; tao qua API thi
  // createdAt va resolvedAt gan nhu cung luc nen khong do duoc).
  const drainHours = (h) => `2026-12-01T${String(h).padStart(2, "0")}:00:00.000Z`;
  for (const [id, lat, lng, hours] of [
    ["drain-test-1", 10.7502, 106.6512, 2],
    ["drain-test-2", 10.7503, 106.6511, 4],
    ["drain-test-3", 10.7501, 106.6514, 6],
  ]) {
    await pool.query(
      `INSERT INTO flood_report (id, latitude, longitude, address, "waterLevelCm", status, "createdAt", "resolvedAt", "updatedAt")
       VALUES ($1, $2, $3, 'Đường Dự Báo Rút Nước', 20, 'RESOLVED', '2026-12-01T00:00:00.000Z', $4, '2026-12-01T06:00:00.000Z')`,
      [id, lat, lng, drainHours(hours)],
    );
  }
  const listed = (await request("GET", list + "?limit=250", null, undefined, 200)).reports;
  // Diem mau Pham Dinh Ho cach cum rut gan nhat vai chuc met: trung vi
  // cua [2, 4, 6] gio = 4 gio.
  const phamDinhHo = listed.find((r) => r.id === "demo-q6-pham-dinh-ho");
  assert.equal(phamDinhHo.estimatedClearInHours, 4);
  // Hau Giang cach cum rut gan nhat hon 1 km, moi co 3 bao da rut
  // (< 5) nen chua co uoc luong toan thanh pho -> null.
  // (Tim theo id diem mau: trong test da co bao cao that cung ten
  // "Hậu Giang" o (10.75,106.65), gan cum rut hon.)
  const hauGiang = listed.find((r) => r.id === "demo-q6-hau-giang");
  assert.equal(hauGiang.estimatedClearInHours, null);
  // Them 2 bao da rut o xa (tong 5) -> Hau Giang co uoc luong toan
  // thanh pho: trung vi cua [1, 2, 4, 6, 10] = 4.
  for (const [id, hours] of [["drain-test-4", 1], ["drain-test-5", 10]]) {
    await pool.query(
      `INSERT INTO flood_report (id, latitude, longitude, address, "waterLevelCm", status, "createdAt", "resolvedAt", "updatedAt")
       VALUES ($1, 10.8, 106.7, 'Đường Xa', 20, 'RESOLVED', '2026-12-01T00:00:00.000Z', $2, '2026-12-01T10:00:00.000Z')`,
      [id, drainHours(hours)],
    );
  }
  const listed2 = (await request("GET", list + "?limit=250", null, undefined, 200)).reports;
  assert.equal(listed2.find((r) => r.id === "demo-q6-hau-giang").estimatedClearInHours, 4);
  // Bao cao PENDING khong co uoc luong (admin xem duoc nhung van null).
  const pendingDrain = (await request("POST", list, "reader",
    { address: "Đường Dự Báo Rút Nước", latitude: 10.7502, longitude: 106.6512, waterLevelCm: 20 }, 201)).report;
  assert.equal((await request("GET", list + "/" + pendingDrain.id, "admin", undefined, 200)).report.estimatedClearInHours, null);
  await request("DELETE", list + "/" + pendingDrain.id, "admin", undefined, 204);
  await pool.query("DELETE FROM flood_report WHERE id LIKE 'drain-test-%'");
});

// Vung hay ngap (05/12/2026): gom nhom thuan — khong can DB.
test("Vùng hay ngập: gom 3 báo cáo gần nhau, dưới ngưỡng thì không có vùng", () => {
  assert.equal(ZONE_MIN_REPORTS, 3);
  assert.equal(ZONE_RADIUS_M, 300);
  const close = (lat, lng, address, createdAt) => ({ id: `${lat}-${lng}`, latitude: lat, longitude: lng, address, createdAt });
  // 3 bao cao cach nhau vai chuc met -> 1 vung, dem 3, lay ngay moi nhat.
  const three = clusterFloodZones([
    close(10.75, 106.65, "Đường A", "2026-12-01T10:00:00.000Z"),
    close(10.7501, 106.6501, "Đường A", "2026-12-02T10:00:00.000Z"),
    close(10.7502, 106.65, "Đường B", "2026-12-03T10:00:00.000Z"),
  ]);
  assert.equal(three.length, 1);
  assert.equal(three[0].count, 3);
  assert.equal(three[0].lastAt, "2026-12-03T10:00:00.000Z");
  assert.deepEqual(three[0].streets, ["Đường A", "Đường B"]);
  assert.ok(three[0].radiusM >= 50);
  // Chi 2 bao cao gan nhau -> chua du nguong, khong co vung.
  assert.deepEqual(clusterFloodZones([
    close(10.75, 106.65, "Đường A", "2026-12-01T10:00:00.000Z"),
    close(10.7501, 106.6501, "Đường A", "2026-12-02T10:00:00.000Z"),
  ]), []);
  // 3 bao cao, moi bao cach nhau hon 300 m -> khong gom duoc vung nao.
  assert.deepEqual(clusterFloodZones([
    close(10.7475, 106.6413, "Hậu Giang", "2026-12-01T10:00:00.000Z"),
    close(10.7516, 106.6436, "Minh Phụng", "2026-12-02T10:00:00.000Z"),
    close(10.7501, 106.6513, "Phạm Đình Hổ", "2026-12-03T10:00:00.000Z"),
  ]), []);
  // 3 bao cao gan nhau + 1 bao cao xa (hon 300 m) -> chi 1 vung dem 3.
  const mixed = clusterFloodZones([
    close(10.75, 106.65, "Đường A", "2026-12-01T10:00:00.000Z"),
    close(10.7501, 106.6501, "Đường A", "2026-12-02T10:00:00.000Z"),
    close(10.7502, 106.65, "Đường B", "2026-12-03T10:00:00.000Z"),
    close(10.8, 106.7, "Đường Xa", "2026-12-03T11:00:00.000Z"),
  ]);
  assert.equal(mixed.length, 1);
  assert.equal(mixed[0].count, 3);
  // Hang loi (thieu toa do / ngay) thi bo qua, khong lam vo gom nhom.
  assert.equal(clusterFloodZones([
    close(10.75, 106.65, "Đường A", "2026-12-01T10:00:00.000Z"),
    close(10.7501, 106.6501, "Đường A", "2026-12-02T10:00:00.000Z"),
    close(10.7502, 106.65, "Đường B", "2026-12-03T10:00:00.000Z"),
    { id: "x", latitude: null, longitude: 106.65, address: "Lỗi", createdAt: "2026-12-03T12:00:00.000Z" },
  ]).length, 1);
});

// Du bao rut nuoc (05/12/2026): uoc luong thuan — khong can DB.
test("Dự báo rút nước: trung vị gần đó, rồi toàn thành phố, thiếu lịch sử thì null", () => {
  assert.equal(DRAIN_NEARBY_RADIUS_M, 1000);
  assert.equal(DRAIN_NEARBY_MIN, 3);
  assert.equal(DRAIN_CITY_MIN, 5);
  const active = { status: "ACTIVE", latitude: 10.75, longitude: 106.65 };
  const resolved = (lat, lng, createdAt, resolvedAt) => ({ latitude: lat, longitude: lng, createdAt, resolvedAt });
  // 3 bao da rut gan do, rut sau 2 / 4 / 6 gio -> trung vi 4 gio.
  const near3 = [
    resolved(10.7501, 106.6501, "2026-12-01T00:00:00.000Z", "2026-12-01T02:00:00.000Z"),
    resolved(10.7502, 106.65, "2026-12-01T00:00:00.000Z", "2026-12-01T04:00:00.000Z"),
    resolved(10.75, 106.6502, "2026-12-01T00:00:00.000Z", "2026-12-01T06:00:00.000Z"),
  ];
  assert.equal(estimateDrainHours(active, near3), 4);
  // Chi 2 gan do, tong cong 5 (them 3 xa rut sau 1 / 5 / 10 gio) ->
  // trung vi toan thanh pho cua [1, 2, 4, 5, 10] = 4.
  assert.equal(estimateDrainHours(active, [
    ...near3.slice(0, 2),
    resolved(10.8, 106.7, "2026-12-01T00:00:00.000Z", "2026-12-01T01:00:00.000Z"),
    resolved(10.81, 106.71, "2026-12-01T00:00:00.000Z", "2026-12-01T05:00:00.000Z"),
    resolved(10.82, 106.72, "2026-12-01T00:00:00.000Z", "2026-12-01T10:00:00.000Z"),
  ]), 4);
  // Chua co bao cao da rut nao -> khong uoc luong duoc.
  assert.equal(estimateDrainHours(active, []), null);
  // Chi 2 gan do, tong cong 2 (< 5) -> chua du nguong nao, null.
  assert.equal(estimateDrainHours(active, near3.slice(0, 2)), null);
  // Bao cao PENDING / RESOLVED khong co uoc luong du lich su day du.
  assert.equal(estimateDrainHours({ ...active, status: "PENDING" }, near3), null);
  assert.equal(estimateDrainHours({ ...active, status: "RESOLVED" }, near3), null);
  // Lich su rut khong hop le (rut truoc khi tao) thi bo qua, khong dem
  // vao nguong: 2 hop le + 1 loi -> van chua du 3 gan do, null.
  assert.equal(estimateDrainHours(active, [
    ...near3.slice(0, 2),
    resolved(10.7501, 106.6501, "2026-12-01T04:00:00.000Z", "2026-12-01T02:00:00.000Z"),
  ]), null);
  // Trung vi le thi lam tron 0,5 gio: trung vi 2,4 gio -> 2,5 gio.
  assert.equal(estimateDrainHours(active, [
    resolved(10.7501, 106.6501, "2026-12-01T00:00:00.000Z", "2026-12-01T01:00:00.000Z"),
    resolved(10.7502, 106.65, "2026-12-01T00:00:00.000Z", "2026-12-01T02:24:00.000Z"),
    resolved(10.75, 106.6502, "2026-12-01T00:00:00.000Z", "2026-12-01T03:00:00.000Z"),
  ]), 2.5);
});
