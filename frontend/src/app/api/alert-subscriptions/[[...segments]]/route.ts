import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

/* Proxy dang ky theo doi khu vuc sang backend cua W2:
   - GET /api/alert-subscriptions -> danh sach khu vuc minh dang theo doi.
   - POST /api/alert-subscriptions { latitude, longitude } -> dang ky moi.
   - DELETE /api/alert-subscriptions/:id -> huy theo doi.
   Neu backend W2 chua co API nay thi proxy tra 503/404 ve client, giao
   dien hien "dang cho backend" thay vi vo. */

type Context = { params: Promise<{ segments?: string[] }> };

function isAllowedRoute(segments: string[], method: string) {
  if (segments.length === 0) return ["GET", "POST"].includes(method);
  if (segments.length === 1 && /^[a-zA-Z0-9_-]+$/.test(segments[0])) return method === "DELETE";
  return false;
}

async function handle(request: NextRequest, context: Context) {
  const { segments = [] } = await context.params;
  if (!isAllowedRoute(segments, request.method)) {
    return NextResponse.json({ error: "Không tìm thấy đường dẫn." }, { status: 404 });
  }
  const path = ["/api/alert-subscriptions", ...segments].join("/");
  return proxyToBackend(request, path, request.method === "GET" ? request.nextUrl.search : "");
}

export { handle as GET, handle as POST, handle as DELETE };
