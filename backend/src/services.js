import { HttpError } from "./validation.js";

// Vai trò người dùng (M2): MEMBER mặc định, ADMIN quản trị. Chỉ tin đúng chuỗi
// "ADMIN" trong phiên; mọi giá trị khác (kể cả phiên cũ chưa có role) đều là MEMBER.
export async function currentUserWithRole(authUrl, cookie) {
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
  // Defense in depth: never trust a session the auth service itself marks expired,
  // even if it still returns a user object (clock skew, stale cache, partial outage).
  if (session.session.expiresAt) {
    const expiresMs = new Date(session.session.expiresAt).getTime();
    if (Number.isFinite(expiresMs) && expiresMs <= Date.now()) {
      throw new HttpError(401, "Phiên đăng nhập đã hết hạn.");
    }
  }
  return { id: session.user.id, role: session.user.role === "ADMIN" ? "ADMIN" : "MEMBER" };
}

export async function currentUser(authUrl, cookie) {
  const { id } = await currentUserWithRole(authUrl, cookie);
  return id;
}

function aiHeaders(internalSecret) {
  const headers = { "Content-Type": "application/json" };
  if (internalSecret) headers["X-Internal-Auth"] = internalSecret;
  return headers;
}

const FRESHNESS_MS = 24 * 60 * 60 * 1000;

