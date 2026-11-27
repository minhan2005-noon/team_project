import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

/* Proxy canh bao sang backend cua W2 (giong /api/reports):
   - GET /api/alerts -> danh sach thong bao cua minh (kem truong read).
   - POST /api/alerts/:id/read -> danh dau 1 thong bao la da doc.
   Chi mo dung 2 dang tren; moi thu khac tra 404. Neu backend W2 chua
   co API nay thi proxy tra 503/404 ve client, giao dien hien "dang cho
   backend" thay vi vo. */

type Context = { params: Promise<{ segments?: string[] }> };

function isAllowedRoute(segments: string[], method: string) {
  if (segments.length === 0) return method === "GET";
  if (segments.length === 2 && segments[1] === "read" && /^[a-zA-Z0-9_-]+$/.test(segments[0])) {
    return method === "POST";
  }
  return false;
}

async function handle(request: NextRequest, context: Context) {
  const { segments = [] } = await context.params;
  if (!isAllowedRoute(segments, request.method)) {
    return NextResponse.json({ error: "Không tìm thấy đường dẫn." }, { status: 404 });
  }
  const path = ["/api/alerts", ...segments].join("/");
  return proxyToBackend(request, path, request.method === "GET" ? request.nextUrl.search : "");
}

export { handle as GET, handle as POST };
