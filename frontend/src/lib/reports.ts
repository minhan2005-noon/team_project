import type { FloodReport } from "./types";

export type Verdict = "DUNG" | "SAI";
export type ReportStatus = "ACTIVE" | "RESOLVED";
export type ConfidenceLevel = "HIGH" | "MEDIUM" | "LOW" | "SUSPICIOUS";

export interface StoredReport extends FloodReport {
  isOwner: boolean;
  myVerdict: Verdict | null;
  hidden: boolean;
  duplicatePhoto: boolean;
  trustScore: number;
  status?: ReportStatus;
  canResolve: boolean;
  canReopen: boolean;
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
  nextCursor: string | null;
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

export interface AuditQuery {
  action?: string;
  status?: AuditLogEntry["status"];
  from?: string;
  to?: string;
  cursor?: string;
}

export type ReportInput = Pick<
  FloodReport,
  "address" | "latitude" | "longitude" | "waterLevelCm" | "photoUrl" | "description"
> & { photoData?: string };

async function apiJson<T>(url: string, method = "GET", body?: unknown, signal?: AbortSignal): Promise<T> {
  const response = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal,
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

export function fetchComments(reportId: string, cursor?: string): Promise<{
  comments: ReportComment[];
  nextCursor: string | null;
}> {
  const query = cursor ? "?" + new URLSearchParams({ cursor }) : "";
  return apiJson(`/api/reports/${reportId}/comments${query}`);
}

export function postComment(reportId: string, content: string): Promise<{ comment: ReportComment }> {
  return apiJson<{ comment: ReportComment }>(`/api/reports/${reportId}/comments`, "POST", { content });
}

export function updateComment(reportId: string, commentId: string, content: string): Promise<{ comment: ReportComment }> {
  return apiJson(`/api/reports/${reportId}/comments/${commentId}`, "PATCH", { content });
}

export function removeComment(reportId: string, commentId: string): Promise<void> {
  return apiJson<void>(`/api/reports/${reportId}/comments/${commentId}`, "DELETE");
}

export function fetchAuditLogs(options: AuditQuery, signal: AbortSignal): Promise<AuditResponse> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value) query.set(key, value);
  }
  return apiJson<AuditResponse>(`/api/audit?${query}`, "GET", undefined, signal);
}
