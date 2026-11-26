import { HttpError } from "./validation.js";

export async function currentUser(authUrl, cookie) {
  if (!cookie || !authUrl) throw new HttpError(401, "Vui lòng đăng nhập.");
  let response;
  let session;
  try {
    response = await fetch(new URL("/api/auth/get-session", authUrl), {
      headers: { cookie, accept: "application/json" },
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (response.ok) session = await response.json();
  } catch {
    throw new HttpError(503, "Chưa kết nối được dịch vụ đăng nhập.");
  }
  if (!response.ok && response.status !== 401) throw new HttpError(503, "Dịch vụ đăng nhập đang bận.");
  if (!session?.session || typeof session.user?.id !== "string" || !session.user.id) {
    throw new HttpError(401, "Phiên đăng nhập đã hết hạn.");
  }
  return session.user.id;
}

function aiHeaders(internalSecret) {
  const headers = { "Content-Type": "application/json" };
  if (internalSecret) headers["X-Internal-Auth"] = internalSecret;
  return headers;
}

const FRESHNESS_MS = 24 * 60 * 60 * 1000;

function fallbackScoreReport(report) {
  const confirm = Number(report.confirmCount ?? 0);
  const dispute = Number(report.disputeCount ?? 0);
  const balance = confirm - dispute;
  const ageMs = Math.max(0, Date.now() - new Date(report.createdAt).getTime());
  const freshness = Number.isFinite(ageMs) ? Math.max(0, 1 - ageMs / FRESHNESS_MS) : 0;
  const riskFlags = [];
  if (report.duplicatePhoto) riskFlags.push("DUPLICATE_PHOTO");
  if ((report.waterLevelCm ?? 0) >= 80) riskFlags.push("EXTREME_WATER_LEVEL");
  if (dispute >= 2 && dispute > confirm) riskFlags.push("HIGH_DISPUTE_RATIO");
  if (report.status === "RESOLVED") riskFlags.push("RESOLVED");
  return {
    ...report,
    trustScore: Math.round((balance + freshness) * 1000) / 1000,
    hidden: balance <= -3,
    confidenceLevel: balance <= -3 ? "SUSPICIOUS" : confirm >= 2 ? "HIGH" : confirm >= 1 ? "MEDIUM" : "LOW",
    riskFlags,
    aiReason: "Điểm dự phòng cục bộ (dịch vụ AI tạm thời không phản hồi).",
    aiFallback: true,
  };
}

export async function withScores(aiUrl, reports, internalSecret = "", { allowFallback = true } = {}) {
  if (!reports.length) return [];
  try {
    const response = await fetch(new URL("/score", aiUrl), {
      method: "POST",
      headers: aiHeaders(internalSecret),
      body: JSON.stringify({
        reports: reports.map(({ id, confirmCount, disputeCount, createdAt, waterLevelCm, duplicatePhoto, status }) => ({
          id,
          confirmCount,
          disputeCount,
          createdAt,
          waterLevelCm,
          duplicatePhoto: Boolean(duplicatePhoto),
          status: status === "RESOLVED" ? "RESOLVED" : "ACTIVE",
        })),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) throw new Error();
    const { results } = await response.json();
    if (!Array.isArray(results) || results.length !== reports.length) throw new Error();
    return reports.map((report, i) => {
      const score = results[i];
      if (score?.id !== report.id || !Number.isFinite(score.trustScore) || typeof score.hidden !== "boolean") {
        throw new Error();
      }
      return {
        ...report,
        trustScore: score.trustScore,
        hidden: score.hidden,
        confidenceLevel: score.confidenceLevel ?? "LOW",
        riskFlags: Array.isArray(score.riskFlags) ? score.riskFlags : [],
        aiReason: typeof score.aiReason === "string" ? score.aiReason : "",
        aiFallback: false,
      };
    });
  } catch (err) {
    if (!allowFallback) {
      throw new HttpError(503, "Chưa chấm được điểm tin cậy. Vui lòng thử lại.");
    }
    console.warn("AI scoring fallback activated:", err?.message ?? err?.name ?? "unavailable");
    return reports.map(fallbackScoreReport);
  }
}

export async function fetchAiInsights(aiUrl, reports, internalSecret = "") {
  try {
    const response = await fetch(new URL("/insights", aiUrl), {
      method: "POST",
      headers: aiHeaders(internalSecret),
      body: JSON.stringify({
        reports: reports.map(({
          id, latitude, longitude, waterLevelCm, confirmCount, disputeCount, createdAt, status, duplicatePhoto, address,
        }) => ({
          id,
          latitude,
          longitude,
          waterLevelCm,
          confirmCount,
          disputeCount,
          createdAt,
          status: status === "RESOLVED" ? "RESOLVED" : "ACTIVE",
          duplicatePhoto: Boolean(duplicatePhoto),
          address,
        })),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error();
    return await response.json();
  } catch (err) {
    console.warn("AI insights fallback activated:", err?.message ?? err?.name ?? "unavailable");
    const active = reports.filter(r => r.status !== "RESOLVED" && (r.confirmCount - r.disputeCount) > -3);
    const severeCount = active.filter(r => r.waterLevelCm > 30).length;
    return {
      generatedAt: new Date().toISOString(),
      totalActive: active.length,
      severeCount,
      suspiciousCount: reports.filter(r => (r.confirmCount - r.disputeCount) <= -3).length,
      resolvedCount: reports.filter(r => r.status === "RESOLVED").length,
      riskLevel: severeCount >= 5 ? "CRITICAL" : severeCount >= 2 ? "HIGH" : active.length >= 1 ? "MODERATE" : "LOW",
      advisory: "Chế độ thống kê dự phòng cục bộ (dịch vụ phân tích cụm AI đang tạm gián đoạn).",
      hotspots: [],
      aiFallback: true,
    };
  }
}
