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
