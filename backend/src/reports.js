import { randomUUID } from "node:crypto";
import { HttpError, isValidVietnamesePhone, normalizeVietnamesePhone } from "./validation.js";
import { fetchAiInsights, haversineM, withScores } from "./services.js";
import { attachDrainEstimates } from "./drain.js";
import { decodePhoto, savePhoto } from "./photos.js";
import { notifySubscribers } from "./alerts.js";
import { hashClientIp, recordAudit } from "./security.js";

// Xac nhan tai cho (05/12/2026): ban kinh chap nhan — nguoi xac nhan
// phai dung trong vong 200 m quanh diem ngap (server tu tinh khoang
// cach haversine). Nguong nay la lua chon thiet ke, khong phai so do.
export const ONSITE_RADIUS_M = 200;

const selectReport = `
  SELECT r.id, r.latitude, r.longitude, r.address, r."waterLevelCm",
         CASE WHEN p."reportId" IS NULL THEN r."photoUrl"
              ELSE '/api/reports/' || r.id || '/photo' END AS "photoUrl",
         EXISTS (SELECT 1 FROM report_photo other
                  WHERE other.hash = p.hash AND other."reportId" <> r.id) AS "duplicatePhoto",
         r.description, r.status, r."resolvedAt", r."updatedAt", r."createdAt",
         r."reporterName", r."reporterPhone", r."rejectReason",
         COALESCE(NULLIF(r."reporterName", ''), u.name, 'Người dân') AS "authorName", COALESCE(r."userId" = $1, false) AS "isOwner", r."userId" AS "authorId",
         totals."confirmCount", totals."disputeCount", mine.verdict AS "myVerdict",
         recent."confirmRecent", recent."disputeRecent",
         author_history."authorPriorConfirm", author_history."authorPriorDispute",
         onsite."onsiteConfirmCount", onsite."onsiteClearedCount",
         comments."commentCount"
    FROM flood_report r
    LEFT JOIN "user" u ON u.id = r."userId"
    LEFT JOIN report_photo p ON p."reportId" = r.id
    CROSS JOIN LATERAL (
      SELECT (count(*) FILTER (WHERE verdict = 'DUNG'))::int AS "confirmCount",
             (count(*) FILTER (WHERE verdict = 'SAI'))::int AS "disputeCount"
        FROM report_verification WHERE "reportId" = r.id
    ) totals
    CROSS JOIN LATERAL (
      SELECT count(*)::int AS "commentCount"
        FROM report_comment WHERE "reportId" = r.id
    ) comments
    CROSS JOIN LATERAL (
      SELECT (count(*) FILTER (WHERE verdict = 'DUNG' AND "createdAt" > now() - interval '6 hours'))::int AS "confirmRecent",
             (count(*) FILTER (WHERE verdict = 'SAI' AND "createdAt" > now() - interval '6 hours'))::int AS "disputeRecent"
        FROM report_verification WHERE "reportId" = r.id
    ) recent
    CROSS JOIN LATERAL (
      SELECT (count(*) FILTER (WHERE v.verdict = 'DUNG'))::int AS "authorPriorConfirm",
             (count(*) FILTER (WHERE v.verdict = 'SAI'))::int AS "authorPriorDispute"
        FROM report_verification v JOIN flood_report r2 ON r2.id = v."reportId"
       WHERE r2."userId" = r."userId" AND r2.id <> r.id
    ) author_history
    CROSS JOIN LATERAL (
      SELECT (count(*) FILTER (WHERE verdict = 'CONFIRM'))::int AS "onsiteConfirmCount",
             (count(*) FILTER (WHERE verdict = 'CLEARED'))::int AS "onsiteClearedCount"
        FROM onsite_confirmation WHERE "reportId" = r.id
    ) onsite
    LEFT JOIN report_verification mine ON mine."reportId" = r.id AND mine."userId" = $1`;

