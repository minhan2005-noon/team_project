import { randomUUID } from "node:crypto";
import { HttpError } from "./validation.js";
import { fetchAiInsights, withScores } from "./services.js";
import { decodePhoto, savePhoto } from "./photos.js";
import { recordAudit } from "./security.js";

const selectReport = `
  SELECT r.id, r.latitude, r.longitude, r.address, r."waterLevelCm",
         CASE WHEN p."reportId" IS NULL THEN ''
              ELSE '/api/reports/' || r.id || '/photo' END AS "photoUrl",
         EXISTS (SELECT 1 FROM report_photo other
                  WHERE other.hash = p.hash AND other."reportId" <> r.id) AS "duplicatePhoto",
         r.description, r.status, r."resolvedAt", r."updatedAt", r."createdAt",
         u.name AS "authorName", r."userId" = $1 AS "isOwner",
         totals."confirmCount", totals."disputeCount", mine.verdict AS "myVerdict",
         recent."confirmRecent", recent."disputeRecent",
         author_history."authorPriorConfirm", author_history."authorPriorDispute",
         comments."commentCount"
    FROM flood_report r
    JOIN "user" u ON u.id = r."userId"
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
    LEFT JOIN report_verification mine ON mine."reportId" = r.id AND mine."userId" = $1`;

const canSee = (report, isAdmin = false) => isAdmin || !report.hidden || report.isOwner || report.myVerdict !== null;
const missing = () => new HttpError(404, "Không tìm thấy báo cáo này.");

function maySetStatus(report, status, isAdmin = false) {
  return isAdmin || report.isOwner || (status === "RESOLVED" && report.myVerdict === "DUNG" && report.confirmCount >= 3);
}

async function scoreReports(ai, rows, internalSecret, isAdmin = false) {
  const reports = await withScores(ai, rows, internalSecret, { allowFallback: true });
  return reports.map(report => ({
    id: report.id,
    latitude: report.latitude,
    longitude: report.longitude,
    address: report.address,
    waterLevelCm: report.waterLevelCm,
    photoUrl: /^[A-Za-z0-9_-]{1,128}$/.test(report.id) && report.photoUrl === `/api/reports/${report.id}/photo`
      ? report.photoUrl
      : "",
    duplicatePhoto: report.duplicatePhoto,
    description: report.description,
    status: report.status,
    resolvedAt: report.resolvedAt,
    updatedAt: report.updatedAt,
    createdAt: report.createdAt,
    authorName: report.authorName,
    isOwner: report.isOwner,
    confirmCount: report.confirmCount,
    disputeCount: report.disputeCount,
    myVerdict: report.myVerdict,
    commentCount: report.commentCount,
    trustScore: report.trustScore,
    hidden: report.hidden,
    confidenceLevel: report.confidenceLevel,
    riskFlags: report.riskFlags,
    aiReason: report.aiReason,
    nearbyCount: report.nearbyCount,
    authorReputation: report.authorReputation,
    aiFallback: report.aiFallback,
    canResolve: report.status === "ACTIVE" && maySetStatus(report, "RESOLVED", isAdmin),
    canReopen: report.status === "RESOLVED" && maySetStatus(report, "ACTIVE", isAdmin),
  }));
}

