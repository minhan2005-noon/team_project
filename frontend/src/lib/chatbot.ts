/* Tro ly chat cho ban do diem ngap.
   - Khong dung LLM ben ngoai. Y dinh duoc nhan dien bang 2 lop: (1) mo hinh
     Naive Bayes huan luyen tren 100k+ cau hoi mau tong hop (xem
     AI/train_chatbot.py, chatbot-model.json) — lop chinh; (2) tu khoa co
     trong so + tap vi du (INTENTS) lam du phong khi model khong chac.
   - Tra loi bang DU LIEU THAT: danh sach bao cao dang hien, duong di OSRM,
     dinh vi Nominatim, quan an Overpass. Khong bia so lieu.
   - Cau hoi ve duong di: tach "tu X den Y", geocode 2 dau, lay duong OSRM,
     cham diem tranh ngap roi tra loi + tra ve action de FloodApp hien len ban do.
   - Nho ngu canh hoi thoai: answerChat nhan them ChatMemory (dia diem/y dinh/
     bao cao/duong di cua luot truoc) va tra ve memory moi trong ChatReply;
     cau hoi tiep kieu "con o do thi sao" dung lai du lieu luot truoc. */

import type { StoredReport } from "./reports";
import { severityOf, timeAgo } from "./flood";
import { geocode, getRoutes, rankRoutes, type GeoPoint } from "./routing";
import { fetchEateries } from "./eateries";
import MODEL_JSON from "./chatbot-model.json";

interface ChatbotModel {
  version: string;
  intents: string[];
  priors: Record<string, number>;
  default_logprob: Record<string, number>;
  features: Record<string, Record<string, number>>;
  examples: number;
  heldout_accuracy: number;
}
const MODEL = MODEL_JSON as unknown as ChatbotModel;

/* Trich dac trung giong het phia train (train_chatbot.py): token + bigram
   ke nhau tren cau da chuan hoa. */
function extractFeatures(norm: string): string[] {
  const tokens = norm.split(" ").filter(Boolean);
  const feats = [...tokens];
  for (let i = 0; i < tokens.length - 1; i++) feats.push(tokens[i] + " " + tokens[i + 1]);
  return feats;
}

/* Phan lop Naive Bayes: chon y dinh co tong log-xac suat cao nhat.
   Tra null khi do tin cay (softmax) thap — luc do dung luat tu khoa. */
function classifyWithModel(text: string): { intent: ChatIntent; confidence: number } | null {
  const feats = extractFeatures(normalizeText(text));
  if (!feats.length) return null;
  let best: string | null = null;
  let bestScore = -Infinity;
  const scores: Record<string, number> = {};
  for (const intent of MODEL.intents) {
    let score = MODEL.priors[intent] ?? 0;
    const table = MODEL.features[intent] ?? {};
    const def = MODEL.default_logprob[intent] ?? -12;
    for (const f of feats) score += table[f] ?? def;
    scores[intent] = score;
    if (score > bestScore) {
      bestScore = score;
      best = intent;
    }
  }
  if (!best) return null;
  let denom = 0;
  for (const s of Object.values(scores)) denom += Math.exp(s - bestScore);
  const confidence = denom > 0 ? 1 / denom : 0;
  if (confidence < 0.5) return null;
  if (!INTENTS.some((e) => e.intent === best)) return null;
  return { intent: best as ChatIntent, confidence };
}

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

/* Bo nho hoi thoai giua cac luot chat: noi dung vua hoi de cau hoi tiep
   theo dang "con o do thi sao" hieu duoc "do" la cho nao. */
export interface ChatMemory {
  lastIntent?: ChatIntent;
  lastPlace?: string;
  lastPlaceLatLng?: [number, number];
  lastReportId?: string;
  lastRoute?: { from: string; to: string };
}

export interface ChatReply {
  text: string;
  action?: ChatAction;
  memory?: ChatMemory;
  /* Nguon tra loi: "llm" (Groq qua /api/chat) hay "local" (bot Naive
     Bayes + mau cau co san). Panel ghi vao log chat de train bot sau. */
  source?: "llm" | "local";
}

export type ChatIntent =
  | "greeting"
  | "help"
  | "flood_count"
  | "flood_worst"
  | "flood_latest"
  | "flood_list"
  | "flood_route"
  | "flood_route_to"
  | "flood_near"
  | "flood_safety"
  | "my_reports"
  | "how_report"
  | "how_verify"
  | "how_app"
  | "shop"
  | "thanks"
  | "flood_hotspot"
  | "flood_area"
  | "route_compare"
  | "eatery_near"
  | "flood_water"
  | "flood_forecast"
  | "drain_estimate"
  | "how_onsite"
  | "out_of_scope"
  | "fallback";

/* Bang y dinh: tu khoa co trong so + vi du cau hoi (tap huan luyen).
   Trong so: cum tu dac trung 3 diem, cum thuong 2 diem, tu don 1 diem.
   Vi du: "gan cho" (3) thang "co ngap khong" (1) nen cau "gan cho Binh Tay
   co ngap khong" duoc nhan la hoi diem gan, khong nham sang hoi duong. */
