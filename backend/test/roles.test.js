// Kiểm thử vai trò MEMBER/ADMIN bằng db giả (không cần PostgreSQL).
// Chỉ kiểm tra các nhánh isAdmin mới thêm trong reports.js / services.js.
import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { changeReport, resolveReport, changeComment, listReports, findReport } from "../src/reports.js";
import { createApi } from "../src/app.js";
import { currentUserWithRole, currentUser } from "../src/services.js";

const AI_URL = "http://127.0.0.1:9"; // không có gì nghe -> withScores rơi về chấm điểm cục bộ
const NOW = Date.now();
const HOUR = 3600_000;

function cannedReport(overrides = {}) {
  return {
    id: "report-1",
    latitude: 10.75,
    longitude: 106.65,
    address: "Hậu Giang",
    waterLevelCm: 45,
    photoUrl: "",
    duplicatePhoto: false,
    description: "",
    status: "ACTIVE",
    resolvedAt: null,
    updatedAt: new Date(NOW - HOUR).toISOString(),
    createdAt: new Date(NOW - HOUR).toISOString(),
    authorName: "author",
    isOwner: false,
    authorId: "author",
    confirmCount: 0,
    disputeCount: 3,
    myVerdict: null,
    confirmRecent: 0,
    disputeRecent: 3,
    authorPriorConfirm: 0,
    authorPriorDispute: 0,
    commentCount: 0,
    ...overrides,
  };
}

// Báo ẩn: 0 DUNG / 3 SAI -> wBalance -3 -> hidden. Báo hiện: 2 DUNG / 0 SAI.
const hiddenRow = () => cannedReport();
const visibleRow = () => cannedReport({
  confirmCount: 2, disputeCount: 0, confirmRecent: 2, disputeRecent: 0,
});

function makeDb({ reportRows, ownerId = "author", confirms = 0, commentOwnerId = "commenter" } = {}) {
  const log = [];
  const rows = reportRows;
  return {
    log,
    async query(sql, params = []) {
      log.push(sql);
      if (sql.includes('SELECT status, "userId" = $2 AS "isOwner"')) {
        return { rowCount: 1, rows: [{ status: rows[0].status, isOwner: params[1] === ownerId }] };
      }
      if (sql.includes('FROM report_verification WHERE "reportId" = $1')) {
        return { rowCount: 1, rows: [{ confirmCount: confirms, myVerdict: null }] };
      }
      if (sql.includes('"userId" FROM flood_report WHERE id')) return { rowCount: 1, rows: [{ userId: ownerId }] };
      if (sql.includes("FROM report_comment") && sql.includes("FOR UPDATE")) {
        return { rowCount: 1, rows: [{ userId: commentOwnerId }] };
      }
      if (sql.includes("FROM flood_report r")) {
        // isOwner/myVerdict tính theo user đang hỏi (params[0] là userId).
        return {
          rowCount: rows.length,
          rows: rows.map(r => ({
            ...r,
            isOwner: params[0] === r.authorId,
            myVerdict: params[0] === "voter1" ? "SAI" : null,
          })),
        };
      }
      if (sql.includes("UPDATE flood_report") && sql.includes("SET status")) {
        const row = rows.find(r => r.id === params[0]);
        if (row) { row.status = params[1]; row.resolvedAt = params[1] === "RESOLVED" ? new Date().toISOString() : null; }
        return { rowCount: 1, rows: [] };
      }
      if (sql.includes("UPDATE flood_report")) {
        const row = rows.find(r => r.id === params[0]);
        if (row) {
          for (const [, key, n] of sql.matchAll(/"(\w+)" = \$(\d+)/g)) row[key] = params[Number(n) - 1];
        }
        return { rowCount: 1, rows: [] };
      }
      if (sql.startsWith("DELETE FROM flood_report")) {
        const i = rows.findIndex(r => r.id === params[0]);
        if (i >= 0) rows.splice(i, 1);
        return { rowCount: 1, rows: [] };
      }
      return { rowCount: 1, rows: [] };
    },
  };
}

