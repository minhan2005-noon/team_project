/* Tro ly chat cho ban do diem ngap.
   - Khong dung LLM ben ngoai: nhan dien y dinh bang tu khoa + tap vi du
     (them vi du vao INTENTS la "huan luyen" them cho bot).
   - Tra loi bang DU LIEU THAT: danh sach bao cao dang hien, duong di OSRM,
     dinh vi Nominatim. Khong bia so lieu.
   - Cau hoi ve duong di: tach "tu X den Y", geocode 2 dau, lay duong OSRM,
     cham diem tranh ngap roi tra loi + tra ve action de FloodApp hien len ban do. */

import type { StoredReport } from "./reports";
import { severityOf, timeAgo } from "./flood";
import { geocode, getRoutes, rankRoutes, type GeoPoint } from "./routing";

export interface ChatContext {
  reports: StoredReport[];
  visibleReports: StoredReport[];
}

export interface ChatAction {
  focusId?: string;
  focusLatLng?: [number, number];
  routeFrom?: GeoPoint;
  routeTo?: GeoPoint;
}

export interface ChatReply {
  text: string;
  action?: ChatAction;
}

export type ChatIntent =
  | "greeting"
  | "help"
  | "flood_count"
  | "flood_worst"
  | "flood_list"
  | "flood_route"
  | "flood_near"
  | "how_report"
  | "how_verify"
  | "how_app"
  | "shop"
  | "thanks"
  | "fallback";

/* Bang y dinh: keywords de nhan dien + vi du cau hoi (tap huan luyen).
   Them cau moi vao examples/keywords la mo rong kha nang cua bot. */
const INTENTS: { intent: ChatIntent; keywords: string[]; examples: string[] }[] = [
  {
    intent: "greeting",
    keywords: ["chao", "hello", "hi", "xin chao", "hey"],
    examples: ["chao", "hello", "xin chao bot"],
  },
  {
    intent: "help",
    keywords: ["giup", "huong dan", "lam duoc gi", "chuc nang", "ho tro"],
    examples: ["ban giup duoc gi", "huong dan su dung", "bot lam duoc gi"],
  },
  {
    intent: "flood_route",
    keywords: ["di tu", "duong tu", "co ngap khong", "di duong nao", "tranh ngap"],
    examples: [
      "di tu cho Binh Tay den cau Rong co ngap khong",
      "tu quan 6 den quan 1 di duong nao tranh ngap",
      "di tu Nha Trang den Da Nang co ngap khong",
    ],
  },
  {
    intent: "flood_worst",
    keywords: ["nang nhat", "ngap nang", "sau nhat", "ngap sau", "te nhat", "nguy hiem nhat"],
    examples: ["cho nao ngap nang nhat", "diem ngap sau nhat o dau", "cho nao ngap nang"],
  },
  {
    intent: "flood_near",
    keywords: ["gan toi", "gan day", "quanh day", "gan cho", "gan khu"],
    examples: ["gan toi co diem ngap nao khong", "quanh day co ngap khong", "gan cho Binh Tay co ngap khong"],
  },
  {
    intent: "flood_count",
    keywords: ["bao nhieu", "may diem", "tong so", "co bao nhieu", "so diem ngap"],
    examples: ["co bao nhieu diem ngap", "tong so diem ngap la bao nhieu", "may diem ngap nang"],
  },
  {
    intent: "flood_list",
    keywords: ["liet ke", "danh sach", "cac diem ngap", "cho nao ngap", "o dau ngap", "nhung cho ngap"],
    examples: ["liet ke cac diem ngap", "cho nao dang ngap", "danh sach diem ngap"],
  },
  {
    intent: "how_report",
    keywords: ["bao ngap", "bao cao", "cach bao", "lam sao bao", "gui bao cao", "them diem ngap"],
    examples: ["lam sao de bao diem ngap", "cach bao cao diem ngap", "muon bao ngap thi lam sao"],
  },
  {
    intent: "how_verify",
    keywords: ["xac minh", "xac thuc", "kiem chung", "dung sai", "binh chon"],
    examples: ["lam sao xac minh bao cao", "xac minh dung sai the nao", "cach xac thuc diem ngap"],
  },
  {
    intent: "how_app",
    keywords: ["app nay", "ung dung nay", "gioi thieu", "app de lam gi"],
    examples: ["app nay de lam gi", "ung dung nay co gi", "gioi thieu ve app"],
  },
  {
    intent: "shop",
    keywords: ["mua", "ao mua", "o du", "ung di mua", "diem lay", "lay do", "giu hang", "do di mua"],
    examples: ["mua ao mua o dau", "diem lay do o dau", "co ban ao mua khong"],
  },
  {
    intent: "thanks",
    keywords: ["cam on", "thank", "ok roi", "duoc roi"],
    examples: ["cam on", "thanks", "ok roi"],
  },
];

