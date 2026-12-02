import { NextRequest, NextResponse } from "next/server";
import { proxyToBackend } from "@/lib/backendProxy";

export const dynamic = "force-dynamic";

type Context = { params: Promise<{ segments?: string[] }> };

async function handle(request: NextRequest, context: Context) {
  const { segments = [] } = await context.params;
  const valid =
    (segments.length === 0 && request.method === "GET") ||
    (segments.length === 1 && segments[0] === "reservations" && request.method === "POST") ||
    (segments.length === 2 &&
      segments[0] === "reservations" &&
      /^[a-zA-Z0-9_-]+$/.test(segments[1]) &&
      request.method === "DELETE");

  if (!valid) {
    return NextResponse.json({ error: "Không tìm thấy đường dẫn." }, { status: 404 });
  }
  const path = ["/api/shop", ...segments].join("/");
  // Xem kho hang mo cho moi nguoi; giu/huy hang van can dang nhap.
  const allowAnonymous = segments.length === 0 && request.method === "GET";
  return proxyToBackend(request, path, "", allowAnonymous);
}

export { handle as GET, handle as POST, handle as DELETE };