const INTENTS: { intent: ChatIntent; keywords: { text: string; weight: number }[]; examples: string[] }[] = [
  {
    intent: "greeting",
    keywords: [
      { text: "xin chao", weight: 3 },
      { text: "hello", weight: 2 },
      { text: "chao", weight: 1 },
      { text: "hi", weight: 1 },
      { text: "hey", weight: 1 },
    ],
    examples: ["chao", "hello", "xin chao bot"],
  },
  {
    intent: "help",
    keywords: [
      { text: "lam duoc gi", weight: 3 },
      { text: "huong dan", weight: 2 },
      { text: "chuc nang", weight: 2 },
      { text: "ho tro", weight: 2 },
      { text: "giup", weight: 1 },
    ],
    examples: ["ban giup duoc gi", "huong dan su dung", "bot lam duoc gi"],
  },
  {
    intent: "flood_near",
    keywords: [
      { text: "gan toi", weight: 3 },
      { text: "gan cho", weight: 3 },
      { text: "quanh day", weight: 2 },
      { text: "gan day", weight: 2 },
      { text: "gan khu", weight: 2 },
      { text: "xung quanh", weight: 2 },
      { text: "co ngap khong", weight: 1 },
    ],
    examples: ["gan toi co diem ngap nao khong", "quanh day co ngap khong", "gan cho Binh Tay co ngap khong"],
  },
  {
    intent: "flood_worst",
    keywords: [
      { text: "nang nhat", weight: 3 },
      { text: "sau nhat", weight: 3 },
      { text: "ngap nang", weight: 2 },
      { text: "ngap sau", weight: 2 },
      { text: "cao nhat", weight: 2 },
      { text: "muc nuoc cao", weight: 2 },
      { text: "nguy hiem nhat", weight: 2 },
      { text: "dang bi ngap", weight: 2 },
      { text: "te nhat", weight: 1 },
    ],
    examples: ["cho nao ngap nang nhat", "diem ngap sau nhat o dau", "cho nao ngap nang", "muc nuoc cao nhat o dau"],
  },
  {
    intent: "flood_route",
    keywords: [
      { text: "di tu", weight: 3 },
      { text: "duong tu", weight: 3 },
      { text: "di duong nao", weight: 3 },
      { text: "tranh ngap", weight: 2 },
      { text: "lo trinh", weight: 2 },
      { text: "duong di", weight: 2 },
      { text: "di duong", weight: 2 },
      { text: "di xe", weight: 2 },
      { text: "co ngap khong", weight: 1 },
    ],
    examples: [
      "di tu cho Binh Tay den cau Rong co ngap khong",
      "tu quan 6 den quan 1 di duong nao tranh ngap",
      "di tu Nha Trang den Da Nang co ngap khong",
    ],
  },
  {
    intent: "flood_route_to",
    keywords: [
      { text: "chi duong tranh ngap toi", weight: 3 },
      { text: "chi duong toi", weight: 3 },
      { text: "chi duong den", weight: 3 },
      { text: "chi duong tranh ngap", weight: 2 },
      { text: "duong toi", weight: 2 },
      { text: "di toi", weight: 2 },
    ],
    examples: [
      "chi duong tranh ngap toi cho Binh Tay",
      "chi duong toi cho Binh Tay",
      "di toi cho Binh Tay",
    ],
  },
  {
    intent: "flood_latest",
    keywords: [
      { text: "moi nhat", weight: 3 },
      { text: "diem ngap moi", weight: 3 },
      { text: "vua moi", weight: 2 },
      { text: "moi bao", weight: 2 },
      { text: "vua bao", weight: 2 },
      { text: "hom nay ngap", weight: 2 },
      { text: "ngap hom nay", weight: 2 },
      { text: "ngap moi", weight: 2 },
      { text: "hom nay co ngap", weight: 1 },
      { text: "hom nay", weight: 1 },
    ],
    examples: ["hom nay co diem ngap moi nao", "diem ngap moi nhat hom nay", "vua co diem ngap moi nao khong"],
  },
  {
    intent: "flood_safety",
    keywords: [
      { text: "chet may", weight: 3 },
      { text: "xe chet may", weight: 3 },
      { text: "an toan", weight: 2 },
      { text: "di qua ngap", weight: 2 },
      { text: "qua cho ngap", weight: 2 },
      { text: "co nen di", weight: 2 },
      { text: "loi nuoc", weight: 2 },
      { text: "co sao khong", weight: 2 },
      { text: "nguy hiem", weight: 1 },
    ],
    examples: ["di qua cho ngap co an toan khong", "xe chet may giua cho ngap thi lam sao", "nuoc ngap sau co nen di qua khong"],
  },
  {
    intent: "my_reports",
    keywords: [
      { text: "bao cao cua toi", weight: 3 },
      { text: "bao cao cua minh", weight: 3 },
      { text: "bao cao toi gui", weight: 3 },
      { text: "trang thai bao cao", weight: 3 },
      { text: "bao cao cua toi dau", weight: 3 },
      { text: "bao cao cua t", weight: 2 },
      { text: "bao cao cua ban", weight: 2 },
    ],
    examples: ["bao cao cua toi the nao", "trang thai bao cao cua toi", "bao cao toi gui dau roi"],
  },
  {
    intent: "flood_count",
    keywords: [
      { text: "co bao nhieu", weight: 3 },
      { text: "so diem ngap", weight: 3 },
      { text: "bao nhieu", weight: 2 },
      { text: "may diem", weight: 2 },
      { text: "tong so", weight: 2 },
    ],
    examples: ["co bao nhieu diem ngap", "tong so diem ngap la bao nhieu", "may diem ngap nang"],
  },
  {
    intent: "flood_list",
    keywords: [
      { text: "cac diem ngap", weight: 3 },
      { text: "liet ke", weight: 2 },
      { text: "danh sach", weight: 2 },
      { text: "cho nao ngap", weight: 2 },
      { text: "o dau ngap", weight: 2 },
      { text: "nhung cho ngap", weight: 2 },
    ],
    examples: ["liet ke cac diem ngap", "cho nao dang ngap", "danh sach diem ngap"],
  },
  {
    intent: "how_report",
    keywords: [
      { text: "cach bao", weight: 3 },
      { text: "lam sao bao", weight: 3 },
      { text: "bao ngap", weight: 2 },
      { text: "gui bao cao", weight: 2 },
      { text: "them diem ngap", weight: 2 },
      { text: "gui diem ngap", weight: 2 },
      { text: "them bao cao", weight: 2 },
      { text: "bao cao", weight: 1 },
    ],
    examples: ["lam sao de bao diem ngap", "cach bao cao diem ngap", "muon bao ngap thi lam sao"],
  },
  {
    intent: "how_verify",
    keywords: [
      { text: "xac minh", weight: 2 },
      { text: "xac thuc", weight: 2 },
      { text: "kiem chung", weight: 2 },
      { text: "dung sai", weight: 2 },
      { text: "binh chon", weight: 2 },
    ],
    examples: ["lam sao xac minh bao cao", "xac minh dung sai the nao", "cach xac thuc diem ngap"],
  },
  {
    intent: "how_app",
    keywords: [
      { text: "app de lam gi", weight: 3 },
      { text: "app nay", weight: 2 },
      { text: "ung dung nay", weight: 2 },
      { text: "gioi thieu", weight: 2 },
    ],
    examples: ["app nay de lam gi", "ung dung nay co gi", "gioi thieu ve app"],
  },
  {
    intent: "shop",
    keywords: [
      { text: "ao mua", weight: 3 },
      { text: "o du", weight: 2 },
      { text: "ung di mua", weight: 2 },
      { text: "diem lay", weight: 2 },
      { text: "lay do", weight: 2 },
      { text: "giu hang", weight: 2 },
      { text: "do di mua", weight: 2 },
      { text: "mua", weight: 1 },
    ],
    examples: ["mua ao mua o dau", "diem lay do o dau", "co ban ao mua khong"],
  },
  {
    intent: "thanks",
    keywords: [
      { text: "cam on", weight: 3 },
      { text: "thank", weight: 2 },
      { text: "ok roi", weight: 2 },
      { text: "duoc roi", weight: 2 },
    ],
    examples: ["cam on", "thanks", "ok roi"],
  },
  {
    intent: "flood_hotspot",
    keywords: [
      { text: "cum ngap", weight: 3 },
      { text: "vung nao ngap", weight: 3 },
      { text: "ngap tap trung", weight: 3 },
      { text: "ngap nhieu nhat", weight: 2 },
      { text: "ngap dien rong", weight: 2 },
      { text: "tap trung", weight: 1 },
    ],
    examples: ["vung nao ngap nhieu nhat", "cum ngap o dau", "khu vuc nao ngap tap trung nhat"],
  },
  {
    intent: "flood_area",
    keywords: [
      { text: "tinh hinh ngap", weight: 3 },
      { text: "danh sach ngap o", weight: 3 },
      { text: "ngap o", weight: 2 },
      { text: "vung ngap", weight: 2 },
      { text: "ngap cho nao", weight: 1 },
    ],
    examples: ["quan 6 ngap cho nao", "tinh hinh ngap o quan 1", "danh sach ngap o quan 6", "quan 6", "quan 1"],
  },
  {
    intent: "route_compare",
    keywords: [
      { text: "di bo hay", weight: 3 },
      { text: "di bo voi", weight: 3 },
      { text: "so sanh di bo", weight: 3 },
      { text: "nen di bo hay", weight: 3 },
      { text: "di bo hay di xe", weight: 3 },
      { text: "di xe hay di bo", weight: 3 },
    ],
    examples: ["di bo hay di xe tu cho Binh Tay den cau Rong", "tu quan 6 den quan 1 nen di bo hay di xe"],
  },
  {
    intent: "eatery_near",
    keywords: [
      { text: "quan an", weight: 3 },
      { text: "quan cafe", weight: 3 },
      { text: "quan pho", weight: 3 },
      { text: "quan com", weight: 3 },
      { text: "quan bun", weight: 3 },
      { text: "quan chao", weight: 3 },
      { text: "quan oc", weight: 3 },
      { text: "tra sua", weight: 2 },
      { text: "an vat", weight: 2 },
      { text: "tiem banh", weight: 2 },
      { text: "an gi", weight: 2 },
      { text: "cho an", weight: 2 },
      { text: "quan ngon", weight: 2 },
      { text: "an o dau", weight: 2 },
    ],
    examples: ["quan an gan cho Binh Tay", "gan day co quan an nao khong", "quan cafe gan cau Rong"],
  },
  {
    intent: "flood_water",
    keywords: [
      { text: "muc nuoc", weight: 3 },
      { text: "ngap sau bao nhieu", weight: 3 },
      { text: "nuoc sau", weight: 2 },
      { text: "sau bao nhieu", weight: 2 },
      { text: "bao nhieu cm", weight: 2 },
      { text: "do sau", weight: 2 },
    ],
    examples: ["muc nuoc o cho Binh Tay bao nhieu", "cho Binh Tay ngap sau bao nhieu cm", "nuoc o cau Rong sau bao nhieu"],
  },
  {
    intent: "flood_forecast",
    keywords: [
      { text: "ngay mai", weight: 3 },
      { text: "tuan sau", weight: 3 },
      { text: "mai", weight: 2 },
    ],
    examples: ["mai co ngap khong", "ngay mai co ngap khong", "tuan sau co ngap khong"],
  },
  {
    intent: "drain_estimate",
    keywords: [
      { text: "nuoc rut", weight: 3 },
      { text: "het ngap", weight: 3 },
      { text: "bao lau", weight: 2 },
      { text: "may tieng", weight: 2 },
      { text: "chung nao", weight: 2 },
      { text: "khi nao di duoc", weight: 3 },
    ],
    examples: ["bao lau thi nuoc rut", "may tieng nua het ngap", "khi nao cho Binh Tay di duoc"],
  },
  {
    intent: "how_onsite",
    keywords: [
      { text: "xac nhan tai cho", weight: 3 },
      { text: "bao nhanh", weight: 3 },
      { text: "giong noi", weight: 3 },
      { text: "giu de noi", weight: 3 },
      { text: "1 cham", weight: 2 },
    ],
    examples: ["xac nhan tai cho la gi", "bao nhanh 1 cham o dau", "cach bao ngap bang giong noi"],
  },
  {
    intent: "out_of_scope",
    keywords: [
      { text: "thoi tiet", weight: 3 },
      { text: "troi mua", weight: 3 },
      { text: "may gio", weight: 3 },
      { text: "gia xang", weight: 3 },
      { text: "ket xe", weight: 3 },
      { text: "tai sao", weight: 3 },
      { text: "ai lam", weight: 2 },
    ],
    examples: ["thoi tiet hom nay the nao", "may gio roi", "ket xe khong", "hom nay troi mua khong"],
  },
];

