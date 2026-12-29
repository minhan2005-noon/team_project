import { NextRequest, NextResponse } from "next/server";

/* POST /api/voice/transcribe — chuyen giong noi thanh chu cho app bao
   cao bang giong noi (08/12/2026, nhanh feature/app-tim-duong-chi-duong).
   - App ghi am bang expo-audio (.m4a) roi gui base64 len day; server goi
     Groq Whisper (whisper-large-v3, tieng Viet) de chuyen thanh chu.
   - Key GROQ_API_KEY chi nam o bien moi truong server (Vercel / .env
     local), khong bao gio vao code, khong tra ve client; app khong chua
     key (quy tac mobile/README.md: khong secret trong EXPO_PUBLIC_*).
   - Tuyen cong khai (bao cao an danh, khong can dang nhap) nhu
     /api/map/route: chong lam dung bang gioi han 10 luot/phut cho 1 IP
     + cap kich thuoc am thanh 2 MiB base64 (khoang 30 giay ghi am o app).
   - Groq Whisper nhan file toi da 25 MB (goi mien phi); o day cap chat
     hon nhieu vi chi can 1 cau bao cao ngan. */

const GROQ_URL = "https://api.groq.com/openai/v1/audio/transcriptions";
const MODEL = "whisper-large-v3";
const PER_CALL_TIMEOUT_MS = 30_000;
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 10;
const MAX_AUDIO_BASE64_CHARS = 2 * 1024 * 1024;

/* Gioi han toc do theo IP (giong kieu map-proxy: bo nho cua 1 instance
   server; tren Vercel moi instance giu bang rieng, van du chan spam
   1 phien). */
const hits = new Map<string, number[]>();

function rateLimited(ip: string): boolean {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (list.length >= RATE_MAX) {
    hits.set(ip, list);
    return true;
  }
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 512) hits.delete(hits.keys().next().value!);
  return false;
}

function error(message: string, status: number) {
  return NextResponse.json({ error: message }, { status });
}

export async function POST(request: NextRequest) {
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  if (rateLimited(ip)) {
    return error("Gửi quá nhanh, thử lại sau giây lát.", 429);
  }

  /* Phong thu sau (29/12/2026): chan than yeu cau qua lon truoc khi
     doc JSON, khop cap base64 2 MiB ben duoi cong phan khung JSON. */
  if (Number(request.headers.get("content-length")) > 2 * 1024 * 1024 + 4096) {
    return error("Đoạn ghi âm quá dài. Giữ nút nói dưới 30 giây rồi thử lại.", 413);
  }
  let body: { audioBase64?: unknown; filename?: unknown };
  try {
    body = await request.json();
  } catch {
    return error("Dữ liệu âm thanh không hợp lệ.", 400);
  }
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
  if (!audioBase64 || audioBase64.length > MAX_AUDIO_BASE64_CHARS) {
    return error("Đoạn ghi âm quá dài. Giữ nút nói dưới 30 giây rồi thử lại.", 400);
  }
  /* Chi nhan base64 that (khong co ky tu la); tranh gui rac len Groq. */
  if (!/^[A-Za-z0-9+/=_-]+$/.test(audioBase64)) {
    return error("Dữ liệu âm thanh không hợp lệ.", 400);
  }
  const filename =
    typeof body.filename === "string" && body.filename.trim()
      ? body.filename.trim().slice(0, 64)
      : "bao-cao.m4a";
  const mime = filename.toLowerCase().endsWith(".wav")
    ? "audio/wav"
    : filename.toLowerCase().endsWith(".mp3")
      ? "audio/mpeg"
      : "audio/m4a";

  const key = process.env.GROQ_API_KEY;
  if (!key) {
    return error("Chưa chuyển được giọng nói thành chữ. Thử lại sau.", 503);
  }

  let audio: Buffer;
  try {
    audio = Buffer.from(audioBase64, "base64");
  } catch {
    return error("Dữ liệu âm thanh không hợp lệ.", 400);
  }
  if (audio.length === 0) {
    return error("Dữ liệu âm thanh không hợp lệ.", 400);
  }

  /* Groq Whisper: multipart/form-data, file + model + language "vi" +
     response_format "json" -> { text, language, ... }. */
  const form = new FormData();
  /* Buffer la Uint8Array<ArrayBufferLike>, khong gán được cho BlobPart
     (cần ArrayBufferView<ArrayBuffer>); copy sang Uint8Array mới để
     đúng kiểu — nội dung byte giữ nguyên, hành vi runtime không đổi. */
  form.append("file", new File([new Uint8Array(audio)], filename, { type: mime }));
  form.append("model", MODEL);
  form.append("language", "vi");
  form.append("response_format", "json");

  let res: Response;
  try {
    res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { authorization: "Bearer " + key },
      body: form,
      signal: AbortSignal.timeout(PER_CALL_TIMEOUT_MS),
      redirect: "error",
    });
  } catch {
    return error("Chưa chuyển được giọng nói thành chữ. Thử lại sau.", 503);
  }
  if (!res.ok) {
    return error("Chưa chuyển được giọng nói thành chữ. Thử lại sau.", 503);
  }
  const data: unknown = await res.json().catch(() => null);
  const transcript = (data as { text?: unknown } | null)?.text;
  if (typeof transcript !== "string" || !transcript.trim()) {
    return error("Không nghe rõ bạn nói gì. Thử nói lại, rõ và chậm hơn.", 422);
  }
  return NextResponse.json({ transcript: transcript.trim() });
}
