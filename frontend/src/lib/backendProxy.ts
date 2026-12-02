import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { auth } from "@/lib/auth";

/* Chuyen tiep request sang backend Node qua INTERNAL_API_SECRET.
   allowAnonymous = true: tuyen cong khai (xem ban do, bao diem ngap) —
   khong co phien thi di tiep an danh, backend tu coi la khach. */
export async function proxyToBackend(request: NextRequest, backendPath: string, search = "", allowAnonymous = false) {
  const mutation = request.method !== "GET";
  if (mutation) {
    if (Number(request.headers.get("content-length")) > 3 * 1024 * 1024) {
      return NextResponse.json({ error: "Dữ liệu gửi lên quá lớn." }, { status: 413 });
    }
    const origin = request.headers.get("origin");
    const allowedUrl = new URL(process.env.BETTER_AUTH_URL || request.url);
    const allowedOrigins = new Set([allowedUrl.origin]);
    if (allowedUrl.hostname === "localhost") {
      allowedOrigins.add(`${allowedUrl.protocol}//127.0.0.1${allowedUrl.port ? ":" + allowedUrl.port : ""}`);
    } else if (allowedUrl.hostname === "127.0.0.1") {
      allowedOrigins.add(`${allowedUrl.protocol}//localhost${allowedUrl.port ? ":" + allowedUrl.port : ""}`);
    }
    if (process.env.VERCEL_URL) allowedOrigins.add(`https://${process.env.VERCEL_URL}`);
    if (process.env.VERCEL_BRANCH_URL) allowedOrigins.add(`https://${process.env.VERCEL_BRANCH_URL}`);
    if (process.env.VERCEL_PROJECT_PRODUCTION_URL) {
      allowedOrigins.add(`https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`);
    }
    if ((origin && !allowedOrigins.has(origin)) || request.headers.get("sec-fetch-site") === "cross-site") {
      return NextResponse.json({ error: "Yêu cầu khác nguồn." }, { status: 403 });
    }
    if (request.method !== "DELETE" && request.headers.get("content-type")?.split(";")[0] !== "application/json") {
      return NextResponse.json({ error: "Cần gửi dữ liệu JSON." }, { status: 415 });
    }
  }

  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  if (!session?.user?.id && !allowAnonymous) {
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
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) headers["x-forwarded-for"] = forwarded;
  if (process.env.INTERNAL_API_SECRET) {
    headers["x-internal-auth"] = process.env.INTERNAL_API_SECRET;
    if (session?.user?.id) {
      headers["x-authenticated-user-id"] = session.user.id;
      // Chuyển vai trò sang backend để backend kiểm tra quyền phía server.
      // Chỉ gửi ADMIN khi phiên ghi đúng ADMIN, còn lại mặc định MEMBER.
      headers["x-authenticated-user-role"] =
        (session.user as { role?: unknown }).role === "ADMIN" ? "ADMIN" : "MEMBER";
    }
  }

  try {
    const options: RequestInit & { duplex: "half" } = {
      method: request.method,
      headers,
      body: mutation && request.method !== "DELETE" ? request.body : undefined,
      duplex: "half",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20000),
    };
    const response = await fetch(url, options);
    const outHeaders: Record<string, string> = {
      "content-type": response.headers.get("content-type") || "application/json",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    };
    const reqId = response.headers.get("x-request-id");
    if (reqId) outHeaders["x-request-id"] = reqId;
    const retryAfter = response.headers.get("retry-after");
    if (retryAfter) outHeaders["retry-after"] = retryAfter;
    return new Response(response.body, { status: response.status, headers: outHeaders });
  } catch {
    return NextResponse.json({ error: "Chưa kết nối được máy chủ dịch vụ. Vui lòng thử lại." }, { status: 503 });
  }
}