export const SUGGESTIONS = [
  "Chỗ nào ngập nặng nhất?",
  "Hôm nay có điểm ngập mới nào?",
  "Đi từ chợ Bình Tây đến cầu Rồng có ngập không?",
  "Gần chợ Bình Tây có ngập không?",
  "Đi qua chỗ ngập có an toàn không?",
  "Cách báo ngập",
  "Cách xác minh báo cáo",
  "Báo cáo của tôi thế nào?",
  "Vùng nào ngập nhiều nhất?",
  "Quận 6 ngập chỗ nào?",
  "Đi bộ hay đi xe từ chợ Bình Tây đến cầu Rồng?",
  "Quán ăn gần chợ Bình Tây?",
  "Mực nước ở chợ Bình Tây bao nhiêu?",
  "Chỉ đường tránh ngập tới chợ Bình Tây",
];

const GREETING =
  "Chào bạn! Mình là trợ lý bản đồ ngập. Bạn có thể hỏi mình: \"chỗ nào ngập nặng nhất\", \"hôm nay có điểm ngập mới nào\", \"đi từ chợ Bình Tây đến cầu Rồng có ngập không\", \"chỉ đường tránh ngập tới chợ Bình Tây\", \"đi bộ hay đi xe thì ít ngập hơn\", \"quận 6 ngập chỗ nào\", \"vùng nào ngập nhiều nhất\", \"quán ăn gần chợ Bình Tây\", \"mực nước ở chợ Bình Tây bao nhiêu\", \"đi qua chỗ ngập có an toàn không\", \"báo cáo của tôi thế nào\", hoặc \"cách báo ngập\", \"cách xác minh\".";

const FALLBACK =
  "Mình chưa hiểu câu này. Bạn thử hỏi: \"chỗ nào ngập nặng nhất\", \"quận 6 ngập chỗ nào\" hoặc \"đi từ A đến B có ngập không\" nhé.";

const FAQ_REPORT =
  "Để báo điểm ngập (không cần đăng nhập):\n1) Bấm nút \"+ Báo điểm ngập\" ở góc dưới phải bản đồ (hoặc \"Báo nhanh\" 1 chạm).\n2) Bấm vào vị trí ngập trên bản đồ, nhập mực nước ước lượng (cm) hoặc giữ nút micro để nói.\n3) Bấm Gửi. Báo cáo sẽ vào hàng đợi để quản trị viên duyệt rồi mới hiển thị công khai trên bản đồ.";

const FAQ_ONSITE =
  "Tính năng hỗ trợ ngoài hiện trường:\n- Xác nhận tại chỗ (GPS <= 200 m): đứng gần điểm ngập, bấm \"Đúng, đang ngập ở đây\" hoặc \"Đã rút rồi\" (ẩn danh, không cần đăng nhập).\n- Báo nhanh 1 chạm: tự lấy GPS, mức nước mặc định 15 cm để gửi nhanh khi đang mưa.\n- Báo bằng giọng nói: giữ nút micro và nói tên đường + mức nước (vd: \"Hậu Giang ngập 30 cm\").";

const FAQ_VERIFY =
  "Mỗi báo cáo đều có nút xác minh: bấm ĐÚNG nếu bạn thấy chỗ đó ngập thật, bấm SAI nếu không ngập hoặc sai vị trí. Mỗi người chỉ được 1 phiếu cho 1 báo cáo, đổi phiếu lúc nào cũng được. Điểm nào bị nhiều phiếu SAI sẽ tự động ẩn và gắn cờ cảnh báo. Tác giả không tự xác minh báo cáo của mình được.";

const FAQ_APP =
  "Đây là Bản đồ điểm ngập do người dân báo: người đi đường báo điểm ngập kèm ảnh và mực nước ước lượng, bản đồ hiển thị theo thời gian, điểm cũ tự mờ dần.";

const FAQ_SHOP =
  "Bạn cần đồ đi mưa? Mở tab \"Mua nhanh\" ở sidebar: có áo mưa, ô, ủng, túi chống nước... Bấm \"Giữ hàng 30 phút\" rồi tới điểm lấy đọc tên là lấy ngay, không cần xếp hàng. Có 3 điểm lấy: chợ Bình Tây (Quận 6), ngã tư Sở (Hà Nội), cầu Rồng (Đà Nẵng), mở 6:00-22:00.";

