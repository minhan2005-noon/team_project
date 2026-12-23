/* Nhận diện giọng nói cho form báo điểm ngập (Web Speech API, tiếng Việt).
   Chỉ dùng API có sẵn của trình duyệt, âm thanh không gửi lên server nào. */

/** Mức nước tối đa mà một câu nói có thể mang theo (cm). */
export const MAX_SPOKEN_WATER_LEVEL_CM = 200;

/* Kiểu tối thiểu cho Web Speech API (TypeScript DOM lib chưa có sẵn). */
export interface SpeechRecognitionResultItemLike {
  readonly transcript: string;
}
export interface SpeechRecognitionResultLike {
  readonly isFinal: boolean;
  readonly length: number;
  [index: number]: SpeechRecognitionResultItemLike;
}
export interface SpeechRecognitionEventLike {
  readonly resultIndex: number;
  readonly results: ArrayLike<SpeechRecognitionResultLike>;
}
export interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}
export type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

export interface WindowWithSpeechRecognition {
  SpeechRecognition?: SpeechRecognitionConstructor;
  webkitSpeechRecognition?: SpeechRecognitionConstructor;
}

/** Trả về constructor SpeechRecognition của trình duyệt, hoặc null nếu không hỗ trợ. */
export function getSpeechRecognitionConstructor(): SpeechRecognitionConstructor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as WindowWithSpeechRecognition;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

/** Tách số cm mực nước từ câu nói, vd "ngập sâu 30 cm" -> 30, "45cm" -> 45.
    Chỉ nhận số đi kèm đơn vị cm (kể cả viết "xăng-ti-mét"); số bằng chữ
    ("ba mươi cm") và đơn vị mét không tách được -> null. */
export function parseWaterLevelCm(text: string): number | null {
  const m = text.match(/(?:^|[^\d])(\d{1,3})\s*(?:cm|centimet|xăng-?\s*ti-?\s*mét)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 0 || n > MAX_SPOKEN_WATER_LEVEL_CM) return null;
  return n;
}

export interface VoiceFloodInfo {
  waterLevelCm: number | null;
  unitMatched: string | null;
  severityHint: "nhe" | "vua" | "nang" | null;
}

const VN_UNITS: Record<string, number> = {
  không: 0,
  một: 1,
  mốt: 1,
  hai: 2,
  ba: 3,
  bốn: 4,
  tư: 4,
  năm: 5,
  lăm: 5,
  sáu: 6,
  bảy: 7,
  tám: 8,
  chín: 9,
  mười: 10,
};

function parseVietnameseNumberWords(phrase: string): number | null {
  const rawTokens = phrase.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const numWords = new Set([...Object.keys(VN_UNITS), "mươi", "trăm", "lẻ", "linh"]);
  let start = rawTokens.length;
  while (start > 0 && numWords.has(rawTokens[start - 1])) start -= 1;
  const tokens = rawTokens.slice(start);
  if (!tokens.length) return null;
  let total = 0;
  let i = 0;
  if (tokens.includes("trăm")) {
    const idx = tokens.indexOf("trăm");
    const h = idx > 0 ? VN_UNITS[tokens[idx - 1]] : 1;
    if (h === undefined) return null;
    total += h * 100;
    i = idx + 1;
    if (tokens[i] === "lẻ" || tokens[i] === "linh") i += 1;
  }
  const rest = tokens.slice(i);
  if (rest.length === 0) return total > 0 ? total : null;
  if (rest.length === 1) {
    const v = VN_UNITS[rest[0]];
    return v !== undefined ? total + v : null;
  }
  if (rest[0] === "mười") {
    const u = VN_UNITS[rest[1]];
    return u !== undefined && rest.length === 2 ? total + 10 + u : null;
  }
  if (rest[1] === "mươi") {
    const t = VN_UNITS[rest[0]];
    if (t === undefined) return null;
    if (rest.length === 2) return total + t * 10;
    const u = VN_UNITS[rest[2]];
    return u !== undefined && rest.length === 3 ? total + t * 10 + u : null;
  }
  // Short spoken form like "bốn lăm"
  if (rest.length === 2 && VN_UNITS[rest[0]] !== undefined && VN_UNITS[rest[1]] !== undefined) {
    return total + VN_UNITS[rest[0]] * 10 + VN_UNITS[rest[1]];
  }
  return null;
}

