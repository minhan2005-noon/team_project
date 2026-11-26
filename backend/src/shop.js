import { randomBytes, randomUUID } from "node:crypto";
import { HttpError } from "./validation.js";
import { recordAudit } from "./security.js";

export async function expireStaleReservations(db) {
  // Use SKIP LOCKED and deterministic ordering on restock to prevent cross-product deadlocks.
  await db.query(`
    WITH stale AS (
      SELECT id
        FROM shop_reservation
       WHERE status = 'ACTIVE' AND "expiresAt" <= now()
       ORDER BY "productId", id
       FOR UPDATE SKIP LOCKED
    ),
    expired AS (
      UPDATE shop_reservation r
         SET status = 'EXPIRED', "updatedAt" = now()
        FROM stale s
       WHERE r.id = s.id
       RETURNING r."productId", r.quantity
    ),
    restock AS (
      SELECT "productId", SUM(quantity)::int AS qty
        FROM expired
       GROUP BY "productId"
       ORDER BY "productId"
    )
    UPDATE shop_product p
       SET stock = p.stock + r.qty
      FROM restock r
     WHERE p.id = r."productId"
  `);
}

export async function listShop(db, userId) {
  await expireStaleReservations(db);
  const [{ rows: pickupPoints }, { rows: products }, { rows: reservations }] = await Promise.all([
    db.query(
      `SELECT id, name, address, latitude, longitude, hours
         FROM pickup_point
        WHERE "isActive" = true
        ORDER BY id`,
    ),
    db.query(
      `SELECT p.id, p.name, p.description AS desc, p."priceVnd" AS price,
              p."imageUrl", p."imageSource", p."pickupPointId", p.stock, p.tag
         FROM shop_product p
         JOIN pickup_point pt ON pt.id = p."pickupPointId"
        WHERE p."isActive" = true AND pt."isActive" = true
        ORDER BY p.id`,
    ),
    db.query(
      `SELECT r.id, r.code, r."productId", r."pickupPointId", r.quantity, r.status,
              r."expiresAt", r."createdAt", p.name AS "productName", pt.name AS "pickupPointName"
         FROM shop_reservation r
         JOIN shop_product p ON p.id = r."productId"
         JOIN pickup_point pt ON pt.id = r."pickupPointId"
        WHERE r."userId" = $1
          AND (r.status = 'ACTIVE' OR r."createdAt" > now() - interval '24 hours')
        ORDER BY r."createdAt" DESC
        LIMIT 20`,
      [userId],
    ),
  ]);
  return { pickupPoints, products, reservations };
}

export async function createReservation(db, userId, productId, ctx = {}) {
  // Expire stale holds first before locking the target product row to avoid lock-order inversions.
  await expireStaleReservations(db);

  const locked = await db.query(
    `SELECT id, name, "pickupPointId", stock, "isActive"
       FROM shop_product
      WHERE id = $1
      FOR UPDATE`,
    [productId],
  );
  if (!locked.rowCount || !locked.rows[0].isActive) {
    throw new HttpError(404, "Không tìm thấy sản phẩm này.");
  }
  const product = locked.rows[0];

  const existing = await db.query(
    `SELECT id FROM shop_reservation
      WHERE "userId" = $1 AND "productId" = $2 AND status = 'ACTIVE' AND "expiresAt" > now()`,
    [userId, productId],
  );
  if (existing.rowCount) {
    throw new HttpError(409, "Bạn đang giữ sản phẩm này rồi (tối đa 1 suất giữ 30 phút cho mỗi món).");
  }
  if (product.stock < 1) {
    throw new HttpError(409, "Sản phẩm tại điểm lấy tạm thời hết hàng.");
  }

  const reservationId = randomUUID();
  const code = "RSV-" + randomBytes(3).toString("hex").toUpperCase();
  await db.query('UPDATE shop_product SET stock = stock - 1 WHERE id = $1', [productId]);
  const { rows } = await db.query(
    `INSERT INTO shop_reservation (id, code, "userId", "productId", "pickupPointId", quantity, status, "expiresAt")
     VALUES ($1, $2, $3, $4, $5, 1, 'ACTIVE', now() + interval '30 minutes')
     RETURNING id, code, "productId", "pickupPointId", quantity, status, "expiresAt", "createdAt"`,
    [reservationId, code, userId, productId, product.pickupPointId],
  );

  await recordAudit(db, {
    actorUserId: userId,
    action: "SHOP_RESERVE",
    targetType: "shop_reservation",
    targetId: reservationId,
    ctx,
    metadata: { productId, code },
  });
  return rows[0];
}

export async function cancelReservation(db, userId, reservationId, ctx = {}) {
  const locked = await db.query(
    `SELECT id, "userId", "productId", quantity, status
       FROM shop_reservation
      WHERE id = $1
      FOR UPDATE`,
    [reservationId],
  );
  if (!locked.rowCount) throw new HttpError(404, "Không tìm thấy phiếu giữ hàng.");
  const row = locked.rows[0];
  if (row.userId !== userId) throw new HttpError(403, "Bạn không có quyền hủy phiếu giữ hàng của người khác.");
  if (row.status !== "ACTIVE") {
    throw new HttpError(409, "Phiếu giữ hàng đã hết hạn hoặc đã hủy trước đó.");
  }

  await db.query('SELECT id FROM shop_product WHERE id = $1 FOR UPDATE', [row.productId]);
  await db.query('UPDATE shop_product SET stock = stock + $2 WHERE id = $1', [row.productId, row.quantity]);
  await db.query(`UPDATE shop_reservation SET status = 'CANCELLED', "updatedAt" = now() WHERE id = $1`, [reservationId]);

  await recordAudit(db, {
    actorUserId: userId,
    action: "SHOP_CANCEL",
    targetType: "shop_reservation",
    targetId: reservationId,
    ctx,
    metadata: { productId: row.productId },
  });
}