const FAQ_SAFETY =
  "Đi qua chỗ ngập cần cẩn thận:\n1) Nước sâu trên 30cm (ngang nửa bánh xe máy) thì đừng cố đi qua, quay lại hoặc chờ nước rút.\n2) Xe chết máy giữa chỗ ngập thì đừng đề lại, dắt xe lên chỗ cao rồi mới kiểm tra.\n3) Tránh dây điện rơi và nắp cống bị bật khi nước đục.\n4) Sau khi qua chỗ ngập, bóp phanh vài lần cho khô rồi mới chạy nhanh.\n5) Khẩn cấp thì gọi 115.";

const SYNONYMS: Record<string, string> = {
  lut: "ngap",
  lutloi: "ngap",
  ko: "khong",
  k: "khong",
  khg: "khong",
  kg: "khong",
  dc: "duoc",
  dk: "duoc",
  nc: "nuoc",
  bn: "bao nhieu",
  dg: "duong",
  tphcm: "tp hcm",
  sg: "sai gon",
};

export function normalizeText(text: string): string {
  const base = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\bq\s*([1-9]|1[0-2])\b/g, "quan $1")
    .replace(/\s+/g, " ")
    .trim();
  return base
    .split(" ")
    .filter(Boolean)
    .map((w) => SYNONYMS[w] ?? w)
    .join(" ");
}

function containsPhrase(haystack: string, phrase: string): boolean {
  return (" " + haystack + " ").includes(" " + phrase + " ");
}

/* Khoang cach Levenshtein: dung cho khop mo tu go sai nhe (sai 1 ky tu).
   Chi dung cho tu khoa don dai >= 4 ky tu de tranh nhan nham. */
function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 1) return 2;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

/* Lop 2: luat tu khoa. Tra ve y dinh + diem de lop 1 (model) co the
   so sanh: khi tu khoa khop mot cum dac trung rat ro (diem >= 5) ma
   model chi chac o muc trung binh (< 0.9) thi tin tu khoa — du lieu train
   la tong hop nen co nhung cach noi that no chua thay. */