const PAGE = { limit: 100, time: null, id: null, status: "ALL", severity: "all", includeDisputed: false, bbox: null };

// ---------- currentUserWithRole ----------
function stubSession(user, session) {
  const prev = globalThis.fetch;
  globalThis.fetch = async () => ({
    ok: true,
    json: async () => ({ user, session: session ?? { id: "s", expiresAt: new Date(NOW + HOUR).toISOString() } }),
  });
  return () => { globalThis.fetch = prev; };
}

test("currentUserWithRole: ADMIN giữ nguyên, MEMBER và thiếu role về MEMBER", async () => {
  let restore = stubSession({ id: "u1", role: "ADMIN" });
  assert.deepEqual(await currentUserWithRole("http://auth", "id=u1"), { id: "u1", role: "ADMIN" });
  restore();
  restore = stubSession({ id: "u1", role: "MEMBER" });
  assert.deepEqual(await currentUserWithRole("http://auth", "id=u1"), { id: "u1", role: "MEMBER" });
  restore();
  restore = stubSession({ id: "u1" });
  assert.deepEqual(await currentUserWithRole("http://auth", "id=u1"), { id: "u1", role: "MEMBER" });
  restore();
  restore = stubSession({ id: "u1", role: "SUPERADMIN" });
  assert.deepEqual(await currentUserWithRole("http://auth", "id=u1"), { id: "u1", role: "MEMBER" });
  restore();
});

test("currentUser: chỉ trả id; phiên hết hạn hoặc không có phiên thì 401", async () => {
  let restore = stubSession({ id: "u1", role: "ADMIN" });
  assert.equal(await currentUser("http://auth", "id=u1"), "u1");
  restore();
  restore = stubSession({ id: "u1", role: "ADMIN" }, { id: "s", expiresAt: new Date(NOW - 1000).toISOString() });
  await assert.rejects(currentUserWithRole("http://auth", "id=u1"), /hết hạn/);
  restore();
  restore = stubSession(null, null);
  await assert.rejects(currentUserWithRole("http://auth", "id=u1"), /hết hạn/);
  restore();
});

// ---------- changeReport ----------
test("changeReport: MEMBER lạ bị 403, ADMIN lạ sửa được, tác giả sửa được", async () => {
  const db = makeDb({ reportRows: [visibleRow()] });
  await assert.rejects(
    changeReport(db, AI_URL, "reader", "report-1", "PATCH", { address: "X" }, {}, ""),
    /quản trị viên/,
  );
  const adminEdited = await changeReport(db, AI_URL, "admin", "report-1", "PATCH", { address: "Admin kiểm duyệt" }, {}, "", true);
  assert.equal(adminEdited.address, "Admin kiểm duyệt");
  assert.equal(adminEdited.isOwner, false);
  assert.equal(adminEdited.canResolve, true);
  assert.ok(db.log.some(s => s.includes("UPDATE flood_report")));
  const ownerEdited = await changeReport(db, AI_URL, "author", "report-1", "PATCH", { address: "Tác giả sửa" }, {}, "");
  assert.equal(ownerEdited.address, "Tác giả sửa");
});

// ---------- resolveReport ----------
test("resolveReport: MEMBER lạ thiếu phiếu bị 403, ADMIN resolve được rồi mở lại được", async () => {
  const db = makeDb({ reportRows: [visibleRow()], confirms: 0 });
  await assert.rejects(
    resolveReport(db, AI_URL, "reader", "report-1", "RESOLVED", {}, ""),
    /quản trị viên/,
  );
  const resolved = await resolveReport(db, AI_URL, "admin", "report-1", "RESOLVED", {}, "", true);
  assert.equal(resolved.status, "RESOLVED");
  assert.equal(resolved.canResolve, false);
  assert.equal(resolved.canReopen, true);
  const reopened = await resolveReport(db, AI_URL, "admin", "report-1", "ACTIVE", {}, "", true);
  assert.equal(reopened.status, "ACTIVE");
  assert.equal(reopened.canResolve, true);
  assert.equal(reopened.canReopen, false);
});

