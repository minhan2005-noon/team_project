import { baseURL } from "./auth";

/* Bao cao bang giong noi tren app (08/12/2026, nhanh
   feature/app-tim-duong-chi-duong): app ghi am bang expo-audio
   (.m4a), gui base64 len tuyen server /api/voice/transcribe — Groq
   Whisper (whisper-large-v3, tieng Viet) chuyen thanh chu o server.
   App KHONG bao gio chua GROQ_API_KEY (key chi o bien moi truong
   server). Am thanh toi da 30 giay o app, tuyen server cap 2 MiB. */

export const MAX_SPOKEN_WATER_LEVEL_CM = 200;
/* Ghi am toi da 30 giay cho 1 lan giu nut (du de noi 1 cau bao cao). */
export const MAX_RECORD_SECONDS = 30;
/* Audio base64 toi da gui len server (khoang 1,5 MiB am thanh that). */
export const MAX_AUDIO_BASE64_CHARS = 2 * 1024 * 1024;

/* Tach so cm muc nuoc tu cau noi, vd "ngập sâu 30 cm" -> 30, "45cm" ->
   45. Giong het web (frontend/src/lib/voice.ts): chi nhan so di kem
   don vi cm (ke ca viet "xăng-ti-mét"); so bang chu ("ba mươi cm")
   va don vi met khong tach duoc -> null. */
export function parseWaterLevelCm(text: string): number | null {
  const m = text.match(/(?:^|[^\d])(\d{1,3})\s*(?:cm|centimet|xăng-?\s*ti-?\s*mét)\b/i);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n < 0 || n > MAX_SPOKEN_WATER_LEVEL_CM) return null;
  return n;
}

/* Ket qua ap dung ban ghi am vao form bao cao: muc nuoc (neu tach
   duoc so cm) + noi ban ghi am vao mo ta de nguoi dung kiem tra lai
   truoc khi gui. Mo ta cu giu nguyen, ban ghi them sau, kem dong xac
   nhan de nguoi dung biet do la loi noi cua minh. */
export function applyTranscriptToReport(
  transcript: string,
  currentDescription: string,
): { waterLevelCm: number | null; description: string } {
  const said = transcript.trim();
  const waterLevelCm = parseWaterLevelCm(said);
  const desc = currentDescription.trim();
  const description = desc ? `${desc}\n(Nói: ${said})` : `(Nói: ${said})`;
  return { waterLevelCm, description };
}

/* Gui am thanh da ghi len tuyen server de chuyen thanh chu. Tra ve
   ban ghi tieng Viet; nem loi tieng Viet khi server bao loi hoac
   khong co ban ghi. */
export async function transcribeAudio(
  audioBase64: string,
  filename = "bao-cao.m4a",
): Promise<{ transcript: string }> {
  if (!audioBase64 || audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
    throw new Error("Đoạn ghi âm quá dài. Giữ nút nói dưới 30 giây rồi thử lại.");
  }
  let response: Response;
  try {
    response = await fetch(`${baseURL}/api/voice/transcribe`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ audioBase64, filename }),
      signal: AbortSignal.timeout(30_000),
    });
  } catch {
    throw new Error("Chưa chuyển được giọng nói thành chữ. Kiểm tra mạng rồi thử lại.");
  }
  const data: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const error = (data as { error?: unknown } | null)?.error;
    throw new Error(typeof error === "string" && error ? error : "Chưa chuyển được giọng nói thành chữ. Thử lại sau.");
  }
  const transcript = (data as { transcript?: unknown } | null)?.transcript;
  if (typeof transcript !== "string" || !transcript.trim()) {
    throw new Error("Không nghe rõ bạn nói gì. Thử nói lại, rõ và chậm hơn.");
  }
  return { transcript: transcript.trim() };
}
