import { randomUUID } from "node:crypto";
import { HttpError } from "./validation.js";
import { recordAudit } from "./security.js";

// Canh bao ngap moi gan vi tri theo doi (muc 6) va export phuc vu train lai (muc 1).

export async function createSubscription(db, userId, data, ctx = {}) {
  const id = randomUUID();
  const { rows } = await db.query(
    `INSERT INTO alert_subscriptions (id, "userId", latitude, longitude, "radiusM")
     VALUES ($1, $2, $3, $4, $5)
     RETURNING id, "userId", latitude, longitude, "radiusM", "createdAt"`,
    [id, userId, data.latitude, data.longitude, data.radiusM],
  );
  await recordAudit(db, {
    actorUserId: userId,
    action: "ALERT_SUBSCRIPTION_CREATE",
    targetType: "alert_subscription",
    targetId: id,
    ctx,
    metadata: { radiusM: data.radiusM },
  });
  return rows[0];
}

export async function listSubscriptions(db, userId) {
  const { rows } = await db.query(
    `SELECT id, "userId", latitude, longitude, "radiusM", "createdAt"
       FROM alert_subscriptions
      WHERE "userId" = $1
      ORDER BY "createdAt" DESC, id DESC`,
    [userId],
  );
  return rows;
}

export async function deleteSubscription(db, userId, id, ctx = {}) {
  const locked = await db.query(
    'SELECT "userId" FROM alert_subscriptions WHERE id = $1 FOR UPDATE',
    [id],
  );
  if (!locked.rowCount) throw new HttpError(404, "Khong tim thay dang ky theo doi nay.");
  if (locked.rows[0].userId !== userId) {
    throw new HttpError(403, "Chi chu so huu duoc xoa dang ky theo doi nay.");
  }
  await db.query("DELETE FROM alert_subscriptions WHERE id = $1", [id]);
  await recordAudit(db, {
    actorUserId: userId,
    action: "ALERT_SUBSCRIPTION_DELETE",
    targetType: "alert_subscription",
    targetId: id,
    ctx,
  });
}

export async function listAlerts(db, userId, limit = 100) {
  const { rows } = await db.query(
    `SELECT n.id, n."reportId", n."createdAt", n."readAt",
            (n."readAt" IS NOT NULL) AS read,
            r.address, r."waterLevelCm", r.latitude, r.longitude,
            r."createdAt" AS "reportCreatedAt"
       FROM alert_notifications n
       JOIN flood_report r ON r.id = n."reportId"
      WHERE n."userId" = $1
      ORDER BY n."createdAt" DESC, n.id DESC
      LIMIT $2`,
    [userId, limit],
  );
  return rows.map(row => ({
    id: row.id,
    reportId: row.reportId,
    createdAt: row.createdAt,
    readAt: row.readAt,
    read: row.read,
    report: {
      id: row.reportId,
      address: row.address,
      waterLevelCm: row.waterLevelCm,
      latitude: row.latitude,
      longitude: row.longitude,
      createdAt: row.reportCreatedAt,
    },
  }));
}

export async function markAlertRead(db, userId, id) {
  const locked = await db.query(
    'SELECT "userId" FROM alert_notifications WHERE id = $1 FOR UPDATE',
    [id],
  );
  if (!locked.rowCount) throw new HttpError(404, "Khong tim thay thong bao nay.");
  if (locked.rows[0].userId !== userId) {
    throw new HttpError(403, "Chi chu so huu duoc danh dau thong bao nay.");
  }
  const { rows } = await db.query(
    `UPDATE alert_notifications SET "readAt" = now() WHERE id = $1
     RETURNING id, "reportId", "createdAt", "readAt"`,
    [id],
  );
  const [alert] = rows;
  return { ...alert, read: true };
}

// Tim cac dang ky ma hinh tron (latitude/longitude/radiusM) chua diem bao cao moi,
// tao mot thong bao cho moi nguoi (khong bao tac gia ve chinh bao cao cua ho).
// A3 (06/12/2026): tac gia an danh co authorId NULL; `s."userId" <> NULL`
// luon tra NULL nen khong subscriber nao duoc bao. Dung
// `($1::text IS NULL OR s."userId" <> $1)` de bao an danh toi duoc moi
// subscriber trong ban kinh, tac gia dang nhap van khong tu bao minh.
// (Can `::text`: neu khong Postgres bao 42P08 "could not determine data
// type of parameter $1" vi `IS NULL` khong suy duoc kieu.)
// Chi ghi DB o day; gui email do app.js lam sau khi transaction commit.
export async function notifySubscribers(db, report) {
  const { rows: matches } = await db.query(
    `SELECT s."userId", u.email
       FROM alert_subscriptions s
       JOIN "user" u ON u.id = s."userId"
      WHERE ($1::text IS NULL OR s."userId" <> $1)
        AND 6371000 * 2 * asin(LEAST(1, sqrt(
              power(sin(radians($2 - s.latitude) / 2), 2)
              + cos(radians(s.latitude)) * cos(radians($2))
              * power(sin(radians($3 - s.longitude) / 2), 2)
            ))) <= s."radiusM"`,
    [report.authorId, report.latitude, report.longitude],
  );
  const recipients = [...new Map(matches.map(m => [m.userId, m])).values()];
  const notified = [];
  for (const recipient of recipients) {
    const { rows } = await db.query(
      `INSERT INTO alert_notifications (id, "userId", "reportId") VALUES ($1, $2, $3)
       ON CONFLICT ("userId", "reportId") DO NOTHING RETURNING id`,
      [randomUUID(), recipient.userId, report.id],
    );
    if (rows.length) notified.push({ userId: recipient.userId, email: recipient.email });
  }
  return notified;
}

// Export cho pipeline train lai cua W1 (muc 1). Dung dung dinh dang yeu cau,
// khong them/bot truong cap cao. Truong hidden tinh theo luat phia DB
// (so phieu SAI tru DUNG >= 3) vi khong co cot hidden trong flood_report;
// day khong phai diem cua dich vu AI. photoId chinh la reportId vi anh
// khoa chinh theo bao cao trong bang report_photo.
export async function exportVotes(db) {
  const [{ rows: reports }, { rows: votes }, { rows: labels }] = await Promise.all([
    db.query(
      `SELECT r.id, r.latitude, r.longitude, r."waterLevelCm", r."createdAt",
              ((SELECT count(*) FILTER (WHERE v.verdict = 'SAI')
                  FROM report_verification v WHERE v."reportId" = r.id)
               - (SELECT count(*) FILTER (WHERE v.verdict = 'DUNG')
                  FROM report_verification v WHERE v."reportId" = r.id)) >= 3 AS hidden
         FROM flood_report r
        ORDER BY r."createdAt" DESC, r.id DESC`,
    ),
    db.query(
      `SELECT "reportId", "userId", verdict, "createdAt"
         FROM report_verification
        ORDER BY "createdAt" DESC, "reportId" DESC, "userId" DESC`,
    ),
    db.query(
      `SELECT "reportId", "reportId" AS "photoId", "reportedWaterLevelCm", "createdAt"
         FROM report_photo
        WHERE "reportedWaterLevelCm" IS NOT NULL
        ORDER BY "createdAt" DESC, "reportId" DESC`,
    ),
  ]);
  return { exportedAt: new Date().toISOString(), reports, votes, labels };
}