export const SUGGESTIONS = [
  "Chỗ nào ngập nặng nhất?",
  "Có bao nhiêu điểm ngập?",
  "Đi từ chợ Bình Tây đến cầu Rồng có ngập không?",
  "Gần chợ Bình Tây có ngập không?",
  "Cách báo ngập",
  "Cách xác minh báo cáo",
];

const GREETING =
  "Chào bạn! Mình là trợ lý bản đồ ngập. Bạn có thể hỏi mình: \"chỗ nào ngập nặng nhất\", \"có bao nhiêu điểm ngập\", \"đi từ chợ Bình Tây đến cầu Rồng có ngập không\", \"gần chợ Bình Tây có ngập không\", hoặc \"cách báo ngập\", \"cách xác minh\".";

const FALLBACK =
  "Mình chưa hiểu câu này. Bạn thử hỏi: \"chỗ nào ngập nặng nhất\", \"có bao nhiêu điểm ngập\", \"đi từ A đến B có ngập không\", \"gần [tên chỗ] có ngập không\", \"cách báo ngập\" hoặc \"cách xác minh\" nhé.";

const FAQ_REPORT =
  "Để báo điểm ngập:\n1) Bấm nút \"+ Báo điểm ngập\" ở góc dưới phải bản đồ.\n2) Bấm vào vị trí ngập trên bản đồ (ghim đỏ sẽ rơi đúng chỗ).\n3) Nhập mực nước ước lượng (cm), mô tả, kèm ảnh nếu có.\n4) Bấm Gửi. Báo cáo của bạn sẽ hiện lên bản đồ cho mọi người cùng thấy.";

const FAQ_VERIFY =
  "Mỗi báo cáo đều có nút xác minh: bấm ĐÚNG nếu bạn thấy chỗ đó ngập thật, bấm SAI nếu không ngập hoặc sai vị trí. Mỗi người chỉ được 1 phiếu cho 1 báo cáo, đổi phiếu lúc nào cũng được. Điểm nào bị nhiều phiếu SAI sẽ tự động ẩn và gắn cờ cảnh báo. Tác giả không tự xác minh báo cáo của mình được.";

const FAQ_APP =
  "Đây là Bản đồ điểm ngập do người dân báo: người đi đường báo điểm ngập kèm ảnh và mực nước ước lượng, bản đồ hiển thị theo thời gian, điểm cũ tự mờ dần. Ngoài ra app còn có tìm đường tránh ngập, quán ăn gần đó, mua đồ đi mưa và giữ hàng 30 phút, cùng tab AI & An ninh để xem vùng ngập và độ tin cậy.";

const FAQ_SHOP =
  "Bạn cần đồ đi mưa? Mở tab \"Mua nhanh\" ở sidebar: có áo mưa, ô, ủng, túi chống nước... Bấm \"Giữ hàng 30 phút\" rồi tới điểm lấy đọc tên là lấy ngay, không cần xếp hàng. Có 3 điểm lấy: chợ Bình Tây (Quận 6), ngã tư Sở (Hà Nội), cầu Rồng (Đà Nẵng), mở 6:00-22:00.";

export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function containsPhrase(haystack: string, phrase: string): boolean {
  return (" " + haystack + " ").includes(" " + phrase + " ");
}

export function detectIntent(text: string): ChatIntent {
  const norm = normalizeText(text);
  let best: ChatIntent = "fallback";
  let bestScore = 0;
  for (const entry of INTENTS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (containsPhrase(norm, kw)) score += 1;
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry.intent;
    }
  }
  return best;
}

function cleanPlace(raw: string): string {
  let s = raw.trim().replace(/[?!.]+$/g, "").trim();
  s = s
    .replace(/\s+(co\s+ngap\s+khong|co\s+ngap|ngap\s+khong|di\s+duong\s+nao|duong\s+nao|the\s+nao)\s*$/i, "")
    .trim();
  return s;
}

