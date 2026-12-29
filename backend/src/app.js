import { createServer } from "node:http";
import {
  HttpError,
  alertSubscriptionSchema,
  commentSchema,
  createSchema,
  onsiteConfirmSchema,
  pagination,
  readBody,
  reservationSchema,
  resolveSchema,
  updateSchema,
  voteSchema,
} from "./validation.js";
import {
  createSubscription,
  deleteSubscription,
  exportVotes,
  listAlerts,
  listSubscriptions,
  markAlertRead,
} from "./alerts.js";
import { sendAlertEmails } from "./mail.js";
import { currentUserWithRole } from "./services.js";
import {
  changeReport,
  changeVote,
  createComment,
  createOnsiteConfirm,
  createReport,
  deleteComment,
  findReport,
  getReportInsights,
  listComments,
  listReports,
  resolveReport,
  transaction,
} from "./reports.js";
import { loadPhoto } from "./photos.js";
import { listFloodZones } from "./zones.js";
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

/* Tuyến công khai: xem bản đồ + báo điểm ngập không cần đăng nhập.
   Mọi tuyến khác vẫn cần phiên đăng nhập như trước. */
function isPublicRoute(method, pathname) {
  if (method === "GET" && /^\/api\/reports\/?$/.test(pathname)) return true;
  if (method === "POST" && /^\/api\/reports\/?$/.test(pathname)) return true;
  if (method === "GET" && /^\/api\/reports\/[a-zA-Z0-9_-]+\/?$/.test(pathname)) return true;
  if (method === "GET" && /^\/api\/reports\/[a-zA-Z0-9_-]+\/photo\/?$/.test(pathname)) return true;
  if (method === "GET" && /^\/api\/reports\/[a-zA-Z0-9_-]+\/comments\/?$/.test(pathname)) return true;
  // Xac nhan tai cho (05/12/2026): an danh, khong can dang nhap.
  if (method === "POST" && /^\/api\/reports\/[a-zA-Z0-9_-]+\/onsite-confirm\/?$/.test(pathname)) return true;
  // Vung hay ngap (05/12/2026): xem cong khai, khong can dang nhap.
  if (method === "GET" && /^\/api\/flood-zones\/?$/.test(pathname)) return true;
  if (method === "GET" && /^\/api\/shop\/?$/.test(pathname)) return true;
  return false;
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
        // Phong thu sau (29/12/2026): /health mo cho healthcheck cua
        // Docker/Railway nen khong tra thong tin cau hinh bao mat ra
        // ngoai, va van qua gioi han tan suat theo IP de khong bi dung
        // lam duong go DB lien tuc. Chi tiet bao mat xem o /api/audit
        // (chi quan tri vien).
        const healthRate = limiter.consume("ipPreAuth", ctx.ipAddress || "unknown");
        if (!healthRate.allowed) {
          res.setHeader("Retry-After", String(healthRate.resetSeconds));
          throw new HttpError(429, "Quá nhiều yêu cầu từ địa chỉ này. Vui lòng thử lại sau ít giây.");
        }
        await pool.query("SELECT 1");
        return json(res, 200, { status: "ok" });
      }

      // 1. Pre-auth IP rate limiting before calling auth service to prevent auth DoS amplification.
      const preAuthRate = limiter.consume("ipPreAuth", ctx.ipAddress || "unknown");
      if (!preAuthRate.allowed) {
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
      verifyInternalSecret(req, internalSecret, { allowEmpty: allowEmptyInternalSecret });

      // Vai trò đi kèm phiên (MEMBER/ADMIN). Kênh nội bộ (frontend đã kiểm tra
      // phiên và giữ INTERNAL_API_SECRET) chuyển role qua header; kênh trực tiếp
      // đọc role từ phiên Better Auth. Mặc định MEMBER khi không rõ vai trò.
      // Tuyến công khai (xem bản đồ, báo điểm ngập không cần đăng nhập):
      // không có phiên thì userId giữ null, không chặn 401.
      const publicRoute = isPublicRoute(method, url.pathname);
      let isAdmin = false;
      const trustedUserId = internalSecret ? req.headers["x-authenticated-user-id"] : null;
      if (typeof trustedUserId === "string" && /^[a-zA-Z0-9_-]{1,128}$/.test(trustedUserId)) {
        userId = trustedUserId;
        isAdmin = req.headers["x-authenticated-user-role"] === "ADMIN";
      } else if (publicRoute) {
        try {
          const user = await currentUserWithRole(authUrl, req.headers.cookie);
          userId = user.id;
          isAdmin = user.role === "ADMIN";
        } catch {
          userId = null;
        }
      } else {
        const user = await currentUserWithRole(authUrl, req.headers.cookie);
        userId = user.id;
        isAdmin = user.role === "ADMIN";
      }

      // 3. Per-user sliding-window rate limiting. Người chưa đăng nhập
      // chia giới hạn theo địa chỉ IP để không dùng chung một giới hạn.
      const rateKey = userId ?? "ip:" + (ctx.ipAddress || "unknown");
      const ratePolicy = method === "GET" ? "read" : "mutate";
      const rate = limiter.consume(ratePolicy, rateKey);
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

      // Insights endpoint (chỉ quản trị viên)
      if (/^\/api\/reports\/insights\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        if (!isAdmin) throw new HttpError(403, "Chỉ quản trị viên mới xem được phần này.");
        const insights = await getReportInsights(pool, aiUrl, userId, internalSecret);
        return json(res, 200, insights);
      }

      // Audit & security posture endpoint (chỉ quản trị viên, xem toàn bộ)
      if (/^\/api\/audit\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        if (!isAdmin) throw new HttpError(403, "Chỉ quản trị viên mới xem được phần này.");
        return json(res, 200, await listAuditAndSecurity(pool, userId, limiter, isAdmin));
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
          const shopRate = limiter.consume("shopReserve", rateKey);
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
          const reservation = await transaction(pool, db => createReservation(db, userId, productId, ctx));
          return json(res, 201, { reservation });
        }
        if (reservationId && method === "DELETE") {
          await transaction(pool, db => cancelReservation(db, userId, reservationId, ctx));
          res.writeHead(204, SECURITY_HEADERS);
          return res.end();
        }
        methodNotAllowed(res, reservationId ? "DELETE" : "POST");
      }

      // Alert subscriptions + notifications (muc 6: canh bao ngap moi gan vi tri theo doi)
      if (/^\/api\/alert-subscriptions\/?$/.test(url.pathname)) {
        if (method === "GET") return json(res, 200, { subscriptions: await listSubscriptions(pool, userId) });
        if (method === "POST") {
          const data = await readBody(req, alertSubscriptionSchema);
          const subscription = await transaction(pool, db => createSubscription(db, userId, data, ctx));
          return json(res, 201, { subscription });
        }
        methodNotAllowed(res, "GET, POST");
      }
      const alertSubscriptionRoute = /^\/api\/alert-subscriptions\/([a-zA-Z0-9_-]{1,128})\/?$/.exec(url.pathname);
      if (alertSubscriptionRoute) {
        if (method !== "DELETE") methodNotAllowed(res, "DELETE");
        await transaction(pool, db => deleteSubscription(db, userId, alertSubscriptionRoute[1], ctx));
        res.writeHead(204, SECURITY_HEADERS);
        return res.end();
      }
      if (/^\/api\/alerts\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        const alerts = await listAlerts(pool, userId, pagination(url.searchParams).limit);
        return json(res, 200, { alerts });
      }
      const alertReadRoute = /^\/api\/alerts\/([a-zA-Z0-9_-]{1,128})\/read\/?$/.exec(url.pathname);
      if (alertReadRoute) {
        if (method !== "POST") methodNotAllowed(res, "POST");
        const alert = await transaction(pool, db => markAlertRead(db, userId, alertReadRoute[1]));
        return json(res, 200, { alert });
      }
      // Export votes + labels cho pipeline train lai cua W1 (muc 1, chi ADMIN)
      if (/^\/api\/admin\/export-votes\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        if (!isAdmin) throw new HttpError(403, "Chỉ quản trị viên mới xuất được dữ liệu này.");
        return json(res, 200, await exportVotes(pool));
      }

      // Vung hay ngap (05/12/2026): tinh truc tiep tu bao cao da duyet,
      // khong can dang nhap; gioi han doc chung 180/phut da ap dung o tren.
      if (/^\/api\/flood-zones\/?$/.test(url.pathname)) {
        if (method !== "GET") methodNotAllowed(res, "GET");
        return json(res, 200, await listFloodZones(pool));
      }

      // Comment delete route: /api/reports/:id/comments/:commentId
      const commentItemRoute = /^\/api\/reports\/([a-zA-Z0-9_-]{1,128})\/comments\/([a-zA-Z0-9_-]{1,128})\/?$/.exec(url.pathname);
      if (commentItemRoute) {
        if (method !== "DELETE") methodNotAllowed(res, "DELETE");
        const [, reportId, commentId] = commentItemRoute;
        await transaction(pool, db => deleteComment(db, userId, reportId, commentId, ctx, isAdmin));
        res.writeHead(204, SECURITY_HEADERS);
        return res.end();
      }

      // Reports + children routes
      const route = /^\/api\/reports(?:\/([a-zA-Z0-9_-]{1,128})(?:\/(verification|photo|comments|resolve|onsite-confirm))?)?\/?$/.exec(url.pathname);
      if (!route) throw new HttpError(404, "Không tìm thấy đường dẫn.");
      const [, id, child] = route;

      if (child === "photo") {
        if (method !== "GET") methodNotAllowed(res, "GET");
        // A2: chi admin moi mo bao an bang ?includeDisputed=true.
        const includeDisputed = url.searchParams.get("includeDisputed") === "true" && isAdmin;
        const photo = await transaction(pool, async db => {
          await db.query("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY");
          await findReport(db, aiUrl, userId, id, internalSecret, { includeDisputed, isAdmin });
          return loadPhoto(db, id);
        });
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
          const comments = await listComments(pool, aiUrl, userId, id, internalSecret);
          return json(res, 200, { comments });
        }
        if (method === "POST") {
          const cRate = limiter.consume("commentCreate", rateKey);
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
        const { report, alertRecipients } = await transaction(pool, db => resolveReport(db, aiUrl, userId, id, status, ctx, internalSecret, isAdmin));
        // Duyet bao cao cho duyet thi gui email canh bao sau khi commit,
        // giong luc tao bao cao; loi gui mail khong lam fail thao tac duyet.
        sendAlertEmails(alertRecipients, report).catch(error =>
          console.error("Gui email canh bao ngap that bai:", error.code ?? error.message));
        return json(res, 200, { report });
      }

      if (child === "verification") {
        if (!["POST", "PATCH", "DELETE"].includes(method)) methodNotAllowed(res, "POST, PATCH, DELETE");
        const verdict = method === "DELETE" ? undefined : (await readBody(req, voteSchema)).verdict;
        const report = await transaction(pool, db => changeVote(db, aiUrl, userId, id, method, verdict, ctx, internalSecret));
        return json(res, method === "POST" ? 201 : 200, { report });
      }

      // Xac nhan tai cho (05/12/2026): an danh, can dung gan diem ngap
      // (<= 200 m, server kiem tra). Gioi han them 60 lan/gio moi IP.
      if (child === "onsite-confirm") {
        if (method !== "POST") methodNotAllowed(res, "POST");
        const onsiteRate = limiter.consume("onsiteConfirmHourly", rateKey);
        if (!onsiteRate.allowed) {
          await recordAudit(pool, {
            actorUserId: userId,
            action: "SECURITY_RATE_LIMIT",
            targetType: "onsite_confirmation",
            ctx,
            status: "BLOCKED",
          });
          res.setHeader("Retry-After", String(onsiteRate.resetSeconds));
          throw new HttpError(429, "Bạn đã xác nhận nhiều lần trong 1 giờ qua. Vui lòng đợi rồi thử lại.");
        }
        const data = await readBody(req, onsiteConfirmSchema);
        const report = await transaction(pool, db => createOnsiteConfirm(db, aiUrl, id, data, ctx, internalSecret));
        return json(res, 201, { report });
      }

      if (method === "GET") {
        if (id) {
          // A2: chi admin moi mo bao an bang ?includeDisputed=true.
          const includeDisputed = url.searchParams.get("includeDisputed") === "true" && isAdmin;
          return json(res, 200, { report: await findReport(pool, aiUrl, userId, id, internalSecret, { includeDisputed, isAdmin }) });
        }
        // A2: bo qua ?includeDisputed=true cua nguoi thuong o danh sach.
        const page = pagination(url.searchParams);
        if (!isAdmin) page.includeDisputed = false;
        return json(res, 200, await listReports(pool, aiUrl, userId, page, internalSecret, isAdmin));
      }
      if (!id && method === "POST") {
        const rRate = limiter.consume("reportCreate", rateKey);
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
        // Gioi han theo gio (60/gio) de hang doi duyet khong bi tran boi
        // bao cao rac tu 1 nguoi / 1 dia chi.
        const hourlyRate = limiter.consume("reportCreateHourly", rateKey);
        if (!hourlyRate.allowed) {
          await recordAudit(pool, {
            actorUserId: userId,
            action: "SECURITY_RATE_LIMIT",
            targetType: "flood_report",
            ctx,
            status: "BLOCKED",
          });
          res.setHeader("Retry-After", String(hourlyRate.resetSeconds));
          throw new HttpError(429, "Bạn đã gửi nhiều báo cáo trong 1 giờ qua. Vui lòng đợi rồi gửi tiếp.");
        }
        const data = await readBody(req, createSchema);
        const { report, alertRecipients } = await transaction(pool, db => createReport(db, aiUrl, userId, data, ctx, internalSecret));
        // Gui email canh bao sau khi commit; loi gui chi log, khong lam fail tao bao cao.
        sendAlertEmails(alertRecipients, report).catch(error =>
          console.error("Gui email canh bao ngap that bai:", error.code ?? error.message));
        return json(res, 201, { report });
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