function scoreKeywords(text: string): { intent: ChatIntent; score: number } {
  const norm = normalizeText(text);
  const words = norm.split(" ").filter(Boolean);
  let best: ChatIntent = "fallback";
  let bestScore = 0;
  for (const entry of INTENTS) {
    let score = 0;
    for (const kw of entry.keywords) {
      if (containsPhrase(norm, kw.text)) {
        score += kw.weight;
      } else if (!kw.text.includes(" ") && kw.text.length >= 4) {
        for (const w of words) {
          if (w.length >= 4 && levenshtein(w, kw.text) <= 1) {
            score += kw.weight * 0.5;
            break;
          }
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      best = entry.intent;
    }
  }
  return { intent: best, score: bestScore };
}

export function detectIntent(text: string): ChatIntent {
  /* Chi duong toi 1 diem (khong co diem di): nhan bang mau cau chac chan
     truoc ca model, vi model cu chua co y dinh nay. */
  if (parseRouteTo(text)) return "flood_route_to";
  /* Chi go ten dia diem (vd "quan 6 ?"): hieu la hoi ngap o khu vuc do.
     Can truoc ca model, vi model chi hoc mau cau co tu "ngap". */
  const barePlace = normalizeText(text).replace(/[?!.]+$/g, "").trim();
  if (barePlace && findKnownPlace(barePlace) === barePlace) return "flood_area";
  /* Lop 1: mo hinh Naive Bayes huan luyen tren 100k+ cau hoi mau. */
  const byModel = classifyWithModel(text);
  const kw = scoreKeywords(text);
  if (byModel) {
    if (
      byModel.intent === "flood_forecast" &&
      findKnownPlace(barePlace) &&
      !containsPhrase(barePlace, "mai") &&
      !containsPhrase(barePlace, "tuan sau")
    ) {
      return "flood_area";
    }
    if (kw.score >= 5 && kw.intent !== byModel.intent && byModel.confidence < 0.9) {
      return kw.intent;
    }
    return byModel.intent;
  }
  /* Model khong chac -> dung luat tu khoa; diem qua thap (chi 1 tu chung
     chung nhu "hom nay") thi tra fallback thay vi doan mo; rieng
     chao/hoi/giup va cam on thi 1 diem la du. */
  if (kw.score < 2 && kw.intent !== "greeting" && kw.intent !== "help" && kw.intent !== "thanks") {
    return "fallback";
  }
  return kw.intent;
}

function cleanPlace(raw: string): string {
  let s = raw.trim().replace(/[?!.]+$/g, "").trim();
  s = s
    .replace(/\s+(co\s+ngap\s+khong|co\s+ngap|ngap\s+khong|di\s+duong\s+nao|duong\s+nao|the\s+nao|thi\s+sao|ra\s+sao)\s*$/i, "")
    .trim();
  return s;
}

function parseRoute(text: string): { from: string; to: string } | null {
  const norm = normalizeText(text);
  const m = norm.match(/\btu\s+(.+?)\s+(?:den|toi|sang)\s+(.+)/);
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

/* Khoang thoi gian theo cach nguoi ta hoi: "hom nay" = tu 0h sang nay,
   "hom qua" = ca ngay hom qua, "tuan nay" = 7 ngay, mac dinh = 24 gio qua. */
function timeWindow(text: string): { start: number; end: number; label: string } {
  const norm = normalizeText(text);
  const now = new Date();
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  if (
    containsPhrase(norm, "hom qua") ||
    containsPhrase(norm, "toi qua") ||
    containsPhrase(norm, "sang hom qua") ||
    containsPhrase(norm, "chieu hom qua")
  ) {
    const start = new Date(startOfToday);
    start.setDate(start.getDate() - 1);
    return { start: start.getTime(), end: startOfToday.getTime(), label: "hôm qua" };
  }
  if (containsPhrase(norm, "tuan nay")) {
    return { start: Date.now() - 7 * 24 * 60 * 60 * 1000, end: Date.now(), label: "tuần này" };
  }
  if (
    containsPhrase(norm, "hom nay") ||
    containsPhrase(norm, "sang nay") ||
    containsPhrase(norm, "chieu nay") ||
    containsPhrase(norm, "toi nay") ||
    containsPhrase(norm, "ngay hom nay")
  ) {
    return { start: startOfToday.getTime(), end: Date.now(), label: "hôm nay" };
  }
  return { start: Date.now() - 24 * 60 * 60 * 1000, end: Date.now(), label: "24 giờ qua" };
}

function answerLatest(text: string, ctx: ChatContext): ChatReply {
  const win = timeWindow(text);
  const day = [...ctx.visibleReports]
    .filter((r) => {
      const t = +new Date(r.createdAt);
      return t >= win.start && t <= win.end;
    })
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  if (!day.length) {
    const latest = [...ctx.visibleReports].sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt))[0];
    if (!latest) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
    return {
      text: `${win.label === "24 giờ qua" ? "Trong 24 giờ qua" : win.label} chưa có báo cáo ngập mới. Điểm mới nhất là ${latest.address} (${latest.waterLevelCm}cm), ${timeAgo(latest.createdAt)}.`,
      action: { focusId: latest.id, focusLatLng: [latest.latitude, latest.longitude] },
    };
  }
  const lines = day
    .slice(0, 5)
    .map((r) => `- ${r.address} — ${r.waterLevelCm}cm (${severityOf(r.waterLevelCm).label}), ${timeAgo(r.createdAt)}`);
  return {
    text: `${win.label === "24 giờ qua" ? "Trong 24 giờ qua" : win.label} có ${day.length} điểm ngập mới:\n${lines.join("\n")}`,
    action: { focusId: day[0].id, focusLatLng: [day[0].latitude, day[0].longitude] },
  };
}

/* Dia danh quen thuoc (dang da chuan hoa, khong dau) de nhan dien khu vuc
   trong cau hoi — cung danh sach dia danh dung de sinh du lieu train. */
const KNOWN_PLACES = [
  "cho binh tay", "cau rong", "nga tu so", "cho ben thanh", "ho guom",
  "cau sai gon", "ben xe mien dong", "san bay tan son nhat",
  "cong vien le van tam", "dai hoc bach khoa", "quan 1", "quan 3",
  "quan 5", "quan 6", "quan 10", "quan 11", "quan tan binh",
  "quan binh thanh", "quan go vap", "thanh pho thu duc", "quan ba dinh",
  "quan hoan kiem", "quan dong da", "quan cau giay", "quan hai chau",
  "quan son tra", "quan ngu hanh son", "pho nguyen hue", "duong hau giang",
  "duong minh phung", "duong nguyen trai", "duong le loi",
  "duong tran hung dao", "ben bach dang", "cho an dong", "cho tan dinh",
  "cau thu thiem", "ham thu thiem", "quan 4", "quan 7", "quan 8",
  "quan 12", "quan binh tan", "quan phu nhuan", "huyen binh chanh",
  "quan long bien", "quan thanh xuan", "quan hoang mai",
  "quan lien chieu", "quan cam le", "pho co hoi an",
];

function findKnownPlace(norm: string): string | null {
  let best: string | null = null;
  for (const p of KNOWN_PLACES) {
    if (containsPhrase(norm, p) && (!best || p.length > best.length)) best = p;
  }
  return best;
}

function answerHotspot(ctx: ChatContext): ChatReply {
  const list = ctx.visibleReports;
  if (!list.length) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
  const visited = new Set<number>();
  const clusters: StoredReport[][] = [];
  for (let i = 0; i < list.length; i++) {
    if (visited.has(i)) continue;
    const members = [list[i]];
    visited.add(i);
    for (let j = i + 1; j < list.length; j++) {
      if (visited.has(j)) continue;
      if (haversineM(list[i].latitude, list[i].longitude, list[j].latitude, list[j].longitude) <= 650) {
        members.push(list[j]);
        visited.add(j);
      }
    }
    if (members.length >= 2) clusters.push(members);
  }
  if (!clusters.length) {
    return {
      text: "Chưa có cụm ngập tập trung — các điểm ngập đang rải rác. Hỏi mình \"chỗ nào ngập nặng nhất\" để xem điểm nặng nhất nhé.",
    };
  }
  const worstOf = (members: StoredReport[]) =>
    [...members].sort((a, b) => b.waterLevelCm - a.waterLevelCm)[0];
  clusters.sort(
    (a, b) =>
      b.length - a.length || worstOf(b).waterLevelCm - worstOf(a).waterLevelCm,
  );
  const lines = clusters.slice(0, 3).map((members, i) => {
    const worst = worstOf(members);
    return `${i + 1}. Quanh ${worst.address} — ${members.length} điểm, sâu nhất ${worst.waterLevelCm}cm (${severityOf(worst.waterLevelCm).label})`;
  });
  const first = worstOf(clusters[0]);
  return {
    text: `Cụm ngập tập trung nhất hiện tại:\n${lines.join("\n")}`,
    action: { focusId: first.id, focusLatLng: [first.latitude, first.longitude] },
  };
}

async function answerArea(text: string, ctx: ChatContext): Promise<ChatReply> {
  const place = findKnownPlace(normalizeText(text));
  if (!place) {
    return {
      text: "Bạn hỏi khu vực nào? Ghi rõ tên quận hoặc địa điểm nhé, ví dụ \"Quận 6 ngập chỗ nào?\".",
    };
  }
  let point: GeoPoint | null = null;
  try {
    const res = await geocode(place);
    point = res[0] ?? null;
  } catch {
    point = null;
  }
  if (!point) {
    return { text: `Mình chưa tìm được khu vực "${place}" trên bản đồ. Bạn thử ghi tên quận rõ hơn nhé.` };
  }
  const within = ctx.visibleReports
    .map((r) => ({ r, d: haversineM(point.lat, point.lng, r.latitude, r.longitude) }))
    .filter((x) => x.d <= 3000)
    .sort((a, b) => b.r.waterLevelCm - a.r.waterLevelCm);
  if (!within.length) {
    return { text: `Quanh ${shortLabel(point.label)} (trong 3km) hiện chưa có báo cáo ngập nào đang hoạt động.` };
  }
  const lines = within
    .slice(0, 5)
    .map(
      (x) =>
        `- ${x.r.address} — ${x.r.waterLevelCm}cm (${severityOf(x.r.waterLevelCm).label}), cách ${(x.d / 1000).toFixed(1)}km, ${timeAgo(x.r.createdAt)}`,
    );
  const first = within[0].r;
  return {
    text: `Quanh ${shortLabel(point.label)} có ${within.length} điểm ngập trong 3km:\n${lines.join("\n")}`,
    action: { focusId: first.id, focusLatLng: [first.latitude, first.longitude] },
  };
}

async function answerWater(text: string, ctx: ChatContext, mem: ChatMemory): Promise<ChatReply> {
  const norm = normalizeText(text);
  const place = findKnownPlace(norm);
  let lat: number | null = null;
  let lng: number | null = null;
  let label = "";
  if (place) {
    try {
      const res = await geocode(place);
      if (res[0]) {
        lat = res[0].lat;
        lng = res[0].lng;
        label = shortLabel(res[0].label);
      }
    } catch {
      lat = null;
    }
    if (lat == null || lng == null) {
      return { text: `Mình chưa tìm được "${place}" trên bản đồ. Bạn thử ghi tên chỗ rõ hơn nhé.` };
    }
  } else if (mem.lastPlaceLatLng) {
    lat = mem.lastPlaceLatLng[0];
    lng = mem.lastPlaceLatLng[1];
    label = mem.lastPlace ?? "chỗ đó";
  } else {
    return {
      text: "Bạn hỏi mực nước ở chỗ nào? Ghi rõ tên chỗ nhé, ví dụ \"mực nước ở chợ Bình Tây bao nhiêu?\".",
    };
  }
  const near = ctx.visibleReports
    .map((r) => ({ r, d: haversineM(lat as number, lng as number, r.latitude, r.longitude) }))
    .sort((a, b) => a.d - b.d)[0];
  if (!near) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
  const r = near.r;
  return {
    text: `Chỗ ${r.address} ngập ${r.waterLevelCm}cm (${severityOf(r.waterLevelCm).label}), cách ${label} ${(near.d / 1000).toFixed(1)}km, ${r.confirmCount} xác nhận đúng / ${r.disputeCount} phản đối, ${timeAgo(r.createdAt)}.`,
    action: { focusId: r.id, focusLatLng: [r.latitude, r.longitude] },
  };
}

async function answerRouteCompare(fromName: string, toName: string, ctx: ChatContext): Promise<ChatReply> {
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
  const [drive, foot] = await Promise.all([
    getRoutes(from, to, "driving").catch(() => null),
    getRoutes(from, to, "foot").catch(() => null),
  ]);
  if (!drive && !foot) {
    return { text: "Chưa tìm được đường đi lúc này, bạn thử lại sau nhé." };
  }
  const rank = (routes: Awaited<ReturnType<typeof getRoutes>> | null) =>
    routes && routes.length ? rankRoutes(routes, ctx.visibleReports) : null;
  const driveRanked = rank(drive);
  const footRanked = rank(foot);
  const describe = (name: string, ranked: ReturnType<typeof rankRoutes> | null) => {
    if (!ranked || !ranked.length) return null;
    const best = ranked.find((r) => r.isBest) ?? ranked[0];
    const km = (best.distanceM / 1000).toFixed(1);
    const mins = Math.round(best.durationS / 60);
    return { name, km, mins, crossed: best.crossed.length, best };
  };
  const d = describe("Đi xe", driveRanked);
  const f = describe("Đi bộ", footRanked);
  let text = `Từ ${shortLabel(from.label)} đến ${shortLabel(to.label)}:`;
  if (d) text += `\n- Đi xe: ${d.km}km, khoảng ${d.mins} phút, đi qua ${d.crossed} điểm ngập.`;
  if (f) text += `\n- Đi bộ: ${f.km}km, khoảng ${f.mins} phút, đi qua ${f.crossed} điểm ngập.`;
  const both = d && f;
  let pick: { name: string; crossed: number; best: ReturnType<typeof rankRoutes>[number] } | null = null;
  if (both) {
    if (f.crossed !== d.crossed) {
      pick = f.crossed < d.crossed ? f : d;
      text += `\nNên ${pick.name.toLowerCase()} thì ít ngập hơn.`;
    } else {
      pick = f.mins <= d.mins ? f : d;
      text += `\nCả hai đều đi qua ${f.crossed} điểm ngập, ${pick.name.toLowerCase()} thì tới nhanh hơn.`;
    }
  } else if (d || f) {
    pick = (d ?? f) as { name: string; crossed: number; best: ReturnType<typeof rankRoutes>[number] };
  }
  if (!pick) return { text: "Chưa tìm được đường đi lúc này, bạn thử lại sau nhé." };
  return { text, action: { routeFrom: from, routeTo: to } };
}

async function answerEatery(text: string, ctx: ChatContext): Promise<ChatReply> {
  const norm = normalizeText(text);
  const place = findKnownPlace(norm);
  let lat: number | null = null;
  let lng: number | null = null;
  let label = "";
  if (place) {
    try {
      const res = await geocode(place);
      if (res[0]) {
        lat = res[0].lat;
        lng = res[0].lng;
        label = shortLabel(res[0].label);
      }
    } catch {
      lat = null;
    }
    if (lat == null || lng == null) {
      return { text: `Mình chưa tìm được "${place}". Bạn thử ghi tên chỗ rõ hơn nhé.` };
    }
  } else {
    const pos = await getMyPosition();
    if (!pos) {
      return {
        text: "Bạn muốn tìm quán ăn gần chỗ nào? Ghi tên chỗ nhé, ví dụ \"quán ăn gần chợ Bình Tây\".",
      };
    }
    lat = pos.lat;
    lng = pos.lng;
    label = "vị trí của bạn";
  }
  const span = 0.012;
  let eateries;
  try {
    eateries = await fetchEateries([
      [lat - span, lng - span],
      [lat + span, lng + span],
    ]);
  } catch {
    return { text: "Chưa tra được quán ăn lúc này, bạn thử lại sau nhé." };
  }
  if (!eateries.length) {
    return { text: `Gần ${label} mình chưa tìm thấy quán ăn nào trong bán kính khoảng 1km.` };
  }
  const withDist = eateries
    .map((e) => ({ e, d: haversineM(lat as number, lng as number, e.lat, e.lng) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, 5);
  const kindLabel = (kind: string) =>
    kind === "cafe" ? "Cà phê" : kind === "fast_food" ? "Ăn nhanh" : "Quán ăn";
  const lines = withDist.map(
    (x, i) => `${i + 1}. ${x.e.name} (${kindLabel(x.e.kind)}) — cách ${(x.d / 1000).toFixed(1)}km`,
  );
  return { text: `Quán ăn gần ${label} nhất:\n${lines.join("\n")}` };
}

async function answerDrainEstimate(text: string, ctx: ChatContext, mem: ChatMemory): Promise<ChatReply> {
  const norm = normalizeText(text);
  const place = findKnownPlace(norm);
  if (place || mem.lastPlaceLatLng) {
    let lat = mem.lastPlaceLatLng?.[0] ?? null;
    let lng = mem.lastPlaceLatLng?.[1] ?? null;
    let label = mem.lastPlace ?? place ?? "khu vực này";
    if (place) {
      try {
        const res = await geocode(place);
        if (res[0]) {
          lat = res[0].lat;
          lng = res[0].lng;
          label = shortLabel(res[0].label);
        }
      } catch {
        lat = null;
      }
    }
    if (lat != null && lng != null) {
      const near = ctx.visibleReports
        .map((r) => ({ r, d: haversineM(lat as number, lng as number, r.latitude, r.longitude) }))
        .sort((a, b) => a.d - b.d)[0];
      if (!near) return { text: "Hiện chưa có điểm ngập nào đang hoạt động." };
      const r = near.r;
      if (typeof r.estimatedClearInHours === "number") {
        return {
          text: `Tại ${r.address} (gần ${label}), ước tính khoảng ${r.estimatedClearInHours} giờ nữa nước rút, dựa trên lịch sử rút nước thực tế.`,
          action: { focusId: r.id, focusLatLng: [r.latitude, r.longitude] },
        };
      }
      return {
        text: `Điểm ${r.address} (gần ${label}) hiện chưa đủ lịch sử rút nước thực tế để ước lượng thời gian hết ngập.`,
        action: { focusId: r.id, focusLatLng: [r.latitude, r.longitude] },
      };
    }
  }
  const withEst = ctx.visibleReports.filter((r) => typeof r.estimatedClearInHours === "number");
  if (!withEst.length) {
    return {
      text: "Hiện chưa đủ lịch sử rút nước thực tế để ước lượng thời gian hết ngập cho các điểm đang hoạt động.",
    };
  }
  const lines = withEst
    .slice(0, 3)
    .map((r) => `- ${r.address}: ước tính khoảng ${r.estimatedClearInHours} giờ nữa nước rút`);
  return {
    text: `Dự báo rút nước từ lịch sử thực tế:\n${lines.join("\n")}`,
    action: { focusId: withEst[0].id, focusLatLng: [withEst[0].latitude, withEst[0].longitude] },
  };
}

function answerSafety(): ChatReply {
  return { text: FAQ_SAFETY };
}

function answerMyReports(ctx: ChatContext): ChatReply {
  const mine = [...ctx.reports]
    .filter((r) => r.isOwner)
    .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  if (!mine.length) {
    return { text: "Bạn chưa gửi báo cáo ngập nào. Bấm nút \"+ Báo điểm ngập\" ở góc dưới phải bản đồ để báo điểm ngập đầu tiên nhé." };
  }
  const lines = mine.slice(0, 5).map(
    (r) =>
      `- ${r.address} — ${r.waterLevelCm}cm, ${r.confirmCount} xác nhận đúng / ${r.disputeCount} phản đối${r.hidden ? " (đang bị ẩn vì nhiều phản đối)" : ""}${r.status === "RESOLVED" ? " (đã rút nước)" : ""}, ${timeAgo(r.createdAt)}`,
  );
  return {
    text: `Bạn đã gửi ${mine.length} báo cáo:\n${lines.join("\n")}\nMuốn xem chi tiết thì mở tab "Điểm ngập" ở sidebar.`,
    action: { focusId: mine[0].id, focusLatLng: [mine[0].latitude, mine[0].longitude] },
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

/* "Chi duong tranh ngap toi X" / "di toi X" / "chi duong toi X": chi co
   diem den, khong co diem di — diem di mac dinh la vi tri cua nguoi dung.
   Tra ve ten diem den da chuan hoa (khong dau), null neu khong khop mau
   hoac diem den chi la tu chi dinh ("do", "day") cua cau hoi tiep. */
const ROUTE_TO_PLACEHOLDERS = ["do", "day", "cho do", "cho ay", "o do", "noi do", "cho nay", "o day"];

export function parseRouteTo(text: string): string | null {
  const norm = normalizeText(text);
  const patterns = [
    /^chi duong(?: tranh ngap)?\s+(?:toi|den)\s+(.+)$/,
    /^duong(?: tranh ngap)?\s+(?:toi|den)\s+(.+)$/,
    /^di\s+(?:toi|den)\s+(.+)$/,
    /^den\s+(.+)$/,
  ];
  for (const re of patterns) {
    const m = norm.match(re);
    if (!m) continue;
    const place = cleanPlace(m[1]);
    if (!place || ROUTE_TO_PLACEHOLDERS.includes(place)) return null;
    return place;
  }
  return null;
}

/* Diem den da co, diem di lay tu vi tri GPS cua nguoi dung; khong lay
   duoc GPS thi dung dia diem cua luot chat truoc; khong co gi thi hoi
   lai diem di thay vi doan mo. Tra ve giong answerRoute: text + action
   { routeFrom, routeTo } de FloodApp ve tuyen tranh ngap len ban do. */
async function answerRouteTo(place: string, ctx: ChatContext, mem: ChatMemory): Promise<ChatReply> {
  let to: GeoPoint;
  try {
    const toRes = await geocode(place);
    if (!toRes.length) {
      return { text: `Mình chưa tìm được địa chỉ "${place}". Bạn thử ghi rõ hơn nhé, ví dụ "chợ Bình Tây, Quận 6".` };
    }
    to = toRes[0];
  } catch {
    return { text: "Chưa tra được địa chỉ lúc này, bạn thử lại sau nhé." };
  }
  const pos = await getMyPosition().catch(() => null);
  let from: GeoPoint | null = null;
  if (pos) {
    from = { lat: pos.lat, lng: pos.lng, label: "Vị trí của bạn" };
  } else if (mem.lastPlaceLatLng) {
    from = { lat: mem.lastPlaceLatLng[0], lng: mem.lastPlaceLatLng[1], label: mem.lastPlace ?? "chỗ đó" };
  }
  if (!from) {
    return {
      text: `Mình tìm được ${shortLabel(to.label)} rồi, nhưng chưa biết bạn đang ở đâu để tính đường tránh ngập. Bạn đang ở đâu? Ghi "đi từ [chỗ bạn] đến ${shortLabel(to.label)}" hoặc bấm "Vị trí của tôi" ở tab Tìm đường rồi hỏi lại nhé.`,
    };
  }
  return answerRoutePoints(from, to, ctx);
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
  return answerRoutePoints(from, to, ctx);
}

/* Tim duong OSRM giua 2 diem da co toa do, xep hang tranh ngap (vung dem
   Nhe 60m / Vua 100m / Nang 150m, xem routing.ts) roi tra ve tuyen tot
   nhat kem action de FloodApp ve len ban do. */
async function answerRoutePoints(from: GeoPoint, to: GeoPoint, ctx: ChatContext): Promise<ChatReply> {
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

/* Cau hoi tiep kieu "con o do thi sao", "cho do ngap sau bao nhieu",
   "di toi do thi sao": "do" la dia diem / bao cao / duong di cua luot truoc. */
const FOLLOW_UP_PHRASES = [
  "con o do",
  "cho do",
  "o do",
  "noi do",
  "cho ay",
  "o ay",
  "cho do thi sao",
  "con cho do",
  "di toi do",
  "den do",
  "toi do",
  "duong do",
  "di do",
  "o do thi sao",
  "cho do ngap",
  "cho do sau",
];

function isFollowUp(norm: string): boolean {
  return FOLLOW_UP_PHRASES.some((p) => containsPhrase(norm, p));
}

async function resolveFollowUp(norm: string, ctx: ChatContext, mem: ChatMemory): Promise<ChatReply | null> {
  if (!isFollowUp(norm)) return null;
  const depthAsk =
    containsPhrase(norm, "sau") || containsPhrase(norm, "bao nhieu") || containsPhrase(norm, "muc nuoc");
  const routeAsk =
    containsPhrase(norm, "di") ||
    containsPhrase(norm, "duong") ||
    containsPhrase(norm, "den") ||
    containsPhrase(norm, "toi") ||
    containsPhrase(norm, "lo trinh");
  if (depthAsk && mem.lastReportId) {
    const r =
      ctx.reports.find((x) => x.id === mem.lastReportId) ??
      ctx.visibleReports.find((x) => x.id === mem.lastReportId);
    if (r) {
      mem.lastIntent = "flood_worst";
      return {
        text: `Chỗ ${r.address} ngập ${r.waterLevelCm}cm (${severityOf(r.waterLevelCm).label}), ${r.confirmCount} xác nhận đúng / ${r.disputeCount} phản đối, ${timeAgo(r.createdAt)}.${r.hidden ? " Báo cáo này đang bị ẩn vì nhiều phản đối." : ""}`,
        action: { focusId: r.id, focusLatLng: [r.latitude, r.longitude] },
      };
    }
  }
  if (routeAsk && mem.lastRoute) {
    mem.lastIntent = "flood_route";
    return answerRoute(mem.lastRoute.from, mem.lastRoute.to, ctx);
  }
  if (mem.lastPlaceLatLng) {
    mem.lastIntent = "flood_near";
    return nearestAnswer(mem.lastPlaceLatLng[0], mem.lastPlaceLatLng[1], mem.lastPlace ?? "chỗ đó", ctx);
  }
  if (mem.lastRoute) {
    mem.lastIntent = "flood_route";
    return answerRoute(mem.lastRoute.from, mem.lastRoute.to, ctx);
  }
  return null;
}

/* Lop LLM (Groq): chi dung cho cau bot local tra loi khong tot —
   ngoai pham vi, du doan tuong lai, cau giai thich "tai sao / vi sao".
   Goi qua POST /api/chat (server-side, key o bien moi truong, co gioi
   han 10 cau/phut/nguoi). Loi, het han muc hay khong co key deu tra
   null de roi ve tra loi local, chat khong bao gio dut. */
const LLM_QUESTION_HINTS = ["tai sao", "vi sao", "giai thich", "lam sao", "nguyen nhan"];

function needsLLM(intent: ChatIntent, norm: string): boolean {
  if (intent === "out_of_scope" || intent === "flood_forecast" || intent === "fallback") return true;
  return LLM_QUESTION_HINTS.some((h) => norm.includes(h));
}

export function buildLLMContext(ctx: ChatContext): string {
  const top = [...ctx.visibleReports]
    .sort((a, b) => b.waterLevelCm - a.waterLevelCm)
    .slice(0, 8);
  const lines = top.map((r) => {
    const extras: string[] = [];
    if (r.confidenceLevel) extras.push(`tinCay=${r.confidenceLevel}`);
    if (Number.isFinite(r.trustScore)) extras.push(`diem=${r.trustScore}`);
    if (r.riskFlags?.length) extras.push(`co=${r.riskFlags.join(",")}`);
    if (typeof r.onsiteConfirmCount === "number" && r.onsiteConfirmCount > 0) {
      extras.push(`taiCho=${r.onsiteConfirmCount}`);
    }
    if (typeof r.estimatedClearInHours === "number") {
      extras.push(`rutDuKien=${r.estimatedClearInHours}h`);
    }
    const extraStr = extras.length ? ` [${extras.join("; ")}]` : "";
    return `- ${r.address}: ${r.waterLevelCm}cm, ${r.confirmCount} xac nhan dung / ${r.disputeCount} phan doi, ${timeAgo(r.createdAt)}${extraStr}`;
  });
  return [`Tong diem dang hien: ${ctx.visibleReports.length} (tong bao cao: ${ctx.reports.length}).`, ...lines].join("\n");
}

async function askLLM(question: string, intent: ChatIntent, ctx: ChatContext): Promise<string | null> {
  try {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ question, intent, context: buildLLMContext(ctx) }),
      signal: AbortSignal.timeout(20000),
    });
    if (!res.ok) return null;
    const data: unknown = await res.json();
    if (typeof data !== "object" || data === null) return null;
    const d = data as { ok?: unknown; text?: unknown };
    if (d.ok !== true || typeof d.text !== "string") return null;
    const text = d.text.trim();
    return text ? text : null;
  } catch {
    return null;
  }
}

export async function answerChat(text: string, ctx: ChatContext, memory: ChatMemory = {}): Promise<ChatReply> {
  const trimmed = text.trim();
  if (!trimmed) return { text: "Bạn hỏi mình gì nào?", memory };
  const mem: ChatMemory = { ...memory };
  const norm = normalizeText(trimmed);
  const route = parseRoute(trimmed);
  if (route) {
    /* "di bo hay di xe tu A den B" cung khop mau "tu ... den ..." nen phai
       re nhanh sang so sanh 2 che do truoc khi tra loi duong thuong. */
    const compareAsk =
      /di bo/.test(norm) &&
      (/di xe/.test(norm) || /lai xe/.test(norm) || /o to/.test(norm));
    mem.lastRoute = route;
    mem.lastIntent = compareAsk ? "route_compare" : "flood_route";
    const reply = compareAsk
      ? await answerRouteCompare(route.from, route.to, ctx)
      : await answerRoute(route.from, route.to, ctx);
    reply.memory = mem;
    return reply;
  }
  const follow = await resolveFollowUp(norm, ctx, mem);
  if (follow) {
    follow.memory = mem;
    return follow;
  }
  /* Chi duong toi 1 diem: khong co "tu ... den ..." nen parseRoute khong
     bat duoc; xu ly rieng o day (lay GPS lam diem di, ve tuyen len ban do). */
  const routeTo = parseRouteTo(trimmed);
  if (routeTo) {
    mem.lastIntent = "flood_route_to";
    const reply = await answerRouteTo(routeTo, ctx, mem);
    if (reply.action?.routeFrom && reply.action?.routeTo) {
      mem.lastRoute = {
        from: shortLabel(reply.action.routeFrom.label),
        to: shortLabel(reply.action.routeTo.label),
      };
    }
    reply.source = "local";
    reply.memory = mem;
    return reply;
  }
  const intent = detectIntent(trimmed);
  mem.lastIntent = intent;
  let triedLLM = false;
  if (needsLLM(intent, norm)) {
    triedLLM = true;
    const llmText = await askLLM(trimmed, intent, ctx);
    if (llmText) return { text: llmText, memory: mem, source: "llm" };
    /* LLM khong tra loi duoc (chua co key / het han muc / loi mang):
       roi xuong tra loi local nhu cu o switch ben duoi. */
  }
  let reply: ChatReply;
  switch (intent) {
    case "greeting":
    case "help":
      reply = { text: GREETING };
      break;
    case "flood_count":
      reply = answerCount(ctx);
      break;
    case "flood_worst":
      reply = answerWorst(ctx);
      break;
    case "flood_latest":
      reply = answerLatest(trimmed, ctx);
      break;
    case "flood_hotspot":
      reply = answerHotspot(ctx);
      break;
    case "flood_area":
      reply = await answerArea(trimmed, ctx);
      break;
    case "route_compare":
      reply = {
        text: "Để mình so sánh đi bộ với đi xe, bạn ghi rõ điểm đi và điểm đến nhé, ví dụ: \"đi bộ hay đi xe từ chợ Bình Tây đến cầu Rồng?\".",
      };
      break;
    case "eatery_near":
      reply = await answerEatery(trimmed, ctx);
      break;
    case "flood_water":
      reply = await answerWater(trimmed, ctx, mem);
      break;
    case "flood_list":
      reply = answerList(ctx);
      break;
    case "flood_near":
      reply = await answerNear(trimmed, ctx);
      break;
    case "flood_safety":
      reply = answerSafety();
      break;
    case "my_reports":
      reply = answerMyReports(ctx);
      break;
    case "flood_route":
      reply = {
        text: "Để mình kiểm tra đường có ngập không, bạn ghi rõ điểm đi và điểm đến nhé, ví dụ: \"đi từ chợ Bình Tây đến cầu Rồng có ngập không\".",
      };
      break;
    case "how_report":
      reply = { text: FAQ_REPORT };
      break;
    case "how_onsite":
      reply = { text: FAQ_ONSITE };
      break;
    case "drain_estimate":
      reply = await answerDrainEstimate(trimmed, ctx, mem);
      break;
    case "how_verify":
      reply = { text: FAQ_VERIFY };
      break;
    case "how_app":
      reply = { text: FAQ_APP };
      break;
    case "shop":
      reply = { text: FAQ_SHOP };
      break;
    case "thanks":
      reply = { text: "Không có gì! Cần gì cứ hỏi mình nhé." };
      break;
    case "flood_forecast":
      reply = {
        text: "Mình không dự đoán được ngày mai có ngập không, vì mình chỉ biết các điểm ngập đã có người báo. Bạn xem bản đồ hoặc hỏi mình \"chỗ nào đang ngập\" nhé.",
      };
      break;
    default: {
      /* Bot local khong hieu cau nay: hoi Groq (neu chua thu o tren) thay vi tra cau mau co san. */
      const llmText = triedLLM ? null : await askLLM(trimmed, intent, ctx);
      reply = llmText ? { text: llmText, source: "llm" } : { text: FALLBACK };
      break;
    }
  }
  if (reply.action?.focusId) {
    const r =
      ctx.reports.find((x) => x.id === reply.action?.focusId) ??
      ctx.visibleReports.find((x) => x.id === reply.action?.focusId);
    if (r) {
      mem.lastReportId = r.id;
      mem.lastPlace = r.address;
      mem.lastPlaceLatLng = [r.latitude, r.longitude];
    }
  }
  if (reply.action?.routeFrom && reply.action?.routeTo) {
    mem.lastRoute = {
      from: shortLabel(reply.action.routeFrom.label),
      to: shortLabel(reply.action.routeTo.label),
    };
  }
  if (!reply.source) reply.source = "local";
  reply.memory = mem;
  return reply;
}
