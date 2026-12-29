import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";

/* Proxy tile vector lớp kẹt xe Vietmap (.pbf).
 * Khóa Vietmap chỉ server biết — trình duyệt chỉ gọi đường dẫn nội bộ
 * này. Tile được cache 5 phút ở CDN. Tính phí Vietmap: 25 tile =
 * 1 giao dịch, nên bản đồ kẹt xe chỉ mở ở trang quản trị. */

const TILE_URL = "https://maps.vietmap.vn/maps/tiles/tf";

export async function GET(
  request: NextRequest,
  ctx: { params: Promise<{ z: string; x: string; y: string }> },
) {
  // Chi quan tri vien: tranh khach dot han muc khoa Vietmap.
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const key = process.env.VIETMAP_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "Chưa cấu hình khóa Vietmap." }, { status: 503 });
  }
  const { z, x, y } = await ctx.params;
  const zi = Number(z);
  const xi = Number(x);
  const yi = Number(y);
  const maxCoord = 2 ** zi;
  if (
    !Number.isInteger(zi) ||
    !Number.isInteger(xi) ||
    !Number.isInteger(yi) ||
    zi < 0 ||
    zi > 18 ||
    xi < 0 ||
    yi < 0 ||
    xi >= maxCoord ||
    yi >= maxCoord
  ) {
    return NextResponse.json({ error: "Ô bản đồ không đúng." }, { status: 400 });
  }
  let res: Response;
  try {
    res = await fetch(`${TILE_URL}/${zi}/${xi}/${yi}.pbf?apikey=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return NextResponse.json({ error: "Không kết nối được Vietmap." }, { status: 502 });
  }
  if (!res.ok) {
    return NextResponse.json({ error: "Không tải được lớp kẹt xe." }, { status: 502 });
  }
  const buf = await res.arrayBuffer();
  return new NextResponse(buf, {
    headers: {
      "content-type": "application/x-protobuf",
      "cache-control": "public, max-age=300",
    },
  });
}