export async function listReports(
  db,
  ai,
  userId,
  { limit, time, id, status = "ALL", severity = "all", includeDisputed = false, bbox = null },
  internalSecret = "",
  isAdmin = false,
) {
  const params = [userId, time, id, limit + 1];
  const conditions = [`($2::timestamptz IS NULL OR (r."createdAt", r.id) < ($2, $3::text))`];

  if (!includeDisputed && !isAdmin) {
    // Filter hidden reports before pagination so cursor pages are never starved by disputed rows.
    conditions.push(`((totals."confirmCount" - totals."disputeCount") > -3 OR r."userId" = $1 OR mine.verdict IS NOT NULL)`);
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
  const scored = await scoreReports(ai, page, internalSecret, isAdmin);
  return {
    reports: includeDisputed ? scored : scored.filter(report => canSee(report, isAdmin)),
    nextCursor,
  };
}

export async function findReport(db, ai, userId, id, internalSecret = "", { includeDisputed = false, isAdmin = false } = {}) {
  const { rows } = await db.query(selectReport + " WHERE r.id = $2", [userId, id]);
  if (!rows.length) throw missing();
  const [report] = await scoreReports(ai, rows, internalSecret, isAdmin);
  if (!includeDisputed && !canSee(report, isAdmin)) throw missing();
  return report;
}

export async function createReport(db, ai, userId, data, ctx = {}, internalSecret = "", isAdmin = false) {
  const id = randomUUID();
  await db.query(`INSERT INTO flood_report
    (id,"userId",latitude,longitude,address,"waterLevelCm","photoUrl",description)
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [id, userId, data.latitude, data.longitude, data.address, data.waterLevelCm, data.photoUrl ?? "", data.description ?? ""]);
  if (data.photoData != null) await savePhoto(db, id, await decodePhoto(data.photoData));
  const created = await findReport(db, ai, userId, id, internalSecret, { isAdmin });
  await recordAudit(db, {
    actorUserId: userId,
    action: "REPORT_CREATE",
    targetType: "flood_report",
    targetId: id,
    ctx,
    metadata: { waterLevelCm: data.waterLevelCm, hasPhoto: Boolean(data.photoData || data.photoUrl) },
  }, { required: true });
  return created;
}

export async function changeReport(db, ai, userId, id, method, data, ctx = {}, internalSecret = "", isAdmin = false) {
  // Serialize votes and edits on the same report.
  const locked = await db.query('SELECT "userId" FROM flood_report WHERE id = $1 FOR UPDATE', [id]);
  if (!locked.rowCount) throw missing();
  if (locked.rows[0].userId !== userId && !isAdmin) throw new HttpError(403, "Chỉ tác giả hoặc quản trị viên được sửa hoặc xoá báo cáo.");
  if (method === "DELETE") {
    await db.query("DELETE FROM flood_report WHERE id = $1", [id]);
    await recordAudit(db, {
      actorUserId: userId,
      action: "REPORT_DELETE",
      targetType: "flood_report",
      targetId: id,
      ctx,
      metadata: { byAdmin: isAdmin },
    }, { required: true });
    return;
  }
  const { photoData, ...fields } = data;
  if (photoData !== undefined || fields.photoUrl !== undefined) {
    const photo = photoData != null ? await decodePhoto(photoData) : null;
    await savePhoto(db, id, photo);
    fields.photoUrl ??= "";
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
  }, { required: true });
  return updated;
}

export async function resolveReport(db, ai, userId, id, nextStatus, ctx = {}, internalSecret = "", isAdmin = false) {
  const locked = await db.query(
    'SELECT status, "userId" = $2 AS "isOwner" FROM flood_report WHERE id = $1 FOR UPDATE',
    [id, userId],
  );
  if (!locked.rowCount) throw missing();
  const state = locked.rows[0];
  if (!state.isOwner && !isAdmin && nextStatus === "RESOLVED") {
    // Read votes after taking the same report lock used by vote changes.
    const { rows: [votes] } = await db.query(
      `SELECT count(*)::int AS "confirmCount",
              CASE WHEN bool_or("userId" = $2) THEN 'DUNG' END AS "myVerdict"
         FROM report_verification WHERE "reportId" = $1 AND verdict = 'DUNG'`,
      [id, userId],
    );
    Object.assign(state, votes);
  }
  if (!maySetStatus(state, nextStatus, isAdmin)) {
    throw new HttpError(403, nextStatus === "ACTIVE"
      ? "Chỉ tác giả hoặc quản trị viên được mở lại cảnh báo ngập."
      : "Chỉ tác giả, quản trị viên hoặc người đã xác nhận đúng trên báo cáo có ít nhất 3 lượt xác nhận đúng mới được đánh dấu đã rút nước.");
  }
  if (state.status === nextStatus) return findReport(db, ai, userId, id, internalSecret, { isAdmin });

  await db.query(
    `UPDATE flood_report
        SET status = $2,
            "resolvedAt" = CASE WHEN $2 = 'RESOLVED' THEN statement_timestamp() ELSE NULL END,
            "updatedAt" = statement_timestamp()
      WHERE id = $1`,
    [id, nextStatus],
  );
  const report = await findReport(db, ai, userId, id, internalSecret, { isAdmin });
  await recordAudit(db, {
    actorUserId: userId,
    action: "REPORT_RESOLVE",
    targetType: "flood_report",
    targetId: id,
    ctx,
    metadata: { previousStatus: state.status, status: nextStatus, byAdmin: isAdmin },
  }, { required: true });
  return report;
}

export async function changeVote(db, ai, userId, id, method, verdict, ctx = {}, internalSecret = "", isAdmin = false) {
  const locked = await db.query('SELECT "userId" FROM flood_report WHERE id = $1 FOR UPDATE', [id]);
  if (!locked.rowCount) throw missing();
  if (locked.rows[0].userId === userId) throw new HttpError(403, "Bạn không thể tự xác minh báo cáo của mình.");
  if (method === "POST") {
    // Allow new voters to cast a vote on disputed/hidden reports so false-dispute deadlocks can recover.
    const before = await findReport(db, ai, userId, id, internalSecret, { includeDisputed: true });
    if (before.myVerdict) throw new HttpError(409, "Bạn đã xác minh báo cáo này.");
    await db.query('INSERT INTO report_verification ("reportId","userId",verdict) VALUES ($1,$2,$3)', [id, userId, verdict]);
  } else {
    const result = method === "PATCH"
      ? await db.query('UPDATE report_verification SET verdict = $3 WHERE "reportId" = $1 AND "userId" = $2', [id, userId, verdict])
      : await db.query('DELETE FROM report_verification WHERE "reportId" = $1 AND "userId" = $2', [id, userId]);
    if (!result.rowCount) throw new HttpError(404, "Không tìm thấy xác minh của bạn.");
  }
  const { rows } = await db.query(selectReport + " WHERE r.id = $2", [userId, id]);
  const [report] = await scoreReports(ai, rows, internalSecret, isAdmin);
  const action = method === "POST" ? "VOTE_CAST" : method === "PATCH" ? "VOTE_CHANGE" : "VOTE_RETRACT";
  await recordAudit(db, {
    actorUserId: userId,
    action,
    targetType: "report_verification",
    targetId: id,
    ctx,
    metadata: { verdict: verdict ?? null },
  }, { required: true });
  return report;
}

const selectComment = `
  SELECT c.id, c."reportId", c.content, c."createdAt",
         u.name AS "authorName", c."userId" = $1 AS "isOwner"
    FROM report_comment c
    JOIN "user" u ON u.id = c."userId"`;

async function readComment(db, userId, commentId) {
  const { rows } = await db.query(selectComment + " WHERE c.id = $2", [userId, commentId]);
  return rows[0];
}

export async function listComments(db, ai, userId, reportId, { limit, time, id }, internalSecret = "") {
  await findReport(db, ai, userId, reportId, internalSecret, { includeDisputed: true });
  const { rows } = await db.query(
    selectComment + ` WHERE c."reportId" = $2
      AND ($3::timestamptz IS NULL OR (c."createdAt", c.id) < ($3, $4::text))
      ORDER BY c."createdAt" DESC, c.id DESC
      LIMIT $5`,
    [userId, reportId, time, id, limit + 1],
  );
  const comments = rows.slice(0, limit);
  const last = comments.at(-1);
  const nextCursor = rows.length > limit
    ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
    : null;
  return { comments, nextCursor };
}

export async function createComment(db, ai, userId, reportId, content, ctx = {}, internalSecret = "") {
  await findReport(db, ai, userId, reportId, internalSecret, { includeDisputed: true });
  const commentId = randomUUID();
  await db.query(
    'INSERT INTO report_comment (id, "reportId", "userId", content) VALUES ($1, $2, $3, $4)',
    [commentId, reportId, userId, content],
  );
  await recordAudit(db, {
    actorUserId: userId,
    action: "COMMENT_CREATE",
    targetType: "report_comment",
    targetId: commentId,
    ctx,
    metadata: { reportId },
  }, { required: true });
  return readComment(db, userId, commentId);
}

export async function changeComment(db, userId, reportId, commentId, method, content, ctx = {}, isAdmin = false) {
  const locked = await db.query(
    'SELECT "userId", content FROM report_comment WHERE id = $1 AND "reportId" = $2 FOR UPDATE',
    [commentId, reportId],
  );
  if (!locked.rowCount) throw new HttpError(404, "Không tìm thấy bình luận này.");
  const editing = method === "PATCH";
  const current = locked.rows[0];
  if (current.userId !== userId && (editing || !isAdmin)) {
    throw new HttpError(403, editing ? "Chỉ tác giả được sửa bình luận này." : "Chỉ tác giả hoặc quản trị viên được xóa bình luận này.");
  }
  if (editing && current.content === content) return readComment(db, userId, commentId);
  if (editing) {
    await db.query("UPDATE report_comment SET content = $2 WHERE id = $1", [commentId, content]);
  } else {
    await db.query("DELETE FROM report_comment WHERE id = $1", [commentId]);
  }
  await recordAudit(db, {
    actorUserId: userId,
    action: editing ? "COMMENT_UPDATE" : "COMMENT_DELETE",
    targetType: "report_comment",
    targetId: commentId,
    ctx,
    metadata: { reportId, byAdmin: isAdmin },
  }, { required: true });
  if (editing) return readComment(db, userId, commentId);
}

export async function getReportInsights(db, aiUrl, userId, internalSecret = "") {
  const { rows } = await db.query(selectReport + ' ORDER BY r."createdAt" DESC LIMIT 500', [userId]);
  return fetchAiInsights(aiUrl, rows, internalSecret);
}

export async function transaction(pool, work) {
  const client = await pool.connect();
  let releaseError;
  try {
    await client.query("BEGIN");
    const value = await work(client);
    const result = await client.query("COMMIT");
    if (result.command !== "COMMIT") throw new Error("Database transaction did not commit");
    return value;
  } catch (error) {
    try { await client.query("ROLLBACK"); } catch (rollbackError) { releaseError = rollbackError; }
    throw error;
  } finally {
    client.release(releaseError);
  }
}
