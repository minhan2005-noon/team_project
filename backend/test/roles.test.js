// Kiểm thử vai trò MEMBER/ADMIN bằng db giả (không cần PostgreSQL).
// Chỉ kiểm tra các nhánh isAdmin mới thêm trong reports.js / services.js.
import test from "node:test";
import assert from "node:assert/strict";
import { changeReport, resolveReport, deleteComment, listReports, findReport } from "../src/reports.js";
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
      if (sql.includes("AS confirms")) return { rowCount: 1, rows: [{ userId: ownerId, status: rows[0]?.status, confirms }] };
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
  // resolveReport tra { report, alertRecipients } tu khi co hang doi duyet
  // (gui email luc duyet), nen doc trang thai tu report ben trong.
  const resolved = await resolveReport(db, AI_URL, "admin", "report-1", "RESOLVED", {}, "", true);
  assert.equal(resolved.report.status, "RESOLVED");
  const reopened = await resolveReport(db, AI_URL, "admin", "report-1", "ACTIVE", {}, "", true);
  assert.equal(reopened.report.status, "ACTIVE");
});

// ---------- deleteComment ----------
test("deleteComment: MEMBER lạ bị 403, ADMIN xóa được", async () => {
  const db = makeDb({ reportRows: [visibleRow()] });
  await assert.rejects(
    deleteComment(db, "reader", "report-1", "comment-1", {}),
    /quản trị viên/,
  );
  await deleteComment(db, "admin", "report-1", "comment-1", {}, true);
  await deleteComment(db, "commenter", "report-1", "comment-1", {});
});

// ---------- A1: bao REJECTED doi xu nhu PENDING ----------
test("A1: tac gia khong mo lai bao REJECTED, admin duyet lai duoc", async () => {
  const db = makeDb({ reportRows: [cannedReport({ status: "REJECTED" })], confirms: 0 });
  await assert.rejects(
    resolveReport(db, AI_URL, "author", "report-1", "ACTIVE", {}, ""),
    /quản trị viên/,
  );
  await assert.rejects(
    resolveReport(db, AI_URL, "author", "report-1", "RESOLVED", {}, ""),
    /quản trị viên/,
  );
  const reopened = await resolveReport(db, AI_URL, "admin", "report-1", "ACTIVE", {}, "", true);
  assert.equal(reopened.report.status, "ACTIVE");
});

// ---------- A2: includeDisputed chi co tac dung voi admin ----------
test("A2: includeDisputed=true khong mo bao an cho nguoi thuong", async () => {
  const db = makeDb({ reportRows: [hiddenRow()] });
  await assert.rejects(
    findReport(db, AI_URL, "reader", "report-1", "", { includeDisputed: true }),
    /Không tìm thấy/,
  );
  const memberList = await listReports(db, AI_URL, "reader", { ...PAGE, includeDisputed: true }, "");
  assert.equal(memberList.reports.length, 0);
  const adminList = await listReports(db, AI_URL, "admin", { ...PAGE, includeDisputed: true }, "", true);
  assert.equal(adminList.reports.length, 1);
  assert.equal(adminList.reports[0].hidden, true);
  const adminSeen = await findReport(db, AI_URL, "admin", "report-1", "", { includeDisputed: true, isAdmin: true });
  assert.equal(adminSeen.hidden, true);
});

// ---------- findReport / listReports: báo ẩn ----------
test("findReport và listReports: MEMBER không thấy báo ẩn, ADMIN thấy để kiểm duyệt", async () => {
  const db = makeDb({ reportRows: [hiddenRow()] });
  await assert.rejects(findReport(db, AI_URL, "reader", "report-1", ""), /Không tìm thấy/);
  const seen = await findReport(db, AI_URL, "admin", "report-1", "", { isAdmin: true });
  assert.equal(seen.hidden, true);
  assert.equal(seen.id, "report-1");
  const memberList = await listReports(db, AI_URL, "reader", PAGE, "");
  assert.equal(memberList.reports.length, 0);
  const adminList = await listReports(db, AI_URL, "admin", PAGE, "", true);
  assert.equal(adminList.reports.length, 1);
  assert.equal(adminList.reports[0].hidden, true);
  const visibleList = await listReports(makeDb({ reportRows: [visibleRow()] }), AI_URL, "reader", PAGE, "");
  assert.equal(visibleList.reports.length, 1);
});
