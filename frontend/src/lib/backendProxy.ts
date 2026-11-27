import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth, trustedAuthOrigins } from "@/lib/auth";
import { hasJsonContentType, isTrustedMutation, readBoundedBody, RequestBodyTimeout, RequestBodyTooLarge } from "@/lib/requestSecurity";

const MAX_MUTATION_BYTES = 3 * 1024 * 1024;

export async function proxyToBackend(request: NextRequest, backendPath: string, search = "") {
  const mutation = request.method !== "GET";
  if (mutation) {
    if (!isTrustedMutation(request, trustedAuthOrigins)) {
      return NextResponse.json({ error: "Yêu cầu khác nguồn." }, { status: 403 });
    }
    if (request.method !== "DELETE" && !hasJsonContentType(request)) {
      return NextResponse.json({ error: "Cần gửi dữ liệu JSON." }, { status: 415 });
    }
  }

  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }

  const url = new URL(backendPath, process.env.BACKEND_URL || "http://127.0.0.1:4000");
  if (search) url.search = search;

  const headers: Record<string, string> = {
    cookie: request.headers.get("cookie") || "",
    "content-type": "application/json",
    "x-request-id": request.headers.get("x-request-id") || randomUUID(),
    "user-agent": request.headers.get("user-agent") || "",
  };
  // This route has no verified source for a browser's forwarded IP headers.
  if (process.env.INTERNAL_API_SECRET) {
    headers["x-internal-auth"] = process.env.INTERNAL_API_SECRET;
    headers["x-authenticated-user-id"] = session.user.id;
    // Chuyển vai trò sang backend để backend kiểm tra quyền phía server.
    // Chỉ gửi ADMIN khi phiên ghi đúng ADMIN, còn lại mặc định MEMBER.
    headers["x-authenticated-user-role"] =
      (session.user as { role?: unknown }).role === "ADMIN" ? "ADMIN" : "MEMBER";
  }

  try {
    const signal = AbortSignal.timeout(20_000);
    const body = mutation && request.method !== "DELETE"
      ? await readBoundedBody(request, MAX_MUTATION_BYTES, signal)
      : undefined;
    const response = await fetch(url, {
      method: request.method,
      headers,
      body,
      cache: "no-store",
      redirect: "error",
      signal,
    });
    const outHeaders: Record<string, string> = {
      "content-type": response.headers.get("content-type") || "application/json",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    };
    for (const header of [
      "x-request-id", "retry-after", "content-disposition", "content-security-policy", "cross-origin-resource-policy",
    ]) {
      const value = response.headers.get(header);
      if (value) outHeaders[header] = value;
    }
    return new Response(response.body, { status: response.status, headers: outHeaders });
  } catch (error) {
    if (error instanceof RequestBodyTooLarge) {
      return NextResponse.json({ error: "Dữ liệu gửi lên quá lớn." }, { status: 413 });
    }
    if (error instanceof RequestBodyTimeout) {
      return NextResponse.json({ error: "Hết thời gian nhận dữ liệu." }, { status: 408 });
    }
    return NextResponse.json({ error: "Chưa kết nối được máy chủ dịch vụ. Vui lòng thử lại." }, { status: 503 });
  }
}