function parseRoute(text: string): { from: string; to: string } | null {
  const norm = normalizeText(text);
  const m = norm.match(/\btu\s+(.+?)\s+(?:den|toi)\s+(.+)/);
  if (!m) return null;
  const from = cleanPlace(m[1]);
  const to = cleanPlace(m[2]);
  if (!from || !to) return null;
  return { from, to };
}

function haversineM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

function shortLabel(label: string): string {
  return label.split(",").slice(0, 2).join(",").trim();
}

function getMyPosition(): Promise<{ lat: number; lng: number } | null> {
  if (typeof navigator === "undefined" || !navigator.geolocation) return Promise.resolve(null);
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(null), 8000);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        window.clearTimeout(timer);
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => {
        window.clearTimeout(timer);
        resolve(null);
      },
      { timeout: 7000 },
    );
  });
}

function answerCount(ctx: ChatContext): ChatReply {
  const list = ctx.visibleReports;
  const nang = list.filter((r) => severityOf(r.waterLevelCm).key === "nang").length;
  const vua = list.filter((r) => severityOf(r.waterLevelCm).key === "vua").length;
  const nhe = list.filter((r) => severityOf(r.waterLevelCm).key === "nhe").length;
  const latest = [...list].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
  let text = `Hiện có ${list.length} điểm ngập đang hoạt động: ${nang} điểm nặng, ${vua} điểm vừa, ${nhe} điểm nhẹ.`;
  if (latest) {
    text += ` Điểm mới nhất tại ${latest.address} (${latest.waterLevelCm}cm), ${timeAgo(latest.createdAt)}.`;
  }
  return { text };
}

function answerWorst(ctx: ChatContext): ChatReply {
  const top = [...ctx.visibleReports].sort((a, b) => b.waterLevelCm - a.waterLevelCm).slice(0, 3);
  if (!top.length) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
  const lines = top.map(
    (r, i) =>
      `${i + 1}. ${r.address} — ${r.waterLevelCm}cm (${severityOf(r.waterLevelCm).label}), ${r.confirmCount} xác nhận đúng / ${r.disputeCount} phản đối, ${timeAgo(r.createdAt)}`,
  );
  const first = top[0];
  return {
    text: `Điểm ngập nặng nhất hiện tại:\n${lines.join("\n")}`,
    action: { focusId: first.id, focusLatLng: [first.latitude, first.longitude] },
  };
}

function answerList(ctx: ChatContext): ChatReply {
  const list = [...ctx.visibleReports]
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))
    .slice(0, 5);
  if (!list.length) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
  const lines = list.map(
    (r) => `- ${r.address} — ${r.waterLevelCm}cm (${severityOf(r.waterLevelCm).label}), ${timeAgo(r.createdAt)}`,
  );
  return {
    text: `5 điểm ngập mới nhất:\n${lines.join("\n")}`,
    action: { focusId: list[0].id, focusLatLng: [list[0].latitude, list[0].longitude] },
  };
}

function nearestAnswer(lat: number, lng: number, label: string, ctx: ChatContext): ChatReply {
  const withDist = ctx.visibleReports.map((r) => ({
    r,
    d: haversineM(lat, lng, r.latitude, r.longitude),
  }));
  withDist.sort((a, b) => a.d - b.d);
  const near = withDist.slice(0, 3);
  if (!near.length) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
  const lines = near.map(
    (x, i) =>
      `${i + 1}. ${x.r.address} — ${x.r.waterLevelCm}cm (${severityOf(x.r.waterLevelCm).label}), cách ${(x.d / 1000).toFixed(1)}km, ${timeAgo(x.r.createdAt)}`,
  );
  const first = near[0].r;
  return {
    text: `3 điểm ngập gần ${label} nhất:\n${lines.join("\n")}`,
    action: { focusId: first.id, focusLatLng: [first.latitude, first.longitude] },
  };
}

