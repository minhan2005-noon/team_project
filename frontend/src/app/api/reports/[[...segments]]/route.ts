import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ segments?: string[] }> };

function isAllowedRoute(segments: string[], method: string) {
  if (segments.length === 0) return true;
  if (segments.length === 1) {
    if (segments[0] === "insights") return method === "GET";
    return /^[a-zA-Z0-9_-]+$/.test(segments[0]);
  }
  if (!/^[a-zA-Z0-9_-]+$/.test(segments[0])) return false;
  if (segments.length === 2) {
    if (segments[1] === "verification") return ["POST", "PATCH", "DELETE"].includes(method);
    if (segments[1] === "photo") return method === "GET";
    if (segments[1] === "resolve") return method === "PATCH";
    if (segments[1] === "comments") return ["GET", "POST"].includes(method);
    if (segments[1] === "onsite-confirm") return method === "POST";
    return false;
  }
  if (segments.length === 3 && segments[1] === "comments" && /^[a-zA-Z0-9_-]+$/.test(segments[2])) {
    return method === "DELETE";
  }
  return false;
}

/* Tuyen cong khai (khong can dang nhap): xem danh sach + 1 bao cao + anh,
   gui bao cao moi, xem binh luan, xac nhan tai cho. Con lai (xac minh,
   sua/xoa, doi trang thai, gui binh luan, thong ke) van can dang nhap;
   thong ke chi admin. */
function isPublicRoute(segments: string[], method: string) {
  if (segments.length === 0) return method === "GET" || method === "POST";
  if (segments.length === 1) return method === "GET" && segments[0] !== "insights";
  if (segments.length === 2 && segments[1] === "photo") return method === "GET";
  if (segments.length === 2 && segments[1] === "comments") return method === "GET";
  if (segments.length === 2 && segments[1] === "onsite-confirm") return method === "POST";
  return false;
}

async function handle(request: NextRequest, context: Context) {
  const { segments = [] } = await context.params;
  if (!isAllowedRoute(segments, request.method)) {
    return NextResponse.json({ error: "Không tìm thấy đường dẫn." }, { status: 404 });
  }
  const path = ["/api/reports", ...segments].join("/");
  const passSearch =
    request.method === "GET" &&
    (segments.length === 0 || segments.length === 1 || (segments.length === 2 && segments[1] === "photo"))
      ? request.nextUrl.search
      : "";
  return proxyToBackend(request, path, passSearch, isPublicRoute(segments, request.method));
}

export { handle as GET, handle as POST, handle as PATCH, handle as DELETE };
