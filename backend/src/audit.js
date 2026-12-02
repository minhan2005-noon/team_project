/* Nhat ky cho trang quan tri: quan tri vien xem TOAN BO su kien (khong loc
   theo nguoi goi); tai khoan thuong chi xem su kien cua chinh minh. */
export async function listAuditAndSecurity(db, userId, rateLimiter, isAdmin = false) {
  const actorFilter = isAdmin ? "" : `WHERE "actorUserId" = $1`;
  const actorParams = isAdmin ? [] : [userId];
  const [{ rows: logs }, { rows: summaryRows }, { rows: triggerRows }] = await Promise.all([
    db.query(
      `SELECT id, action, "targetType", "targetId", "ipAddress", "requestId", status, metadata, "createdAt"
         FROM audit_log
        ${actorFilter}
        ORDER BY "createdAt" DESC
        LIMIT 40`,
      actorParams,
    ),
    db.query(
      `SELECT
         count(*)::int AS "totalEvents",
         (count(*) FILTER (WHERE status = 'BLOCKED'))::int AS "blockedEvents",
         (count(*) FILTER (WHERE "createdAt" > now() - interval '24 hours'))::int AS "eventsLast24h"
         FROM audit_log
        ${actorFilter}`,
      actorParams,
    ),
    // Do not claim an append-only audit trail: check the real trigger that
    // blocks UPDATE/DELETE on audit_log (database/security_audit.sql).
    db.query(
      `SELECT EXISTS (
         SELECT 1 FROM pg_trigger
          WHERE tgname = 'audit_log_immutable_trg' AND tgenabled = 'O'
            AND tgrelid = 'audit_log'::regclass AND NOT tgisinternal
       ) AS enabled`,
    ).catch(() => ({ rows: [{ enabled: false }] })),
  ]);

  return {
    logs,
    summary: summaryRows[0] ?? { totalEvents: 0, blockedEvents: 0, eventsLast24h: 0 },
    securityControls: {
      ssrfProtection: true,
      polyglotPhotoCheck: true,
      rowLevelLocking: true,
      immutableAuditTrail: Boolean(triggerRows[0]?.enabled),
      rateLimits: rateLimiter ? rateLimiter.policySummary() : {},
    },
  };
}
