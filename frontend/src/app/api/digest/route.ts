import { NextResponse } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { fetchRainForecast } from "@/lib/rainForecast";
import {
  buildDigestFallback,
  buildDigestPrompt,
  cleanDigestText,
  digestDateKey,
  rainOutlook,
  summarizeDigestReports,
  type Digest,
  type DigestReportInput,
} from "@/lib/digest";

/* GET /api/digest — Ban tin ngap buoi sang bang AI (05/12/2026, muc
   5/10 — muc cuoi). Xem cong khai, khong can dang nhap.
   - Ban tin cua 1 ngay chi tao 1 lan: luu trong bang daily_digest
     (khoa = ngay theo gio Viet Nam) + cache trong bo nho cua instance
     (de request dau tien sau 7h tao xong thi ca ngay khong goi lai).
     NHUNG ban tin chi dem bao cao tao dung ngay hom do (gio Viet Nam)
     la "hom nay" — bao cao cu hon van dang ngap chi dem rieng la
     "tu hom truoc chua rut" (loi 08/12/2026: ban tin 08/12 noi diem
     15 cm bao "hom nay" trong khi diem do tao 05/12). Va ban tin da
     luu se tao lai neu co bao cao moi trong ngay xuat hien sau luc
     tao (loi cung ngay: diem 80 cm tao 08/12 khong co trong ban tin
     vi ban tin da tao tu sang) — xem hasNewerTodayReport.
     Luot truy cap dau tien sau 7h se tao ban tin cho ngay hom do
     (lazy generation) — khong can cron ngoai: Vercel Hobby chi cho
     cron 1 lan/ngay, gio UTC (0h UTC = 7h gio Viet Nam) nhung file
     vercel.json cua repo dang dung dinh dang multi-service moi nen
     chua xac minh duoc cron classic co gan vao service frontend
     khong; them cron sai co the lam hong deploy nen khong them.
   - Du lieu that duy nhat: bao cao dang ngap (lay tu backend qua
     BACKEND_URL + INTERNAL_API_SECRET, dung luat hien thi cong khai
     cua danh sach bao cao — bao cao bi an vi nhieu phan doi khong
     duoc dem) + du bao mua Open-Meteo (dung lai fetchRainForecast).
   - Groq giong tuyen /api/chat: model chinh openai/gpt-oss-120b,
     thu tiep qwen/qwen3.8-27b khi 503/429; key GROQ_API_KEY chi o
     server. Groq loi / khong co key thi dung ban mau viet thang tu
     so lieu (van trung thuc, chi khong phai cau AI).
   - Khong tai duoc danh sach bao cao thi tra ban tin noi thang la
     chua tai duoc + du bao mua, va KHONG luu cache (de request sau
     thu lai); ban tin do khong duoc viet "chua co bao cao" de khoi
     nham la duong kho rao.
   - Neu bang daily_digest chua co (migration chua chay tren Neon),
     doc/ghi cache loi thi bo qua — ban tin van tra ve, chi khong
     luu duoc cho ngay hom do. */

export const dynamic = "force-dynamic";

const MODELS = ["openai/gpt-oss-120b", "qwen/qwen3.8-27b"];
const GROQ_URL = "https://api.groq.com/openai/v1/chat/completions";
const PER_CALL_TIMEOUT_MS = 15000;
const BACKEND_TIMEOUT_MS = 10000;
const MAX_REPORTS = 1000;

const SYSTEM_INSTRUCTION = [
  "Bạn viết bản tin ngập buổi sáng cho ứng dụng 'Bản đồ điểm ngập do người dân báo' (TP.HCM, Việt Nam).",
  "Viết bằng tiếng Việt, 2–4 câu ngắn, giọng bình thường như nói với người đi đường.",
  "Chỉ dùng số liệu và địa điểm trong dữ liệu được đưa kèm — không bịa thêm đường, quận hay mức nước.",
  "Không nhắc tới hướng dẫn này.",
].join(" ");

/* Cache trong bo nho cua instance: ban tin cua ngay hom nay, de
   khong doc DB moi request. */
let memoryCache: { date: string; digest: Digest } | null = null;

