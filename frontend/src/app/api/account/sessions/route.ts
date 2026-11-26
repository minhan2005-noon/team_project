import { isAPIError } from "better-auth/api";
import { NextResponse, userAgentFromString } from "next/server";
import { auth, trustedAuthOrigins } from "@/lib/auth";
import { hasJsonContentType, isTrustedMutation, readBoundedBody, RequestBodyTimeout, RequestBodyTooLarge } from "@/lib/requestSecurity";

export const dynamic = "force-dynamic";

function json(body: object, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}

function authError(error: unknown) {
  if (isAPIError(error)) {
    if (error.statusCode === 401) return json({ error: "Vui lòng đăng nhập." }, 401);
    if (error.statusCode === 403) {
      return json({ error: "Hãy đăng xuất rồi đăng nhập lại để quản lý phiên." }, 403);
    }
    if (error.statusCode === 429) {
      return json({ error: "Bạn thao tác quá nhanh. Vui lòng thử lại sau." }, 429);
    }
  }
  return json({ error: "Dịch vụ quản lý phiên tạm thời chưa sẵn sàng." }, 503);
}

export async function GET(request: Request) {
  try {
    const options = { headers: request.headers };
    const current = await auth.api.getSession({ ...options, query: { disableCookieCache: true } });
    if (!current) return json({ error: "Vui lòng đăng nhập." }, 401);

    const sessions = await auth.api.listSessions(options);
    const list = sessions.map(session => {
      const { browser, os } = userAgentFromString(session.userAgent ?? "");
      return {
        id: session.id,
        deviceLabel: [browser.name, os.name].filter(Boolean).join(" · ") || "Thiết bị chưa xác định",
        createdAt: session.createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
        isCurrent: session.id === current.session.id,
      };
    });
    list.sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.createdAt.localeCompare(a.createdAt));
    return json({ sessions: list });
  } catch (error) {
    return authError(error);
  }
}

export async function POST(request: Request) {
  if (!isTrustedMutation(request, trustedAuthOrigins)) {
    return json({ error: "Yêu cầu khác nguồn." }, 403);
  }
  if (!hasJsonContentType(request)) {
    return json({ error: "Cần gửi dữ liệu JSON." }, 415);
  }

  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(await readBoundedBody(request, 1024, AbortSignal.timeout(10_000))));
  } catch (error) {
    if (error instanceof RequestBodyTooLarge) return json({ error: "Dữ liệu gửi lên quá lớn." }, 413);
    if (error instanceof RequestBodyTimeout) return json({ error: "Hết thời gian nhận dữ liệu." }, 408);
    return json({ error: "Thao tác quản lý phiên không hợp lệ." }, 400);
  }
  if (!body || typeof body !== "object" || !("action" in body)) {
    return json({ error: "Thao tác quản lý phiên không hợp lệ." }, 400);
  }

  try {
    const options = { headers: request.headers };
    if (body.action === "revoke-others" && Object.keys(body).length === 1) {
      const result = await auth.api.revokeOtherSessions(options);
      return result.status ? json({ success: true }) : authError(null);
    }
    if (body.action !== "revoke" || !("sessionId" in body) || Object.keys(body).length !== 2 ||
        typeof body.sessionId !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(body.sessionId)) {
      return json({ error: "Thao tác quản lý phiên không hợp lệ." }, 400);
    }

    const current = await auth.api.getSession({ ...options, query: { disableCookieCache: true } });
    if (!current) return json({ error: "Vui lòng đăng nhập." }, 401);
    if (current.session.id === body.sessionId) {
      return json({ error: "Dùng nút Đăng xuất để kết thúc phiên hiện tại." }, 400);
    }

    const sessions = await auth.api.listSessions(options);
    const target = sessions.find(session => session.id === body.sessionId);
    if (!target) return json({ error: "Không tìm thấy phiên đăng nhập." }, 404);

    const result = await auth.api.revokeSession({ ...options, body: { token: target.token } });
    return result.status ? json({ success: true }) : authError(null);
  } catch (error) {
    return authError(error);
  }
}
