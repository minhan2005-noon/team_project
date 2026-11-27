import { createServer } from "node:http";
import {
  HttpError,
  auditPagination,
  commentPagination,
  commentSchema,
  createSchema,
  pagination,
  readBody,
  reservationSchema,
  resolveSchema,
  updateSchema,
  voteSchema,
} from "./validation.js";
import { currentUserWithRole } from "./services.js";
import {
  changeComment,
  changeReport,
  changeVote,
  createComment,
  createReport,
  findReport,
  getReportInsights,
  listComments,
  listReports,
  resolveReport,
  transaction,
} from "./reports.js";
import { loadPhoto, prepareStoredPhoto } from "./photos.js";
import { cancelReservation, createReservation, listShop } from "./shop.js";
import { listAuditAndSecurity } from "./audit.js";
import {
  SECURITY_HEADERS,
  SlidingRateLimiter,
  extractContext,
  recordAudit,
  verifyInternalSecret,
} from "./security.js";

function json(res, status, body, extraHeaders = {}) {
  res.writeHead(status, {
    ...SECURITY_HEADERS,
    "Content-Type": "application/json; charset=utf-8",
    ...extraHeaders,
  });
  res.end(JSON.stringify(body));
}

function methodNotAllowed(res, methods) {
  res.setHeader("Allow", methods);
  throw new HttpError(405, "Phương thức không được hỗ trợ.");
}