const canSee = (report, isAdmin = false) => isAdmin || !report.hidden || report.isOwner || report.myVerdict !== null;
// Sdt nguoi bao chi quan tri vien moi thay; nguoi thuong (ke ca tac gia)
// khong bao gio nhan duoc truong nay qua API.
const stripReporterPhone = (report, isAdmin = false) => {
  if (!isAdmin) {
    delete report.reporterPhone;
    // Phong thu sau (29/12/2026): authorId chi dung noi bo de kiem tra
    // quyen tac gia va loai tac gia khoi danh sach nhan canh bao khi
    // quan tri vien duyet bao cao, khong tra cho khach/thanh vien
    // thuong de khong lo dinh danh tai khoan cua nguoi bao.
    delete report.authorId;
  }
  return report;
};
const missing = () => new HttpError(404, "Không tìm thấy báo cáo này.");

export async function listReports(
  db,
  ai,
  userId,
  { limit, time, id, status = "ALL", severity = "all", includeDisputed = false, bbox = null },
  internalSecret = "",
  isAdmin = false,
) {
  // A2 (06/12/2026): includeDisputed chi co tac dung voi quan tri vien.
  // Nguoi thuong (ke ca khach an danh) gui ?includeDisputed=true cung bi
  // bo qua lang, khong tra 400, de API cong khai on dinh. Ca bo loc SQL
  // ben duoi va bo loc canSee sau do deu chay voi gia tri da cat nay.
  if (!isAdmin) includeDisputed = false;
  const params = [userId, time, id, limit + 1];
  const conditions = [`($2::timestamptz IS NULL OR (r."createdAt", r.id) < ($2, $3::text))`];

  if (!includeDisputed && !isAdmin) {
    // Filter hidden reports before pagination so cursor pages are never starved by disputed rows.
    conditions.push(`((totals."confirmCount" - totals."disputeCount") > -3 OR r."userId" = $1 OR mine.verdict IS NOT NULL)`);
  }
  if (!isAdmin) {
    // Hang doi duyet: nguoi thuong chi thay bao cao da duyet (ACTIVE) va
    // bao cao da rut nuoc (RESOLVED); bao cao cho duyet / bi tu choi khong
    // hien tren ban do hay danh sach cong khai. Quan tri vien thay tat ca.
    conditions.push(`r.status IN ('ACTIVE', 'RESOLVED')`);
  }
  if (status !== "ALL") {
    params.push(status);
    conditions.push(`r.status = $${params.length}`);
  }
  if (severity === "nhe") conditions.push(`r."waterLevelCm" < 15`);
  else if (severity === "vua") conditions.push(`r."waterLevelCm" BETWEEN 15 AND 30`);
  else if (severity === "nang") conditions.push(`r."waterLevelCm" > 30`);

  if (bbox) {
    params.push(bbox.minLat, bbox.maxLat, bbox.minLng, bbox.maxLng);
    const i = params.length - 3;
    conditions.push(`r.latitude BETWEEN $${i} AND $${i + 1} AND r.longitude BETWEEN $${i + 2} AND $${i + 3}`);
  }

  const { rows } = await db.query(
    selectReport + ` WHERE ${conditions.join(" AND ")} ORDER BY r."createdAt" DESC, r.id DESC LIMIT $4`,
    params,
  );
  const page = rows.slice(0, limit);
  const last = page.at(-1);
  const nextCursor = rows.length > limit
    ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
    : null;
  const scored = await withScores(ai, page, internalSecret, { allowFallback: true });
  const estimated = await attachDrainEstimates(db, scored);
  const visible = includeDisputed ? estimated : estimated.filter(report => canSee(report, isAdmin));
  return {
    reports: visible.map(report => stripReporterPhone(report, isAdmin)),
    nextCursor,
  };
}

