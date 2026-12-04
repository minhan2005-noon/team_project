import { authClient, baseURL } from "./auth";

export type Verdict = "DUNG" | "SAI";
export type Report = {
  id: string; latitude: number; longitude: number; address: string;
  waterLevelCm: number; description?: string | null; createdAt: string;
  authorName: string; confirmCount: number; disputeCount: number;
  isOwner: boolean; myVerdict: Verdict | null; trustScore: number;
  status?: "ACTIVE" | "RESOLVED" | "PENDING" | "REJECTED";
};

export type ReportInput = {
  latitude: number; longitude: number; address: string; waterLevelCm: number;
  description?: string; photoData?: string;
};

export async function request<T>(path: string, method = "GET", body?: unknown): Promise<T> {
  const cookie = await authClient.getCookie();
  const response = await fetch(`${baseURL}${path}`, {
    method, credentials: "omit",
    headers: { Cookie: cookie, ...(body === undefined ? {} : { "Content-Type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(response.status === 401 ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại." : data.error || "Yêu cầu chưa thành công. Vui lòng thử lại.");
  }
  return response.status === 204 ? undefined as T : response.json();
}

export async function getReports(): Promise<Report[]> {
  const reports: Report[] = [];
  let cursor: string | null = null;
  do {
    const params = new URLSearchParams({ limit: "250" });
    if (cursor) params.set("cursor", cursor);
    const page: { reports: Report[]; nextCursor: string | null } = await request(`/api/reports?${params}`);
    reports.push(...page.reports);
    cursor = page.nextCursor;
  } while (cursor);
  return reports;
}
