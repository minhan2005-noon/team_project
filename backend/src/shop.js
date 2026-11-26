import { randomBytes, randomUUID } from "node:crypto";
import { HttpError } from "./validation.js";
import { recordAudit } from "./security.js";

// Callers hold the affected product locks before changing reservations or stock.
async function expireStaleReservations(db, productIds) {
  const { rows } = await db.query(`
    WITH expired AS (
      UPDATE shop_reservation
         SET status = 'EXPIRED', "updatedAt" = statement_timestamp()
       WHERE "productId" = ANY($1::text[]) AND status = 'ACTIVE'
         AND "expiresAt" <= statement_timestamp()
       RETURNING "productId", quantity
    ),
    restock AS (
      SELECT "productId", SUM(quantity)::int AS qty
        FROM expired
       GROUP BY "productId"
    )
    UPDATE shop_product p
       SET stock = p.stock + r.qty
      FROM restock r
     WHERE p.id = r."productId"
    RETURNING p.stock
  `, [productIds]);
  return rows;
}

export async function listShop(db, userId) {
  // The catalog may restock several products. Acquire their locks in one order.
  const { rows: staleProducts } = await db.query(`
    SELECT p.id
      FROM shop_product p
     WHERE EXISTS (
       SELECT 1 FROM shop_reservation r
        WHERE r."productId" = p.id AND r.status = 'ACTIVE'
          AND r."expiresAt" <= statement_timestamp()
     )
     ORDER BY p.id
     FOR UPDATE OF p
  `);
  if (staleProducts.length) await expireStaleReservations(db, staleProducts.map(product => product.id));

  const { rows: pickupPoints } = await db.query(
    `SELECT id, name, address, latitude, longitude, hours
       FROM pickup_point
      WHERE "isActive" = true
      ORDER BY id`,
  );
  const { rows: products } = await db.query(
    `SELECT p.id, p.name, p.description AS desc, p."priceVnd" AS price,
            p."imageUrl", p."imageSource", p."pickupPointId", p.stock, p.tag
       FROM shop_product p
       JOIN pickup_point pt ON pt.id = p."pickupPointId"
      WHERE p."isActive" = true AND pt."isActive" = true
      ORDER BY p.id`,
  );
  const { rows: reservations } = await db.query(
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
  );
  return { pickupPoints, products, reservations };
}

export async function createReservation(db, userId, productId, ctx = {}) {
  const { rows: [product] } = await db.query(
    `SELECT p."pickupPointId", p.stock
       FROM shop_product p
       JOIN pickup_point pt ON pt.id = p."pickupPointId"
      WHERE p.id = $1 AND p."isActive" AND pt."isActive"
      FOR UPDATE OF p FOR SHARE OF pt`,
    [productId],
  );
  if (!product) {
    throw new HttpError(404, "Không tìm thấy sản phẩm này.");
  }
  const [restocked] = await expireStaleReservations(db, [productId]);

  const existing = await db.query(
    `SELECT id FROM shop_reservation
      WHERE "userId" = $1 AND "productId" = $2 AND status = 'ACTIVE'`,
    [userId, productId],
  );
  if (existing.rowCount) {
    return { conflict: "Bạn đang giữ sản phẩm này rồi (tối đa 1 suất giữ 30 phút cho mỗi món)." };
  }
  if ((restocked?.stock ?? product.stock) < 1) {
    return { conflict: "Sản phẩm tại điểm lấy tạm thời hết hàng." };
  }

  const reservationId = randomUUID();
  const code = "RSV-" + randomBytes(3).toString("hex").toUpperCase();
  await db.query('UPDATE shop_product SET stock = stock - 1 WHERE id = $1', [productId]);
  const { rows } = await db.query(
    `INSERT INTO shop_reservation (id, code, "userId", "productId", "pickupPointId", quantity, status, "expiresAt")
     VALUES ($1, $2, $3, $4, $5, 1, 'ACTIVE', statement_timestamp() + interval '30 minutes')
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
  }, { required: true });
  return { reservation: rows[0] };
}

export async function cancelReservation(db, userId, reservationId, ctx = {}) {
  const { rows: [reservation] } = await db.query(
    `SELECT r."userId", r."productId"
       FROM shop_reservation r
       JOIN shop_product p ON p.id = r."productId"
      WHERE r.id = $1
      FOR UPDATE OF p`,
    [reservationId],
  );
  if (!reservation) throw new HttpError(404, "Không tìm thấy phiếu giữ hàng.");
  if (reservation.userId !== userId) throw new HttpError(403, "Bạn không có quyền hủy phiếu giữ hàng của người khác.");

  const { rows: [released] } = await db.query(`
    WITH changed AS (
      UPDATE shop_reservation
         SET status = (CASE WHEN "expiresAt" <= statement_timestamp()
                            THEN 'EXPIRED' ELSE 'CANCELLED' END)::"ReservationStatus",
             "updatedAt" = statement_timestamp()
       WHERE id = $1 AND status = 'ACTIVE'
       RETURNING "productId", quantity, status
    )
    UPDATE shop_product p
       SET stock = p.stock + c.quantity
      FROM changed c
     WHERE p.id = c."productId"
    RETURNING c.status
  `, [reservationId]);
  if (released?.status !== "CANCELLED") return false;

  await recordAudit(db, {
    actorUserId: userId,
    action: "SHOP_CANCEL",
    targetType: "shop_reservation",
    targetId: reservationId,
    ctx,
    metadata: { productId: reservation.productId },
  }, { required: true });
  return true;
}
