import type { FloodReport } from "./types";

export type Verdict = "DUNG" | "SAI";
export type ReportStatus = "ACTIVE" | "RESOLVED" | "PENDING" | "REJECTED";
export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW" | "SUSPICIOUS";
// Xac nhan tai cho (05/12/2026): CONFIRM = "dung, dang ngap o day",
// CLEARED = "da rut roi". An danh, can dung gan diem (<= 200 m).
export type OnsiteVerdict = "CONFIRM" | "CLEARED";

export interface StoredReport extends FloodReport {
  isOwner: boolean;
  myVerdict: Verdict | null;
  hidden: boolean;
  duplicatePhoto: boolean;
  trustScore: number;
  status?: ReportStatus;
  resolvedAt?: string | null;
  updatedAt?: string;
  commentCount?: number;
  confidenceLevel?: ConfidenceLevel;
  riskFlags?: string[];
  aiReason?: string;
  nearbyCount?: number;
  authorReputation?: "NEW" | "TRUSTED" | "MIXED" | "UNRELIABLE";
}

export interface ReportComment {
  id: string;
  reportId: string;
  content: string;
  createdAt: string;
  authorName: string;
  isOwner: boolean;
}

export interface FloodHotspot {
  id: string;
  centerLat: number;
  centerLng: number;
  radiusM: number;
  reportCount: number;
  maxWaterLevelCm: number;
  avgWaterLevelCm: number;
  severity: "nhe" | "vua" | "nang";
  sampleAddresses: string[];
}

export interface AiInsights {
  generatedAt: string;
  totalActive: number;
  severeCount: number;
  suspiciousCount: number;
  resolvedCount: number;
  riskLevel: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  advisory: string;
  hotspots: FloodHotspot[];
}

export interface AuditLogEntry {
  id: string;
  action: string;
  targetType: string;
  targetId: string;
  ipAddress: string;
  requestId: string;
  status: "SUCCESS" | "BLOCKED" | "ERROR";
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface AuditResponse {
  logs: AuditLogEntry[];
  summary: {
    totalEvents: number;
    blockedEvents: number;
    eventsLast24h: number;
  };
  securityControls: {
    ssrfProtection: boolean;
    polyglotPhotoCheck: boolean;
    rowLevelLocking: boolean;
    immutableAuditTrail: boolean;
    rateLimits: Record<string, { maxRequests: number; windowSeconds: number }>;
  };
}

export type ReportInput = Pick<
  FloodReport,
  "address" | "latitude" | "longitude" | "waterLevelCm" | "photoUrl" | "description"
> & { photoData?: string; reporterName?: string; reporterPhone?: string };

async function apiJson<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
  });
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    if (response.status === 401) throw new Error("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
    throw new Error(error.error || "Yêu cầu chưa thành công. Vui lòng thử lại.");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function reportRequest<T>(path = "", method = "GET", body?: unknown): Promise<T> {
  return apiJson<T>("/api/reports" + path, method, body);
}

export function fetchInsights(): Promise<AiInsights> {
  return apiJson<AiInsights>("/api/reports/insights");
}

export function fetchComments(reportId: string): Promise<{ comments: ReportComment[] }> {
  return apiJson<{ comments: ReportComment[] }>(`/api/reports/${reportId}/comments`);
}

/* Xac nhan tai cho (05/12/2026): an danh, khong can dang nhap; server
   tu kiem tra khoang cach (<= 200 m) truoc khi ghi nhan. */
export function postOnsiteConfirm(
  reportId: string,
  verdict: OnsiteVerdict,
  latitude: number,
  longitude: number,
): Promise<{ report: StoredReport }> {
  return apiJson<{ report: StoredReport }>(`/api/reports/${reportId}/onsite-confirm`, "POST", {
    verdict,
    latitude,
    longitude,
  });
}

export function postComment(reportId: string, content: string): Promise<{ comment: ReportComment }> {
  return apiJson<{ comment: ReportComment }>(`/api/reports/${reportId}/comments`, "POST", { content });
}

export function removeComment(reportId: string, commentId: string): Promise<void> {
  return apiJson<void>(`/api/reports/${reportId}/comments/${commentId}`, "DELETE");
}

export function fetchAuditLogs(): Promise<AuditResponse> {
  return apiJson<AuditResponse>("/api/audit");
}