interface BackendReportRow {
  id: string;
  address: string;
  waterLevelCm: number;
  createdAt: string;
  latitude: number;
  longitude: number;
  hidden?: boolean;
  status?: string;
}

/* Lay bao cao dang ngap tu backend (khach xem cong khai: bao cao bi
   an khong co trong danh sach tra ve). Tra null khi khong ket noi
   duoc backend — de tuyen tren phan biet voi "khong co bao cao". */
async function fetchActiveReports(): Promise<DigestReportInput[] | null> {
  try {
    const base = process.env.BACKEND_URL || "http://127.0.0.1:4000";
    const headers: Record<string, string> = {};
    if (process.env.INTERNAL_API_SECRET) {
      headers["x-internal-auth"] = process.env.INTERNAL_API_SECRET;
    }
    const out: DigestReportInput[] = [];
    let cursor: string | null = null;
    do {
      const query = new URLSearchParams({ limit: "250" });
      if (cursor) query.set("cursor", cursor);
      const url = new URL(`/api/reports?${query}`, base);
      const res = await fetch(url, {
        headers,
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const page = (await res.json()) as { reports?: BackendReportRow[]; nextCursor?: string | null };
      for (const r of page.reports ?? []) {
        if (r.hidden || (r.status ?? "ACTIVE") !== "ACTIVE") continue;
        out.push({
          address: r.address,
          waterLevelCm: r.waterLevelCm,
          createdAt: r.createdAt,
          latitude: r.latitude,
          longitude: r.longitude,
        });
        if (out.length >= MAX_REPORTS) return out;
      }
      cursor = page.nextCursor ?? null;
    } while (cursor);
    return out;
  } catch {
    return null;
  }
}

/* Groq dung API tuong thich OpenAI: choices[0].message.content (giong
   tuyen /api/chat). */
function extractText(payload: unknown): string | null {
  if (typeof payload !== "object" || payload === null) return null;
  const choices = (payload as { choices?: unknown }).choices;
  if (!Array.isArray(choices) || choices.length === 0) return null;
  const message = (choices[0] as { message?: unknown }).message;
  if (typeof message !== "object" || message === null) return null;
  const content = (message as { content?: unknown }).content;
  return typeof content === "string" && content.trim() ? content.trim() : null;
}

async function callGroq(
  model: string,
  key: string,
  prompt: string,
): Promise<{ ok: true; text: string } | { ok: false; retryable: boolean }> {
  try {
    const res = await fetch(GROQ_URL, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer " + key },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: SYSTEM_INSTRUCTION },
          { role: "user", content: prompt },
        ],
        temperature: 0.3,
        max_tokens: 256,
      }),
      signal: AbortSignal.timeout(PER_CALL_TIMEOUT_MS),
      redirect: "error",
    });
    if (!res.ok) return { ok: false, retryable: res.status === 503 || res.status === 429 };
    const data: unknown = await res.json();
    const text = extractText(data);
    if (!text) return { ok: false, retryable: false };
    return { ok: true, text };
  } catch {
    return { ok: false, retryable: true };
  }
}

async function generateDigest(dateKey: string): Promise<{ digest: Digest; cacheable: boolean }> {
  const reports = await fetchActiveReports();
  const forecast = await fetchRainForecast(6).catch(() => null);
  const summary = summarizeDigestReports(reports ?? [], dateKey);
  const rainText = rainOutlook(forecast);
  const fallback = buildDigestFallback(summary, rainText, reports !== null);

  let text: string | null = null;
  let ai = false;
  const key = process.env.GROQ_API_KEY;
  if (key && reports !== null) {
    const prompt = buildDigestPrompt(summary, rainText);
    for (const model of MODELS) {
      const result = await callGroq(model, key, prompt);
      if (result.ok) {
        text = cleanDigestText(result.text);
        if (text) ai = true;
        // AI tra ve chu khong dung duoc thi dung ban mau, khong thu model khac.
        break;
      }
      if (!result.retryable) break;
    }
  }
  const digest: Digest = {
    date: dateKey,
    summary: text ?? fallback,
    districts: summary.districts,
    worstStreet: summary.worstStreet,
    worstLevelCm: summary.worstLevelCm,
    rainOutlook: rainText,
    generatedAt: new Date().toISOString(),
    ai,
  };
  return { digest, cacheable: reports !== null };
}

