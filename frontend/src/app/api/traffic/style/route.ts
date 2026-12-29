import { NextResponse, type NextRequest } from "next/server";
import { requireAdmin } from "@/lib/requireAdmin";

/* Proxy style lớp kẹt xe Vietmap (vector).
 * Khóa Vietmap nằm ở biến môi trường VIETMAP_API_KEY, chỉ server biết.
 * Trả về style.json đã viết lại URL tile thành đường dẫn nội bộ
 * /api/traffic/tile/... và gỡ glyphs/sprite (lớp kẹt xe không cần chữ)
 * để không lộ khóa ra trình duyệt.
 *
 * Lỗi: 503 = chưa cấu hình khóa; 502 = Vietmap chưa bật lớp kẹt xe
 * trên khóa này (khóa trial tắt mặc định — liên hệ Vietmap qua Zalo OA
 * hoặc maps.info@vietmap.vn để bật). */

const STYLE_URL = "https://maps.vietmap.vn/maps/styles/tf/style.json";
const CACHE_MS = 10 * 60 * 1000;

let cached: { at: number; json: unknown } | null = null;

interface TrafficStyleJson {
  sources?: { traffic?: { tiles?: string[] } };
  glyphs?: string;
  sprite?: string;
}

export async function GET(request: NextRequest) {
  // Chi quan tri vien: tranh khach dot han muc khoa Vietmap.
  const denied = await requireAdmin(request);
  if (denied) return denied;
  const key = process.env.VIETMAP_API_KEY;
  if (!key) {
    return NextResponse.json({ error: "Chưa cấu hình khóa Vietmap." }, { status: 503 });
  }
  if (cached && Date.now() - cached.at < CACHE_MS) {
    return NextResponse.json(cached.json);
  }
  let res: Response;
  try {
    res = await fetch(`${STYLE_URL}?apikey=${encodeURIComponent(key)}`, {
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    return NextResponse.json({ error: "Không kết nối được Vietmap." }, { status: 502 });
  }
  if (!res.ok) {
    return NextResponse.json(
      { error: "Vietmap chưa bật lớp kẹt xe trên khóa này." },
      { status: 502 },
    );
  }
  const json = (await res.json()) as TrafficStyleJson;
  if (json.sources?.traffic) {
    json.sources.traffic.tiles = ["/api/traffic/tile/{z}/{x}/{y}"];
  }
  delete json.glyphs;
  delete json.sprite;
  cached = { at: Date.now(), json };
  return NextResponse.json(json, {
    headers: { "cache-control": "public, max-age=600" },
  });
}