export async function findReport(db, ai, userId, id, internalSecret = "", { includeDisputed = false, isAdmin = false, forCreator = false, allowHidden = false } = {}) {
  const { rows } = await db.query(selectReport + " WHERE r.id = $2", [userId, id]);
  if (!rows.length) throw missing();
  const [scored] = await withScores(ai, rows, internalSecret, { allowFallback: true });
  const [report] = await attachDrainEstimates(db, [scored]);
  // A2 (06/12/2026): giong listReports — includeDisputed tu query chi mo
  // bao an cho quan tri vien. Luong noi bo (vote/comment) truyen
  // allowHidden de doc bao an khi can, khong phu thuoc vao query.
  const showDisputed = (includeDisputed && isAdmin) || allowHidden;
  if (!showDisputed && !canSee(report, isAdmin)) throw missing();
  // Hang doi duyet: bao cao cho duyet / bi tu choi chi quan tri vien va
  // chinh tac gia (hoac nguoi vua tao bao cao do, ke ca an danh) moi xem
  // duoc tung bao cao; nguoi khac thay 404 nhu khi bao cao khong ton tai.
  const isOwner = report.authorId !== null && report.authorId === userId;
  if (!isAdmin && !forCreator && !isOwner && (report.status === "PENDING" || report.status === "REJECTED")) throw missing();
  return stripReporterPhone(report, isAdmin);
}