// ---------- changeComment ----------
test("changeComment: ADMIN xóa được, còn sửa vẫn chỉ dành cho tác giả", async () => {
  const db = makeDb({ reportRows: [visibleRow()] });
  await assert.rejects(
    changeComment(db, "reader", "report-1", "comment-1", "DELETE", undefined, {}),
    /quản trị viên/,
  );
  await assert.rejects(
    changeComment(db, "admin", "report-1", "comment-1", "PATCH", "Nội dung khác", {}, true),
    /Chỉ tác giả được sửa/,
  );
  await changeComment(db, "admin", "report-1", "comment-1", "DELETE", undefined, {}, true);
  await changeComment(db, "commenter", "report-1", "comment-1", "DELETE", undefined, {});
});

// ---------- findReport / listReports: báo ẩn ----------
test("findReport và listReports: MEMBER không thấy báo ẩn, ADMIN thấy để kiểm duyệt", async () => {
  const db = makeDb({ reportRows: [hiddenRow()] });
  await assert.rejects(findReport(db, AI_URL, "reader", "report-1", ""), /Không tìm thấy/);
  const seen = await findReport(db, AI_URL, "admin", "report-1", "", { isAdmin: true });
  assert.equal(seen.hidden, true);
  assert.equal(seen.id, "report-1");
  assert.equal(seen.isOwner, false);
  assert.equal(seen.canResolve, true);
  const memberList = await listReports(db, AI_URL, "reader", PAGE, "");
  assert.equal(memberList.reports.length, 0);
  const adminList = await listReports(db, AI_URL, "admin", PAGE, "", true);
  assert.equal(adminList.reports.length, 1);
  assert.equal(adminList.reports[0].hidden, true);
  assert.equal(adminList.reports[0].canResolve, true);
  const visibleList = await listReports(makeDb({ reportRows: [visibleRow()] }), AI_URL, "reader", PAGE, "");
  assert.equal(visibleList.reports.length, 1);
});

test("Vai trò proxy chỉ được tin sau khi xác thực khóa nội bộ và người dùng", async t => {
  async function listen(server) {
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => new Promise(resolve => server.close(resolve)));
    return `http://127.0.0.1:${server.address().port}`;
  }
  const authUrl = await listen(createServer((req, res) => {
    res.end(JSON.stringify({ user: { id: "reader", role: "MEMBER" }, session: { id: "s" } }));
  }));
  const pool = makeDb({ reportRows: [hiddenRow()] });
  const openApi = await listen(createApi({ pool, authUrl, aiUrl: AI_URL, allowEmptyInternalSecret: true }));
  const lockedApi = await listen(createApi({ pool, authUrl, aiUrl: AI_URL, internalSecret: "internal-test-secret" }));
  async function request(api, headers, expected) {
    const response = await fetch(`${api}/api/reports/report-1`, { headers: { cookie: "id=reader", ...headers } });
    const body = await response.json();
    assert.equal(response.status, expected, JSON.stringify(body));
    return body;
  }
  const forgedRole = { "x-authenticated-user-id": "admin", "x-authenticated-user-role": "ADMIN" };
  await request(openApi, forgedRole, 404);
  await request(lockedApi, { ...forgedRole, "x-internal-auth": "wrong-secret" }, 401);
  await request(lockedApi, { "x-authenticated-user-role": "ADMIN", "x-internal-auth": "internal-test-secret" }, 404);
  await request(lockedApi, { ...forgedRole, "x-authenticated-user-role": "MEMBER", "x-internal-auth": "internal-test-secret" }, 404);
  const trusted = await request(lockedApi, { ...forgedRole, "x-internal-auth": "internal-test-secret" }, 200);
  assert.equal(trusted.report.isOwner, false);
  assert.equal(trusted.report.canResolve, true);
});
