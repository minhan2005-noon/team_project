export async function listAuditAndSecurity(db, userId, rateLimiter) {
  const [{ rows: logs }, { rows: summaryRows }] = await Promise.all([
    db.query(
      `SELECT id, action, "targetType", "targetId", "ipAddress", "requestId", status, metadata, "createdAt"
         FROM audit_log
        WHERE "actorUserId" = $1
        ORDER BY "createdAt" DESC
        LIMIT 40`,
      [userId],
    ),
    db.query(
      `SELECT
         count(*)::int AS "totalEvents",
         (count(*) FILTER (WHERE status = 'BLOCKED'))::int AS "blockedEvents",
         (count(*) FILTER (WHERE "createdAt" > now() - interval '24 hours'))::int AS "eventsLast24h"
         FROM audit_log
        WHERE "actorUserId" = $1`,
      [userId],
    ),
  ]);

  return {
    logs,
    summary: summaryRows[0] ?? { totalEvents: 0, blockedEvents: 0, eventsLast24h: 0 },
    securityControls: {
      ssrfProtection: true,
      polyglotPhotoCheck: true,
      rowLevelLocking: true,
      immutableAuditTrail: true,
      rateLimits: rateLimiter ? rateLimiter.policySummary() : {},
    },
  };
}