export async function createReport(db, ai, userId, data, ctx = {}, internalSecret = "") {
  const id = randomUUID();
  // Ten + sdt nguoi bao (tuy chon). Ten rong -> null; sdt rong -> null.
  // Sdt hop le thi luu dang chuan hoa (090...); sdt khong hop le thi bao
  // cao tu dong bi tu choi (REJECTED, ly do "Số điện thoại không hợp lệ")
  // nhung van luu NGUYEN VAN sdt nguoi dung da go (da trim) de quan tri
  // vien thay duoc ho da nhap sai cai gi; khong tra 400.
  const reporterName = typeof data.reporterName === "string" && data.reporterName.trim() !== ""
    ? data.reporterName.trim()
    : null;
  const rawPhone = typeof data.reporterPhone === "string" ? data.reporterPhone.trim() : "";
  let status = "PENDING";
  let rejectReason = null;
  let reporterPhone = null;
  if (rawPhone !== "") {
    if (isValidVietnamesePhone(rawPhone)) reporterPhone = normalizeVietnamesePhone(rawPhone);
    else {
      status = "REJECTED";
      rejectReason = "Số điện thoại không hợp lệ";
      reporterPhone = rawPhone;
    }
  }
  // Hang doi duyet: moi bao cao (an danh hay da dang nhap) deu vao trang
  // thai cho duyet (PENDING), chua hien cong khai. Chi khi quan tri vien
  // duyet (PENDING -> ACTIVE) thi bao cao moi len ban do. Ngoai le: sdt
  // khong hop le thi vao thang REJECTED (xem tren).
  // Bao nhanh (05/12/2026): dia chi tuy chon khi tao moi — thieu thi luu
  // "" (CHECK tren DB cho phep 0..300 ky tu, xem migration
  // quick_report_address.sql); giao dien hien toa do thay vi de trong.
  const address = typeof data.address === "string" ? data.address : "";
  await db.query(`INSERT INTO flood_report
    (id,"userId",latitude,longitude,address,"waterLevelCm","photoUrl",description,"reporterName","reporterPhone","rejectReason",status)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
    [id, userId, data.latitude, data.longitude, address, data.waterLevelCm, data.photoUrl ?? "", data.description ?? "",
     reporterName, reporterPhone, rejectReason, status]);
  if (data.photoData != null) await savePhoto(db, id, decodePhoto(data.photoData), data.waterLevelCm);
  // forCreator: nguoi vua gui (ke ca an danh, khong co userId de doi chieu)
  // phai thay lai bao cao minh vua tao de nhan xac nhan cho duyet.
  const created = await findReport(db, ai, userId, id, internalSecret, { forCreator: true });
  // Chua duyet thi khong bao cho nguoi theo doi khu vuc: thong bao + email
  // canh bao chi gui khi quan tri vien duyet (xem resolveReport).
  const alertRecipients = [];
  await recordAudit(db, {
    actorUserId: userId,
    action: "REPORT_CREATE",
    targetType: "flood_report",
    targetId: id,
    ctx,
    metadata: { waterLevelCm: data.waterLevelCm, hasPhoto: Boolean(data.photoData || data.photoUrl), status,
      hasReporterName: reporterName !== null, hasReporterPhone: reporterPhone !== null },
  });
  return { report: created, alertRecipients };
}

export async function changeReport(db, ai, userId, id, method, data, ctx = {}, internalSecret = "", isAdmin = false) {
  // Serialize votes and edits on the same report.
  const locked = await db.query('SELECT "userId" FROM flood_report WHERE id = $1 FOR UPDATE', [id]);
  if (!locked.rowCount) throw missing();
  if ((userId === null || locked.rows[0].userId !== userId) && !isAdmin) throw new HttpError(403, "Chỉ tác giả hoặc quản trị viên được sửa hoặc xoá báo cáo.");
  if (method === "DELETE") {
    await db.query("DELETE FROM flood_report WHERE id = $1", [id]);
    await recordAudit(db, {
      actorUserId: userId,
      action: "REPORT_DELETE",
      targetType: "flood_report",
      targetId: id,
      ctx,
      metadata: { byAdmin: isAdmin },
    });
    return;
  }
  const { photoData, ...fields } = data;
  if (photoData !== undefined || fields.photoUrl !== undefined) {
    const photo = photoData != null ? decodePhoto(photoData) : null;
    // Nhan anh theo muc nuoc moi neu co sua, khong thi giu nhan cu.
    await savePhoto(db, id, photo, fields.waterLevelCm ?? null);
    fields.photoUrl ??= "";
  }
  // Ten + sdt nguoi bao: ten rong -> null (xoa ten); sdt rong -> null
  // (xoa sdt); sdt khong hop le -> 400, khong nhu luc tao moi (luc tao
  // moi thi tu dong tu choi thay vi tra 400).
  if (fields.reporterName !== undefined) {
    const name = typeof fields.reporterName === "string" ? fields.reporterName.trim() : "";
    fields.reporterName = name === "" ? null : name;
  }
  if (fields.reporterPhone !== undefined) {
    const rawPhone = typeof fields.reporterPhone === "string" ? fields.reporterPhone.trim() : "";
    if (rawPhone === "") fields.reporterPhone = null;
    else if (!isValidVietnamesePhone(rawPhone)) throw new HttpError(400, "Số điện thoại không hợp lệ.");
    else fields.reporterPhone = normalizeVietnamesePhone(rawPhone);
  }
  // Column names come only from the strict schema in readBody.
  const changes = Object.entries(fields);
  const assignments = changes.map(([key], i) => `"${key}" = $${i + 2}`);
  assignments.push(`"updatedAt" = now()`);
  await db.query(`UPDATE flood_report SET ${assignments.join(", ")} WHERE id = $1`,
    [id, ...changes.map(([, value]) => value)]);
  const updated = await findReport(db, ai, userId, id, internalSecret, { isAdmin });
  await recordAudit(db, {
    actorUserId: userId,
    action: "REPORT_UPDATE",
    targetType: "flood_report",
    targetId: id,
    ctx,
    metadata: { fields: changes.map(([k]) => k), byAdmin: isAdmin },
  });
  return updated;
}

export async function resolveReport(db, ai, userId, id, nextStatus, ctx = {}, internalSecret = "", isAdmin = false) {
  const locked = await db.query(
    `SELECT r."userId", r.status,
            (SELECT count(*)::int FROM report_verification v WHERE v."reportId" = r.id AND v.verdict = 'DUNG') AS confirms
       FROM flood_report r WHERE r.id = $1 FOR UPDATE`,
    [id],
  );
  if (!locked.rowCount) throw missing();
  const row = locked.rows[0];
  const isAuthor = userId !== null && row.userId === userId;
  // Hang doi duyet: bao cao dang cho duyet chi quan tri vien moi duyet
  // (PENDING -> ACTIVE) hoac tu choi (PENDING -> REJECTED); chua duyet thi
  // khong danh dau rut nuoc duoc. Tu choi bao cao da hien cung chi admin.
  // A1 (06/12/2026): bao cao bi tu choi (REJECTED) doi xu y nhu PENDING —
  // tac gia tu mo lai thanh ACTIVE/RESOLVED la lo hong, chi admin moi doi
  // trang thai duoc (duyet lai REJECTED -> ACTIVE o AdminPanel).
  if (row.status === "PENDING" || row.status === "REJECTED") {
    if (!isAdmin) throw new HttpError(403, row.status === "REJECTED"
      ? "Báo cáo đã bị từ chối, chỉ quản trị viên mới đổi trạng thái được."
      : "Báo cáo đang chờ quản trị viên duyệt, chưa đổi trạng thái được.");
    if (nextStatus === "RESOLVED") throw new HttpError(400, row.status === "REJECTED"
      ? "Báo cáo đã bị từ chối: duyệt lại trước đã rồi mới đánh dấu rút nước."
      : "Báo cáo đang chờ duyệt: duyệt trước đã rồi mới đánh dấu rút nước.");
  } else if (nextStatus === "REJECTED") {
    if (!isAdmin) throw new HttpError(403, "Chỉ quản trị viên mới từ chối báo cáo.");
  } else if (!isAuthor && !isAdmin && row.confirms < 3) {
    throw new HttpError(403, "Chỉ tác giả, quản trị viên hoặc điểm đã được cộng đồng xác nhận cao mới đổi trạng thái rút nước.");
  }
  await db.query(
    `UPDATE flood_report
        SET status = $2,
            "rejectReason" = CASE WHEN $2 = 'ACTIVE' THEN NULL ELSE "rejectReason" END,
            "resolvedAt" = CASE WHEN $2 = 'RESOLVED' THEN now() ELSE NULL END,
            "updatedAt" = now()
      WHERE id = $1`,
    [id, nextStatus],
  );
  const report = await findReport(db, ai, userId, id, internalSecret, { isAdmin });
  // Duyet bao cao cho duyet: luc nay moi bao cho nguoi theo doi khu vuc
  // (ghi cung transaction; gui email do app.js lam sau khi commit).
  const alertRecipients = row.status === "PENDING" && nextStatus === "ACTIVE"
    ? await notifySubscribers(db, report)
    : [];
  await recordAudit(db, {
    actorUserId: userId,
    action: "REPORT_RESOLVE",
    targetType: "flood_report",
    targetId: id,
    ctx,
    metadata: { status: nextStatus, byAdmin: isAdmin },
  });
  return { report, alertRecipients };
}

export async function changeVote(db, ai, userId, id, method, verdict, ctx = {}, internalSecret = "") {
  const locked = await db.query('SELECT "userId", status FROM flood_report WHERE id = $1 FOR UPDATE', [id]);
  if (!locked.rowCount) throw missing();
  // Hang doi duyet: chi xac minh duoc bao cao da duyet; bao cao cho duyet
  // hoac bi tu choi thi chua/khong xac minh duoc.
  if (locked.rows[0].status === "PENDING") throw new HttpError(403, "Báo cáo đang chờ duyệt, chưa xác minh được.");
  if (locked.rows[0].status === "REJECTED") throw new HttpError(403, "Báo cáo này đã bị từ chối nên không xác minh được.");
  if (locked.rows[0].userId === userId) throw new HttpError(403, "Bạn không thể tự xác minh báo cáo của mình.");
  if (method === "POST") {
    // Allow new voters to cast a vote on disputed/hidden reports so false-dispute deadlocks can recover.
    const before = await findReport(db, ai, userId, id, internalSecret, { allowHidden: true });
    if (before.myVerdict) throw new HttpError(409, "Bạn đã xác minh báo cáo này.");
    await db.query('INSERT INTO report_verification ("reportId","userId",verdict) VALUES ($1,$2,$3)', [id, userId, verdict]);
  } else {
    const result = method === "PATCH"
      ? await db.query('UPDATE report_verification SET verdict = $3 WHERE "reportId" = $1 AND "userId" = $2', [id, userId, verdict])
      : await db.query('DELETE FROM report_verification WHERE "reportId" = $1 AND "userId" = $2', [id, userId]);
    if (!result.rowCount) throw new HttpError(404, "Không tìm thấy xác minh của bạn.");
  }
  const { rows } = await db.query(selectReport + " WHERE r.id = $2", [userId, id]);
  const [scored] = await withScores(ai, rows, internalSecret, { allowFallback: true });
  const [report] = await attachDrainEstimates(db, [scored]);
  // Nguoi xac minh khong bao gio can thay sdt nguoi bao.
  stripReporterPhone(report, false);
  const action = method === "POST" ? "VOTE_CAST" : method === "PATCH" ? "VOTE_CHANGE" : "VOTE_RETRACT";
  await recordAudit(db, {
    actorUserId: userId,
    action,
    targetType: "report_verification",
    targetId: id,
    ctx,
    metadata: { verdict: verdict ?? null },
  });
  return report;
}

export async function createOnsiteConfirm(db, ai, reportId, data, ctx = {}, internalSecret = "") {
  const locked = await db.query(
    'SELECT latitude, longitude, status FROM flood_report WHERE id = $1 FOR UPDATE',
    [reportId],
  );
  if (!locked.rowCount) throw missing();
  const row = locked.rows[0];
  // Giong vote DUNG/SAI: chi xac nhan duoc bao cao da duyet; bao cao cho
  // duyet hoac bi tu choi thi chua/khong xac nhan duoc.
  if (row.status === "PENDING") throw new HttpError(403, "Báo cáo đang chờ duyệt, chưa xác nhận tại chỗ được.");
  if (row.status === "REJECTED") throw new HttpError(403, "Báo cáo này đã bị từ chối nên không xác nhận tại chỗ được.");
  // Kiem tra khoang cach phia server — client chi dung de hien nut an/hien
  // truoc, server moi la noi quyet dinh (khong tin toa do gui len mot cach mu).
  const distanceM = haversineM(data.latitude, data.longitude, row.latitude, row.longitude);
  if (distanceM > ONSITE_RADIUS_M) {
    throw new HttpError(400, "Bạn cần đứng gần điểm ngập mới xác nhận được.");
  }
  // An danh theo IP: chi luu hash SHA-256 cua IP + verdict, 1 IP chi
  // xac nhan 1 lan cho moi loai tren moi bao cao. Toa do trong request
  // chi dung 1 lan o tren de tinh khoang cach (<= 200 m) roi bo, KHONG
  // luu vao DB (A4 06/12/2026: bo 2 cot latitude/longitude khoi bang
  // onsite_confirmation, xem migration
  // frontend/prisma/migrations/onsite_confirmation_drop_coordinates.sql).
  const ipHash = hashClientIp(ctx.ipAddress ?? "unknown");
  const inserted = await db.query(
    `INSERT INTO onsite_confirmation (id, "reportId", "ipHash", verdict)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT ("reportId", "ipHash", verdict) DO NOTHING`,
    [randomUUID(), reportId, ipHash, data.verdict],
  );
  if (!inserted.rowCount) throw new HttpError(409, "Bạn đã xác nhận điểm này rồi.");
  // Tin hieu rut nuoc: tu 2 dia chi IP khac nhau tro len bao "da rut" trong
  // 24 gio thi tu dong danh dau RESOLVED (kieu luat ">= 3 DUNG thi duoc
  // doi trang thai" cua resolveReport, nhung nang hon vi co GPS chung minh).
  let autoResolved = false;
  if (data.verdict === "CLEARED" && row.status === "ACTIVE") {
    const cleared = await db.query(
      `SELECT count(DISTINCT "ipHash")::int AS n FROM onsite_confirmation
        WHERE "reportId" = $1 AND verdict = 'CLEARED' AND "createdAt" > now() - interval '24 hours'`,
      [reportId],
    );
    if (cleared.rows[0].n >= 2) {
      await db.query(
        `UPDATE flood_report SET status = 'RESOLVED', "resolvedAt" = now(), "updatedAt" = now() WHERE id = $1`,
        [reportId],
      );
      autoResolved = true;
    }
  }
  const { rows } = await db.query(selectReport + " WHERE r.id = $2", [null, reportId]);
  const [scored] = await withScores(ai, rows, internalSecret, { allowFallback: true });
  const [report] = await attachDrainEstimates(db, [scored]);
  stripReporterPhone(report, false);
  await recordAudit(db, {
    actorUserId: null,
    action: "ONSITE_CONFIRM",
    targetType: "onsite_confirmation",
    targetId: reportId,
    ctx,
    metadata: { verdict: data.verdict, distanceM: Math.round(distanceM), autoResolved },
  });
  return report;
}

export async function listComments(db, ai, userId, reportId, internalSecret = "") {
  await findReport(db, ai, userId, reportId, internalSecret, { allowHidden: true });
  const { rows } = await db.query(
    `SELECT c.id, c."reportId", c.content, c."createdAt",
            u.name AS "authorName", c."userId" = $1 AS "isOwner"
       FROM report_comment c
       JOIN "user" u ON u.id = c."userId"
      WHERE c."reportId" = $2
      ORDER BY c."createdAt" DESC
      LIMIT 50`,
    [userId, reportId],
  );
  return rows;
}

export async function createComment(db, ai, userId, reportId, content, ctx = {}, internalSecret = "") {
  await findReport(db, ai, userId, reportId, internalSecret, { allowHidden: true });
  const commentId = randomUUID();
  await db.query(
    'INSERT INTO report_comment (id, "reportId", "userId", content) VALUES ($1, $2, $3, $4)',
    [commentId, reportId, userId, content],
  );
  const { rows } = await db.query(
    `SELECT c.id, c."reportId", c.content, c."createdAt",
            u.name AS "authorName", c."userId" = $1 AS "isOwner"
       FROM report_comment c
       JOIN "user" u ON u.id = c."userId"
      WHERE c.id = $2`,
    [userId, commentId],
  );
  await recordAudit(db, {
    actorUserId: userId,
    action: "COMMENT_CREATE",
    targetType: "report_comment",
    targetId: commentId,
    ctx,
    metadata: { reportId },
  });
  return rows[0];
}

export async function deleteComment(db, userId, reportId, commentId, ctx = {}, isAdmin = false) {
  const locked = await db.query(
    'SELECT "userId" FROM report_comment WHERE id = $1 AND "reportId" = $2 FOR UPDATE',
    [commentId, reportId],
  );
  if (!locked.rowCount) throw new HttpError(404, "Không tìm thấy bình luận này.");
  if (locked.rows[0].userId !== userId && !isAdmin) throw new HttpError(403, "Chỉ tác giả hoặc quản trị viên được xóa bình luận này.");
  await db.query("DELETE FROM report_comment WHERE id = $1", [commentId]);
  await recordAudit(db, {
    actorUserId: userId,
    action: "COMMENT_DELETE",
    targetType: "report_comment",
    targetId: commentId,
    ctx,
    metadata: { reportId, byAdmin: isAdmin },
  });
}

export async function getReportInsights(db, aiUrl, userId, internalSecret = "") {
  const { rows } = await db.query(selectReport + ' ORDER BY r."createdAt" DESC LIMIT 500', [userId]);
  // Thong ke chi tinh bao cao da duyet (ACTIVE) va da rut nuoc (RESOLVED);
  // bao cao cho duyet / bi tu choi khong dem vao so lieu.
  return fetchAiInsights(aiUrl, rows.filter(r => r.status === "ACTIVE" || r.status === "RESOLVED"), internalSecret);
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const value = await work(client);
    await client.query("COMMIT");
    return value;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (rollbackError) { releaseError = rollbackError; }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