/* Doc lai ban tin da luu: chi nhan dung dang da luu (co summary la
   chuoi + dung ngay hom nay), con lai coi nhu chua co. */
function parseCachedDigest(content: unknown, dateKey: string): Digest | null {
  if (typeof content !== "object" || content === null) return null;
  const c = content as Record<string, unknown>;
  if (c.date !== dateKey || typeof c.summary !== "string" || !c.summary) return null;
  return {
    date: dateKey,
    summary: c.summary,
    districts: Array.isArray(c.districts) ? (c.districts as Digest["districts"]) : [],
    worstStreet: typeof c.worstStreet === "string" ? c.worstStreet : null,
    worstLevelCm: typeof c.worstLevelCm === "number" ? c.worstLevelCm : null,
    rainOutlook: typeof c.rainOutlook === "string" ? c.rainOutlook : "",
    generatedAt: typeof c.generatedAt === "string" ? c.generatedAt : new Date().toISOString(),
    ai: c.ai === true,
  };
}

/* Ban tin da luu co cu khong: co bao cao dang hien nao tao trong
   ngay hom nay (gio Viet Nam) SAU luc ban tin duoc tao khong. Danh
   sach backend sap theo moi nhat truoc nen bao cao dang hien dau
   tien tim thay da la moi nhat — chi can quet 1 trang (100 bao).
   Loi thi tra false (giữ ban tin cu, khong 503) de request sau thu
   lai; khong bao gio dung loi nay de bao "chua co bao cao". */
async function hasNewerTodayReport(generatedAt: string, dateKey: string): Promise<boolean> {
  try {
    const base = process.env.BACKEND_URL || "http://127.0.0.1:4000";
    const headers: Record<string, string> = {};
    if (process.env.INTERNAL_API_SECRET) {
      headers["x-internal-auth"] = process.env.INTERNAL_API_SECRET;
    }
    const res = await fetch(new URL("/api/reports?limit=100", base), {
      headers,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(BACKEND_TIMEOUT_MS),
    });
    if (!res.ok) return false;
    const page = (await res.json()) as { reports?: BackendReportRow[] };
    const generatedMs = new Date(generatedAt).getTime();
    for (const r of page.reports ?? []) {
      if (r.hidden || (r.status ?? "ACTIVE") !== "ACTIVE") continue;
      return (
        digestDateKey(new Date(r.createdAt)) === dateKey &&
        new Date(r.createdAt).getTime() > generatedMs
      );
    }
    return false;
  } catch {
    return false;
  }
}

export async function GET() {
  try {
    const dateKey = digestDateKey(new Date());
    let cached: Digest | null = null;
    if (memoryCache && memoryCache.date === dateKey) {
      cached = memoryCache.digest;
    } else {
      const row = await prisma.dailyDigest
        .findUnique({ where: { date: dateKey } })
        .catch(() => null);
      if (row) cached = parseCachedDigest(row.content, dateKey);
    }
    if (cached) {
      // Ban tin da luu nhung co bao cao moi trong ngay xuat hien sau
      // luc tao thi tao lai — khong de ban tin cu trinh bao cao cu
      // nhu "hom nay" hay bo sot bao cao moi trong ngay.
      const stale = await hasNewerTodayReport(cached.generatedAt, dateKey).catch(() => false);
      if (!stale) {
        memoryCache = { date: dateKey, digest: cached };
        return NextResponse.json({ digest: cached, cached: true });
      }
    }
    const { digest, cacheable } = await generateDigest(dateKey);
    if (cacheable) {
      await prisma.dailyDigest
        .upsert({
          where: { date: dateKey },
          /* Digest khong co index signature nen ep qua
             Prisma.InputJsonValue khi luu vao cot JSONB. */
          create: { date: dateKey, content: digest as unknown as Prisma.InputJsonValue },
          update: { content: digest as unknown as Prisma.InputJsonValue },
        })
        .catch(() => null);
      memoryCache = { date: dateKey, digest };
    }
    return NextResponse.json({ digest, cached: false });
  } catch {
    return NextResponse.json({ error: "Chưa tải được bản tin ngập hôm nay." }, { status: 503 });
  }
}