export function createApi({
  pool,
  authUrl,
  aiUrl,
  internalSecret = "",
  allowEmptyInternalSecret = false,
  rateLimits = {},
}) {
  const limiter = new SlidingRateLimiter(rateLimits);

  return createServer(async (req, res) => {
    const ctx = extractContext(req);
    res.setHeader("X-Request-Id", ctx.requestId);
    let userId = null;

    try {
      const url = new URL(req.url, "http://backend");
      const method = req.method;

      if (url.pathname === "/health") {
        if (method !== "GET") methodNotAllowed(res, "GET");
        await pool.query("SELECT 1");
        return json(res, 200, {
          status: "ok",
          security: {
            internalAuth: Boolean(internalSecret),
            failClosed: !allowEmptyInternalSecret,
            rateLimiter: true,
            auditLog: true,
          },
        });
      }

      let internalAuthError;
      let trustedUserId = null;
      try {
        verifyInternalSecret(req, internalSecret, { allowEmpty: allowEmptyInternalSecret });
        const forwardedUser = internalSecret ? req.headers["x-authenticated-user-id"] : null;
        if (typeof forwardedUser === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(forwardedUser)) {
          trustedUserId = forwardedUser;
        }
      } catch (error) {
        internalAuthError = error;
      }

      // Direct or unauthenticated traffic is limited before calling Better Auth.
      // Authenticated proxy users each have their own read/write limits below.
      const preAuthRate = trustedUserId ? null : limiter.consume("ipPreAuth", ctx.ipAddress || "unknown");
      if (preAuthRate && !preAuthRate.allowed) {
        await recordAudit(pool, {
          action: "SECURITY_RATE_LIMIT",
          targetType: "ip_pre_auth",
          targetId: url.pathname,
          ctx,
          status: "BLOCKED",
          metadata: { method },
        });
        res.setHeader("Retry-After", String(preAuthRate.resetSeconds));
        throw new HttpError(429, "Quá nhiều yêu cầu từ địa chỉ này. Vui lòng thử lại sau ít giây.");
      }

      // 2. Fail-closed internal service authentication (unless explicitly relaxed for local tests).
      if (internalAuthError) throw internalAuthError;
      Object.assign(ctx, extractContext(req, { trustForwarded: Boolean(internalSecret) }));

      let isAdmin = false;
      if (trustedUserId) {
        userId = trustedUserId;
        isAdmin = req.headers["x-authenticated-user-role"] === "ADMIN";
      } else {
        const user = await currentUserWithRole(authUrl, req.headers.cookie);
        userId = user.id;
        isAdmin = user.role === "ADMIN";
      }

      // 3. Per-user sliding-window rate limiting.
      const ratePolicy = method === "GET" ? "read" : "mutate";
      const rate = limiter.consume(ratePolicy, userId);
      res.setHeader("X-RateLimit-Limit", String(rate.limit));
      res.setHeader("X-RateLimit-Remaining", String(rate.remaining));
      if (!rate.allowed) {
        await recordAudit(pool, {
          actorUserId: userId,
          action: "SECURITY_RATE_LIMIT",
          targetType: "api",
          targetId: url.pathname,
          ctx,
          status: "BLOCKED",
          metadata: { policy: ratePolicy, method },
        });
        res.setHeader("Retry-After", String(rate.resetSeconds));
        throw new HttpError(429, "Bạn thao tác quá nhanh. Vui lòng thử lại sau ít giây.");
      }

      // Insights endpoint
      if (/^\/api\/reports\/insights\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        const insights = await getReportInsights(pool, aiUrl, userId, internalSecret);
        return json(res, 200, insights);
      }

      // Audit & security posture endpoint
      if (/^\/api\/audit\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        const page = auditPagination(url.searchParams);
        return json(res, 200, await listAuditAndSecurity(pool, userId, limiter, page));
      }

      // Shop & 30-minute reservation endpoints
      if (/^\/api\/shop\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        const data = await transaction(pool, db => listShop(db, userId));
        return json(res, 200, data);
      }
      const shopReservationRoute = /^\/api\/shop\/reservations(?:\/([a-zA-Z0-9_-]{1,128}))?\/?$/.exec(url.pathname);
      if (shopReservationRoute) {
        const [, reservationId] = shopReservationRoute;
        if (!reservationId && method === "POST") {
          const shopRate = limiter.consume("shopReserve", userId);
          if (!shopRate.allowed) {
            await recordAudit(pool, {
              actorUserId: userId,
              action: "SECURITY_RATE_LIMIT",
              targetType: "shop_reservation",
              ctx,
              status: "BLOCKED",
            });
            res.setHeader("Retry-After", String(shopRate.resetSeconds));
            throw new HttpError(429, "Bạn giữ hàng quá nhanh. Vui lòng đợi một lát.");
          }
          const { productId } = await readBody(req, reservationSchema);
          const { reservation, conflict } = await transaction(pool, db => createReservation(db, userId, productId, ctx));
          // An HTTP conflict can still commit expiry and restock.
          if (conflict) throw new HttpError(409, conflict);
          return json(res, 201, { reservation });
        }
        if (reservationId && method === "DELETE") {
          const cancelled = await transaction(pool, db => cancelReservation(db, userId, reservationId, ctx));
          if (!cancelled) throw new HttpError(409, "Phiếu giữ hàng đã hết hạn hoặc đã hủy trước đó.");
          res.writeHead(204, SECURITY_HEADERS);
          return res.end();
        }
        methodNotAllowed(res, reservationId ? "DELETE" : "POST");
      }

      // Individual comment route: /api/reports/:id/comments/:commentId
      const commentItemRoute = /^\/api\/reports\/([a-zA-Z0-9_-]{1,128})\/comments\/([a-zA-Z0-9_-]{1,128})\/?$/.exec(url.pathname);
      if (commentItemRoute) {
        if (method !== "PATCH" && method !== "DELETE") methodNotAllowed(res, "PATCH, DELETE");
        const [, reportId, commentId] = commentItemRoute;
        const content = method === "PATCH" ? (await readBody(req, commentSchema)).content : undefined;
        const comment = await transaction(pool, db => changeComment(db, userId, reportId, commentId, method, content, ctx, isAdmin));
        if (method === "PATCH") return json(res, 200, { comment });
        res.writeHead(204, SECURITY_HEADERS);
        return res.end();
      }

      // Reports + children routes
      const route = /^\/api\/reports(?:\/([a-zA-Z0-9_-]{1,128})(?:\/(verification|photo|comments|resolve))?)?\/?$/.exec(url.pathname);
      if (!route) throw new HttpError(404, "Không tìm thấy đường dẫn.");
      const [, id, child] = route;

      if (child === "photo") {
        if (method !== "GET") methodNotAllowed(res, "GET");
        const includeDisputed = url.searchParams.get("includeDisputed") === "true";
        const storedPhoto = await transaction(pool, async db => {
          await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
          await findReport(db, aiUrl, userId, id, internalSecret, { includeDisputed, isAdmin });
          return loadPhoto(db, id);
        });
        const photo = await prepareStoredPhoto(storedPhoto);
        if (!photo) throw new HttpError(404, "Báo cáo không có ảnh tải lên.");
        res.writeHead(200, {
          ...SECURITY_HEADERS,
          "Content-Type": photo.mime,
          "Content-Length": photo.bytes.length,
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Content-Disposition": "inline",
        });
        return res.end(photo.bytes);
      }

      if (child === "comments") {
        if (method === "GET") {
          const page = await listComments(pool, aiUrl, userId, id, commentPagination(url.searchParams), internalSecret);
          return json(res, 200, page);
        }
        if (method === "POST") {
          const cRate = limiter.consume("commentCreate", userId);
          if (!cRate.allowed) {
            res.setHeader("Retry-After", String(cRate.resetSeconds));
            throw new HttpError(429, "Bạn bình luận quá nhanh. Vui lòng đợi vài giây.");
          }
          const { content } = await readBody(req, commentSchema);
          const comment = await transaction(pool, db => createComment(db, aiUrl, userId, id, content, ctx, internalSecret));
          return json(res, 201, { comment });
        }
        methodNotAllowed(res, "GET, POST");
      }

      if (child === "resolve") {
        if (method !== "PATCH") methodNotAllowed(res, "PATCH");
        const { status } = await readBody(req, resolveSchema);
        const report = await transaction(pool, db => resolveReport(db, aiUrl, userId, id, status, ctx, internalSecret, isAdmin));
        return json(res, 200, { report });
      }

      if (child === "verification") {
        if (!["POST", "PATCH", "DELETE"].includes(method)) methodNotAllowed(res, "POST, PATCH, DELETE");
        const verdict = method === "DELETE" ? undefined : (await readBody(req, voteSchema)).verdict;
        const report = await transaction(pool, db => changeVote(db, aiUrl, userId, id, method, verdict, ctx, internalSecret, isAdmin));
        return json(res, method === "POST" ? 201 : 200, { report });
      }

      if (method === "GET") {
        if (id) {
          const includeDisputed = url.searchParams.get("includeDisputed") === "true";
          return json(res, 200, { report: await findReport(pool, aiUrl, userId, id, internalSecret, { includeDisputed, isAdmin }) });
        }
        return json(res, 200, await listReports(pool, aiUrl, userId, pagination(url.searchParams), internalSecret, isAdmin));
      }
      if (!id && method === "POST") {
        const rRate = limiter.consume("reportCreate", userId);
        if (!rRate.allowed) {
          await recordAudit(pool, {
            actorUserId: userId,
            action: "SECURITY_RATE_LIMIT",
            targetType: "flood_report",
            ctx,
            status: "BLOCKED",
          });
          res.setHeader("Retry-After", String(rRate.resetSeconds));
          throw new HttpError(429, "Bạn gửi quá nhiều báo cáo trong thời gian ngắn. Vui lòng đợi.");
        }
        const data = await readBody(req, createSchema);
        return json(res, 201, { report: await transaction(pool, db => createReport(db, aiUrl, userId, data, ctx, internalSecret, isAdmin)) });
      }
      if (id && (method === "PATCH" || method === "DELETE")) {
        const data = method === "PATCH" ? await readBody(req, updateSchema) : null;
        const report = await transaction(pool, db => changeReport(db, aiUrl, userId, id, method, data, ctx, internalSecret, isAdmin));
        if (method === "PATCH") return json(res, 200, { report });
        res.writeHead(204, SECURITY_HEADERS);
        return res.end();
      }
      methodNotAllowed(res, id ? "GET, PATCH, DELETE" : "GET, POST");
    } catch (error) {
      if (res.destroyed || res.writableEnded) return;
      if (error instanceof HttpError) {
        if (error.code === "SSRF_BLOCKED") {
          await recordAudit(pool, {
            actorUserId: userId,
            action: "SECURITY_SSRF_BLOCK",
            targetType: "photoUrl",
            ctx,
            status: "BLOCKED",
            metadata: { message: error.message },
          });
        }
        return json(res, error.status, { error: error.message });
      }
      console.error("Database or server error:", error.code ?? error.name ?? error.message);
      return json(res, 503, { error: "Dịch vụ dữ liệu tạm thời chưa sẵn sàng." });
    }
  });
}