function detectSeverityHint(text: string): "nhe" | "vua" | "nang" | null {
  const low = text.toLowerCase();
  if (/(?:đầu gối|ngang bánh|lút bánh|ngập sâu|ngập nặng|tới yên|ngang bụng)/.test(low)) return "nang";
  if (/(?:ngập vừa|mắt cá|nửa bánh)/.test(low)) return "vua";
  if (/(?:ngập nhẹ|xâm xấp|mấp mé)/.test(low)) return "nhe";
  return null;
}

/** Tách mực nước tự nhiên từ giọng nói (cm, phân, mét, số bằng chữ) và gợi ý mức độ. */
export function extractVoiceFloodInfo(text: string): VoiceFloodInfo {
  const severityHint = detectSeverityHint(text);
  const cmStrict = parseWaterLevelCm(text);
  if (cmStrict !== null) {
    return { waterLevelCm: cmStrict, unitMatched: "cm", severityHint };
  }

  // "30 phân"
  const phanMatch = text.match(/(?:^|[^\d])(\d{1,3})\s*phân\b/i);
  if (phanMatch) {
    const n = Number(phanMatch[1]);
    if (Number.isFinite(n) && n >= 0 && n <= MAX_SPOKEN_WATER_LEVEL_CM) {
      return { waterLevelCm: n, unitMatched: "phân", severityHint };
    }
  }

  // "nửa mét" -> 50 cm (skip if preceded by horizontal distance words)
  if (!/(?:dài|rộng|cách)\s+nửa\s*mét\b/i.test(text) && /\bnửa\s*mét\b/i.test(text)) {
    return { waterLevelCm: 50, unitMatched: "mét", severityHint };
  }

  // "1 mét rưỡi" -> 150 cm
  const ruoiMatch = text.match(/(?:^|[^\d])(\d)\s*(?:mét|m)\s*rưỡi\b/i);
  if (ruoiMatch && !/(?:dài|rộng|cách)\s+\d\s*(?:mét|m)\s*rưỡi/i.test(text)) {
    const cm = Math.round((Number(ruoiMatch[1]) + 0.5) * 100);
    if (cm >= 0 && cm <= MAX_SPOKEN_WATER_LEVEL_CM) {
      return { waterLevelCm: cm, unitMatched: "mét", severityHint };
    }
  }

  // "0,5m", "0.5 mét", "1 mét" (ignore horizontal distance like "dài 100 m")
  const meterMatch = text.match(/(?:(dài|rộng|cách)\s+)?(\d+(?:[.,]\d+)?)\s*(?:mét|m)\b/i);
  if (meterMatch && !meterMatch[1]) {
    const val = Number(meterMatch[2].replace(",", "."));
    const cm = Math.round(val * 100);
    if (Number.isFinite(cm) && cm >= 0 && cm <= MAX_SPOKEN_WATER_LEVEL_CM) {
      return { waterLevelCm: cm, unitMatched: "mét", severityHint };
    }
  }

  // Vietnamese number words + unit: "ba mươi cm", "hai mươi lăm phân", "một mét"
  const wordUnit = text.match(/([a-zA-ZÀ-ỹ\s]{2,30})\s+(cm|centimet|xăng-?\s*ti-?\s*mét|phân|mét)\b/i);
  if (wordUnit) {
    const num = parseVietnameseNumberWords(wordUnit[1]);
    if (num !== null) {
      const unit = wordUnit[2].toLowerCase();
      const cm = unit === "mét" ? num * 100 : num;
      if (cm >= 0 && cm <= MAX_SPOKEN_WATER_LEVEL_CM) {
        return { waterLevelCm: cm, unitMatched: unit, severityHint };
      }
    }
  }

  return { waterLevelCm: null, unitMatched: null, severityHint };
}

export function parseSpokenWaterLevelCm(text: string): number | null {
  return extractVoiceFloodInfo(text).waterLevelCm;
}