async function answerNear(text: string, ctx: ChatContext): Promise<ChatReply> {
  const norm = normalizeText(text);
  const m = norm.match(/gan\s+(.+)/);
  const place = m ? cleanPlace(m[1]) : "";
  if (place && place !== "toi" && place !== "day") {
    let point: GeoPoint | null = null;
    try {
      const res = await geocode(place);
      point = res[0] ?? null;
    } catch {
      point = null;
    }
    if (!point) {
      return { text: `Mình chưa tìm được "${place}". Bạn thử ghi tên đường/quận rõ hơn nhé, ví dụ "chợ Bình Tây, Quận 6".` };
    }
    return nearestAnswer(point.lat, point.lng, shortLabel(point.label), ctx);
  }
  const pos = await getMyPosition();
  if (!pos) {
    return {
      text: "Mình chưa lấy được vị trí của bạn. Bạn ghi tên chỗ bạn đang đứng nhé, ví dụ \"gần chợ Bình Tây\". Hoặc bấm \"Vị trí của tôi\" ở tab Tìm đường.",
    };
  }
  return nearestAnswer(pos.lat, pos.lng, "vị trí của bạn", ctx);
}

async function answerRoute(fromName: string, toName: string, ctx: ChatContext): Promise<ChatReply> {
  let from: GeoPoint;
  let to: GeoPoint;
  try {
    const fromRes = await geocode(fromName);
    const toRes = await geocode(toName);
    if (!fromRes.length) {
      return { text: `Mình chưa tìm được địa chỉ "${fromName}". Bạn thử ghi rõ hơn nhé, ví dụ "chợ Bình Tây, Quận 6".` };
    }
    if (!toRes.length) {
      return { text: `Mình chưa tìm được địa chỉ "${toName}". Bạn thử ghi rõ hơn nhé.` };
    }
    from = fromRes[0];
    to = toRes[0];
  } catch {
    return { text: "Chưa tra được địa chỉ lúc này, bạn thử lại sau nhé." };
  }
  let routes;
  try {
    routes = await getRoutes(from, to, "driving");
  } catch {
    return { text: "Chưa tìm được đường đi lúc này, bạn thử lại sau nhé." };
  }
  if (!routes.length) {
    return { text: `Không tìm được đường từ ${shortLabel(from.label)} đến ${shortLabel(to.label)}.` };
  }
  const ranked = rankRoutes(routes, ctx.visibleReports);
  const best = ranked.find((r) => r.isBest) ?? ranked[0];
  const km = (best.distanceM / 1000).toFixed(1);
  const mins = Math.round(best.durationS / 60);
  let text = `Đường tốt nhất từ ${shortLabel(from.label)} đến ${shortLabel(to.label)}: ${km}km, khoảng ${mins} phút.`;
  if (best.crossed.length === 0) {
    text += " Đường này tránh được các điểm ngập đã báo.";
  } else {
    const names = best.crossed
      .slice(0, 3)
      .map((r) => `${r.address} (${r.waterLevelCm}cm)`)
      .join(", ");
    text += ` Lưu ý: đường này đi qua ${best.crossed.length} điểm ngập: ${names}.`;
    const alt = ranked.find((r) => r !== best && r.crossed.length === 0);
    if (alt) text += " Có đường khác tránh được ngập, bạn xem tab Tìm đường để so sánh nhé.";
  }
  return { text, action: { routeFrom: from, routeTo: to } };
}

export async function answerChat(text: string, ctx: ChatContext): Promise<ChatReply> {
  const trimmed = text.trim();
  if (!trimmed) return { text: "Bạn hỏi mình gì nào?" };
  const route = parseRoute(trimmed);
  if (route) return answerRoute(route.from, route.to, ctx);
  const intent = detectIntent(trimmed);
  switch (intent) {
    case "greeting":
    case "help":
      return { text: GREETING };
    case "flood_count":
      return answerCount(ctx);
    case "flood_worst":
      return answerWorst(ctx);
    case "flood_list":
      return answerList(ctx);
    case "flood_near":
      return answerNear(trimmed, ctx);
    case "flood_route":
      return {
        text: "Để mình kiểm tra đường có ngập không, bạn ghi rõ điểm đi và điểm đến nhé, ví dụ: \"đi từ chợ Bình Tây đến cầu Rồng có ngập không\".",
      };
    case "how_report":
      return { text: FAQ_REPORT };
    case "how_verify":
      return { text: FAQ_VERIFY };
    case "how_app":
      return { text: FAQ_APP };
    case "shop":
      return { text: FAQ_SHOP };
    case "thanks":
      return { text: "Không có gì! Cần gì cứ hỏi mình nhé." };
    default:
      return { text: FALLBACK };
  }
}
