/* Chi dan bang giong noi (08/12/2026, nhanh
   feature/app-tim-duong-chi-duong): dung expo-speech (SDK 58, co san
   trong Expo Go, khong can dev build, khong can config plugin).
   Doc bang giong tieng Viet (vi-VN) khi may co; neu may khong cai
   giong tieng Viet nao thi iOS tu dung giong mac dinh cua may de doc
   (van doc ra tieng, nhung phat am tieng Viet co the khong chuan) —
   app khong gia vo la co giong Viet khi khong co.
   Luu y iOS: may dang bat che do im lang (silent) thi expo-speech
   khong phat ra tieng — can tat che do im lang truoc khi chay xe.
   Dynamic import de file nay van import duoc trong vitest (module
   native khong chay tren Node), giong cach photo.ts lam. */

export type SpeechVoiceLike = { identifier: string; language: string; name: string };

/* Chon giong tieng Viet trong danh sach giong cua may: uu tien giong
   co ma bat dau bang "vi" (vi-VN). Tra null khi may khong co giong
   Viet nao — luc do speakText chi truyen language "vi-VN" de iOS tu
   chon giong gan nhat. */
export function pickVietnameseVoice(voices: SpeechVoiceLike[]): SpeechVoiceLike | null {
  const vi = voices.filter((v) => v.language.toLowerCase().startsWith("vi"));
  if (vi.length === 0) return null;
  // Uu tien giong Viet Nam (vi-VN) truoc cac bien the khac.
  return vi.find((v) => v.language.toLowerCase() === "vi-vn") ?? vi[0];
}

let cachedVoiceId: string | null | undefined;

/* Doc 1 cau chi dan. muted=true thi khong doc gi (nut tat tieng).
   Tra ve true khi da gui lenh doc (hoac da tat tieng), false khi
   expo-speech loi — app khong crash vi loi doc. */
export async function speakText(text: string, muted = false): Promise<boolean> {
  const said = text.trim();
  if (muted || !said) return true;
  try {
    const Speech = await import("expo-speech");
    if (cachedVoiceId === undefined) {
      try {
        const voices = (await Speech.getAvailableVoicesAsync()) as SpeechVoiceLike[];
        cachedVoiceId = pickVietnameseVoice(voices)?.identifier ?? null;
      } catch {
        cachedVoiceId = null;
      }
    }
    Speech.speak(said, {
      language: "vi-VN",
      ...(cachedVoiceId ? { voice: cachedVoiceId } : {}),
      rate: 1.0,
    });
    return true;
  } catch {
    return false;
  }
}

/* Dung doc ngay (khi dung chi duong hoac tat tieng giua chung). */
export async function stopSpeaking(): Promise<void> {
  try {
    const Speech = await import("expo-speech");
    Speech.stop();
  } catch {
    // Khong co gi de dung.
  }
}

/* May co giong tieng Viet san khong — de giao dien ghi chu dung su
   that ("Máy này chưa có giọng tiếng Việt, sẽ đọc bằng giọng mặc
   định") thay vi gia vo. Tra null khi khong kiem tra duoc. */
export async function hasVietnameseVoice(): Promise<boolean | null> {
  try {
    const Speech = await import("expo-speech");
    const voices = (await Speech.getAvailableVoicesAsync()) as SpeechVoiceLike[];
    return pickVietnameseVoice(voices) !== null;
  } catch {
    return null;
  }
}
