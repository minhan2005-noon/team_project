/* API canh bao ngap (do W2 lam phia backend).
   Hop dong API:
   - GET /api/alerts -> danh sach thong bao cua minh, moi muc co truong read.
   - POST /api/alerts/:id/read -> danh dau 1 thong bao la da doc.
   - GET /api/alert-subscriptions -> danh sach khu vuc minh dang theo doi.
   - POST /api/alert-subscriptions { latitude, longitude } -> dang ky theo doi.
   - DELETE /api/alert-subscriptions/:id -> huy theo doi.
   Frontend goi qua route proxy /api/alerts* cua Next (xem
   src/app/api/alerts/[[...segments]]/route.ts), khong goi thang backend.
   Neu backend W2 chua xong, cac ham duoi day nem loi va giao dien hien
   "dang cho backend" thay vi vo app. */

export interface FloodAlert {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
  reportId?: string | null;
}

export interface AlertSubscription {
  id: string;
  latitude: number;
  longitude: number;
  radiusM?: number;
  createdAt?: string;
}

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
    throw new Error(error.error || "Chưa tải được cảnh báo. Vui lòng thử lại.");
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

/* Backend co the tra truc tiep mang, hoac boc trong { alerts: [...] }. */
function asArray<T>(data: unknown, key: string): T[] {
  if (Array.isArray(data)) return data as T[];
  if (typeof data === "object" && data !== null && Array.isArray((data as Record<string, unknown>)[key])) {
    return (data as Record<string, unknown>)[key] as T[];
  }
  return [];
}

function normalizeAlert(raw: Record<string, unknown>): FloodAlert {
  const title = typeof raw.title === "string" && raw.title ? raw.title : "Cảnh báo ngập mới";
  const message =
    typeof raw.message === "string" && raw.message
      ? raw.message
      : typeof raw.body === "string"
        ? raw.body
        : "";
  return {
    id: String(raw.id ?? ""),
    title,
    message,
    read: raw.read === true,
    createdAt: typeof raw.createdAt === "string" ? raw.createdAt : "",
    reportId: typeof raw.reportId === "string" ? raw.reportId : null,
  };
}

export async function fetchAlerts(): Promise<FloodAlert[]> {
  const data = await apiJson<unknown>("/api/alerts");
  return asArray<Record<string, unknown>>(data, "alerts")
    .filter((r) => r.id !== undefined)
    .map(normalizeAlert);
}

export async function markAlertRead(id: string): Promise<void> {
  await apiJson<void>(`/api/alerts/${encodeURIComponent(id)}/read`, "POST");
}

export async function fetchSubscriptions(): Promise<AlertSubscription[]> {
  const data = await apiJson<unknown>("/api/alert-subscriptions");
  return asArray<AlertSubscription>(data, "subscriptions");
}

export async function createSubscription(latitude: number, longitude: number): Promise<AlertSubscription> {
  const data = await apiJson<{ subscription: AlertSubscription } | AlertSubscription>(
    "/api/alert-subscriptions",
    "POST",
    { latitude, longitude },
  );
  if (data && typeof data === "object" && "subscription" in data) return data.subscription;
  return data as AlertSubscription;
}

export async function deleteSubscription(id: string): Promise<void> {
  await apiJson<void>(`/api/alert-subscriptions/${encodeURIComponent(id)}`, "DELETE");
}