export function haversineM(lat1, lng1, lat2, lng2) {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

// Local mirror of AI/scoring.py v2, used only when the AI service is down:
// recency-weighted votes, nearby corroboration, water consistency, author
// reputation and the adaptive hide threshold. Kept in sync by hand; the AI
// unit tests in AI/test_scoring.py are the reference for the rules.
function localScoreReports(reports) {
  const now = Date.now();
  const parsed = reports.map(report => ({
    ...report,
    confirm: Number(report.confirmCount ?? 0),
    dispute: Number(report.disputeCount ?? 0),
    createdMs: new Date(report.createdAt).getTime(),
  }));
  return parsed.map((report, i) => {
    const confirmRecent = Number(report.confirmRecent ?? report.confirm);
    const disputeRecent = Number(report.disputeRecent ?? report.dispute);
    const wBalance = (confirmRecent + 0.5 * (report.confirm - confirmRecent))
      - (disputeRecent + 0.5 * (report.dispute - disputeRecent));
    const ageMs = Math.max(0, now - report.createdMs);
    const freshness = Number.isFinite(ageMs) ? Math.max(0, 1 - ageMs / FRESHNESS_MS) : 0;
    let nearbyCount = 0;
    let burstCount = 0;
    const waters = [];
    for (let j = 0; j < parsed.length; j++) {
      if (j === i || parsed[j].status === "RESOLVED") continue;
      const other = parsed[j];
      if (typeof report.latitude !== "number" || typeof other.latitude !== "number") continue;
      if (Math.abs(report.createdMs - other.createdMs) > FRESHNESS_MS) continue;
      if (haversineM(report.latitude, report.longitude, other.latitude, other.longitude) > 650) continue;
      nearbyCount++;
      if (Math.abs(report.createdMs - other.createdMs) <= 3 * 60 * 60 * 1000) burstCount++;
      if (typeof other.waterLevelCm === "number") waters.push(other.waterLevelCm);
    }
    waters.sort((a, b) => a - b);
    const medianWater = waters.length
      ? (waters.length % 2 ? waters[(waters.length - 1) / 2] : (waters[waters.length / 2 - 1] + waters[waters.length / 2]) / 2)
      : null;
    const inconsistent = medianWater !== null && typeof report.waterLevelCm === "number"
      && Math.abs(report.waterLevelCm - medianWater) > 25;
    const priorConfirm = Number(report.authorPriorConfirm ?? 0);
    const priorDispute = Number(report.authorPriorDispute ?? 0);
    const priorTotal = priorConfirm + priorDispute;
    let reputation = "NEW";
    let reputationBonus = 0;
    if (priorTotal >= 3) {
      if (priorDispute >= 3 && priorDispute > priorConfirm) { reputation = "UNRELIABLE"; reputationBonus = -0.5; }
      else if (priorConfirm >= 5 && priorDispute === 0) { reputation = "TRUSTED"; reputationBonus = 0.5; }
      else if (priorConfirm > priorDispute) { reputation = "MIXED"; reputationBonus = 0.25; }
      else { reputation = "MIXED"; }
    }
    const corroborationBonus = (nearbyCount >= 2 ? 0.5 : 0) + (burstCount >= 2 ? 0.5 : 0);
    // Xac nhan tai cho (05/12/2026): co it nhat 1 nguoi dung gan diem
    // (<= 200 m, GPS chung minh) xac nhan dang ngap thi cong them 0,5 —
    // nang nhu bonus corroboration vi kho bia hon vote tu xa.
    const onsiteConfirm = Number(report.onsiteConfirmCount ?? 0);
    const onsiteCleared = Number(report.onsiteClearedCount ?? 0);
    const onsiteBonus = (onsiteConfirm >= 1 ? 0.5 : 0) - (onsiteCleared >= 2 && onsiteCleared > onsiteConfirm ? 0.5 : 0);
    const riskFlags = [];
    if (report.duplicatePhoto) riskFlags.push("DUPLICATE_PHOTO");
    if ((report.waterLevelCm ?? 0) >= 80) riskFlags.push("EXTREME_WATER_LEVEL");
    if (report.dispute >= 2 && report.dispute > report.confirm) riskFlags.push("HIGH_DISPUTE_RATIO");
    if (report.status === "RESOLVED") riskFlags.push("RESOLVED");
    if (nearbyCount >= 2) riskFlags.push("CORROBORATED");
    if (onsiteConfirm >= 1) riskFlags.push("ONSITE_CONFIRMED");
    if (onsiteCleared >= 2 && onsiteCleared > onsiteConfirm) riskFlags.push("ONSITE_CLEARED_SIGNAL");
    if (inconsistent) riskFlags.push("INCONSISTENT_WATER_LEVEL");
    if (reputation === "UNRELIABLE") riskFlags.push("UNRELIABLE_AUTHOR");
    const hidden = wBalance <= (nearbyCount >= 2 ? -5 : -3);
    let confidenceLevel = "LOW";
    if (hidden || (report.dispute >= 2 && report.dispute > report.confirm)
      || (report.duplicatePhoto && report.confirm === 0 && (report.waterLevelCm ?? 0) >= 80)
      || (inconsistent && report.confirm === 0)) confidenceLevel = "SUSPICIOUS";
    else if ((report.confirm >= 2 && wBalance >= 2 && !report.duplicatePhoto)
      || (report.confirm >= 1 && wBalance >= 1 && nearbyCount >= 2 && !report.duplicatePhoto)) confidenceLevel = "HIGH";
    else if (report.confirm >= 1 || freshness >= 0.5) confidenceLevel = "MEDIUM";
    return {
      ...report,
      trustScore: Math.round((wBalance + freshness + corroborationBonus + onsiteBonus + reputationBonus - (inconsistent ? 0.5 : 0)) * 1000) / 1000,
      hidden,
      confidenceLevel,
      riskFlags,
      aiReason: "Điểm tin cậy tạm tính theo quy tắc có sẵn.",
      nearbyCount,
      authorReputation: reputation,
      aiFallback: true,
    };
  });
}

export async function withScores(aiUrl, reports, internalSecret = "", { allowFallback = true } = {}) {
  if (!reports.length) return [];
  try {
    const response = await fetch(new URL("/score", aiUrl), {
      method: "POST",
      headers: aiHeaders(internalSecret),
      body: JSON.stringify({
        reports: reports.map(({ id, confirmCount, disputeCount, createdAt, waterLevelCm, duplicatePhoto, status, latitude, longitude, authorPriorConfirm, authorPriorDispute, confirmRecent, disputeRecent, onsiteConfirmCount, onsiteClearedCount }) => ({
          id,
          confirmCount,
          disputeCount,
          createdAt,
          waterLevelCm,
          duplicatePhoto: Boolean(duplicatePhoto),
          status: status === "RESOLVED" ? "RESOLVED" : "ACTIVE",
          latitude,
          longitude,
          authorPriorConfirm,
          authorPriorDispute,
          confirmRecent,
          disputeRecent,
          onsiteConfirmCount,
          onsiteClearedCount,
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
        nearbyCount: Number.isFinite(score.nearbyCount) ? score.nearbyCount : 0,
        authorReputation: typeof score.authorReputation === "string" ? score.authorReputation : "NEW",
        ...(score.scoreBreakdown && typeof score.scoreBreakdown === "object" ? { scoreBreakdown: score.scoreBreakdown } : {}),
        aiFallback: false,
      };
    });
  } catch (err) {
    if (!allowFallback) {
      throw new HttpError(503, "Chưa chấm được điểm tin cậy. Vui lòng thử lại.");
    }
    console.warn("AI scoring fallback activated:", err?.message ?? err?.name ?? "unavailable");
    return localScoreReports(reports);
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
          authorPriorConfirm, authorPriorDispute, confirmRecent, disputeRecent,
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
          authorPriorConfirm,
          authorPriorDispute,
          confirmRecent,
          disputeRecent,
        })),
      }),
      redirect: "error",
      signal: AbortSignal.timeout(4500),
    });
    if (!response.ok) throw new Error();
    return await response.json();
  } catch (err) {
    console.warn("AI insights fallback activated:", err?.message ?? err?.name ?? "unavailable");
    const active = reports.filter(r => r.status === "ACTIVE" && (r.confirmCount - r.disputeCount) > -3);
    const severeCount = active.filter(r => r.waterLevelCm > 30).length;
    return {
      generatedAt: new Date().toISOString(),
      totalActive: active.length,
      severeCount,
      suspiciousCount: reports.filter(r => (r.confirmCount - r.disputeCount) <= -3).length,
      resolvedCount: reports.filter(r => r.status === "RESOLVED").length,
      riskLevel: severeCount >= 5 ? "CRITICAL" : severeCount >= 2 ? "HIGH" : active.length >= 1 ? "MODERATE" : "LOW",
      advisory: "Đang thống kê bằng cách dự phòng.",
      hotspots: [],
      aiFallback: true,
    };
  }
}
