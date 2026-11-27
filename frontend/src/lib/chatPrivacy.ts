const CHAT_INTENTS = [
  "greeting", "help", "flood_count", "flood_worst", "flood_latest", "flood_list", "flood_route",
  "flood_near", "flood_safety", "my_reports", "how_report", "how_verify", "how_app", "shop", "thanks",
  "flood_hotspot", "flood_area", "route_compare", "eatery_near", "flood_water", "flood_forecast",
  "out_of_scope", "fallback",
] as const;

export type ChatIntent = (typeof CHAT_INTENTS)[number];
export const MAX_CHAT_QUESTION_CHARS = 500;

const COUNT_BANDS = ["0", "1–5", "6–20", "21–50", "trên 50"] as const;
type CountBand = (typeof COUNT_BANDS)[number];

export interface GeminiRequest {
  consent: true;
  question: string;
  intent: ChatIntent;
  visibleReports: CountBand;
  severeReports: CountBand;
}

function toCountBand(count: number): CountBand {
  if (count === 0) return "0";
  if (count <= 5) return "1–5";
  if (count <= 20) return "6–20";
  return count <= 50 ? "21–50" : "trên 50";
}

export function buildGeminiRequest(question: string, intent: ChatIntent, visible: number, severe: number): GeminiRequest {
  return { consent: true, question, intent, visibleReports: toCountBand(visible), severeReports: toCountBand(severe) };
}

function isKnownValue<T extends string>(value: unknown, allowed: readonly T[]): value is T {
  return typeof value === "string" && allowed.some(candidate => candidate === value);
}

export function parseGeminiRequest(value: unknown): GeminiRequest | null {
  if (!value || typeof value !== "object" || Object.keys(value).length !== 5) return null;
  const input = value as Partial<GeminiRequest>;
  const question = typeof input.question === "string" ? input.question.trim() : "";
  if (input.consent !== true || !question || question.length > MAX_CHAT_QUESTION_CHARS ||
      !isKnownValue(input.intent, CHAT_INTENTS) || !isKnownValue(input.visibleReports, COUNT_BANDS) ||
      !isKnownValue(input.severeReports, COUNT_BANDS)) return null;
  if (COUNT_BANDS.indexOf(input.severeReports) > COUNT_BANDS.indexOf(input.visibleReports)) return null;
  return { consent: true, question, intent: input.intent, visibleReports: input.visibleReports, severeReports: input.severeReports };
}

export function geminiPrompt({ question, intent, visibleReports, severeReports }: GeminiRequest) {
  return [
    `Câu hỏi của người dùng: ${question}`,
    `Ý định bot đoán: ${intent}`,
    `Khoảng số điểm ngập đang hiển thị: ${visibleReports}.`,
    `Khoảng số điểm ngập nặng đang hiển thị: ${severeReports}.`,
  ].join("\n");
}
