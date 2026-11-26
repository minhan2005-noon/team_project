export async function listAuditAndSecurity(db, userId, rateLimiter, { limit, time, id, status, action, from, to }) {
  const [{ rows }, { rows: summaryRows }, { rows: triggerRows }] = await Promise.all([
    db.query(
      `SELECT id, action, "targetType", "targetId", "ipAddress", "requestId", status, metadata, "createdAt"
         FROM audit_log
        WHERE "actorUserId" = $1
          AND ($2::timestamptz IS NULL OR ("createdAt", id) < ($2, $3::text))
          AND ($4::text IS NULL OR status = $4)
          AND ($5::text IS NULL OR action = $5)
          AND ($6::date IS NULL OR "createdAt" >= ($6::date::timestamp AT TIME ZONE 'UTC'))
          AND ($7::date IS NULL OR "createdAt" < (($7::date + 1)::timestamp AT TIME ZONE 'UTC'))
        ORDER BY "createdAt" DESC, id DESC
        LIMIT $8`,
      [userId, time, id, status, action, from, to, limit + 1],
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
    // Do not claim an append-only audit trail: check the real trigger that
    // blocks UPDATE/DELETE on audit_log (database/security_audit.sql).
    db.query(
      `SELECT EXISTS (
         SELECT 1 FROM pg_trigger
          WHERE tgrelid = 'audit_log'::regclass
            AND tgname = 'audit_log_immutable_trg' AND tgenabled IN ('O', 'A') AND NOT tgisinternal
       ) AS enabled`,
    ).catch(() => ({ rows: [{ enabled: false }] })),
  ]);

  const logs = rows.slice(0, limit);
  const last = logs.at(-1);
  const nextCursor = rows.length > limit
    ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString("base64url")
    : null;
  return {
    logs,
    nextCursor,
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
