/* Hang doi bao cao offline (localStorage outbox).
   Luong chay: ReportForm goi onSubmit -> FloodApp.handleSubmit goi
   useReports.change; neu mat mang (fetch nem TypeError hoac
   navigator.onLine === false) thi bao cao duoc dua vao outbox thay vi
   mat han. Khi co mang lai (su kien "online" hoac mo app), FloodApp goi
   flushOutbox trong useReports de gui tung bao cao da doi len server.
   Gioi han: toi da 20 bao cao doi; qua gioi han thi bao cao cu nhat bi
   loai va ham enqueue tra ve { queued: false, reason: "full" }. Anh
   dinh kem dang File khong luu duoc vao localStorage nen bao cao doi
   chi giu duong dan anh (photoUrl) neu co; anh dang File phai chup
   lai sau khi co mang. */

import type { ReportInput } from "./reports";

export interface QueuedReport extends ReportInput {
  queueId: string;
  queuedAt: string;
}

export const OUTBOX_KEY = "flood-report-outbox";
export const OUTBOX_MAX = 20;

export function loadOutbox(): QueuedReport[] {
  try {
    const raw = window.localStorage.getItem(OUTBOX_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as QueuedReport[]) : [];
  } catch {
    return [];
  }
}

function saveOutbox(items: QueuedReport[]): void {
  try {
    window.localStorage.setItem(OUTBOX_KEY, JSON.stringify(items));
  } catch {
    /* localStorage day hoac khong ghi duoc: bo qua, bao cao doi se mat. */
  }
}

export function enqueueReport(input: ReportInput): { queued: boolean; reason?: string } {
  const items = loadOutbox();
  if (items.length >= OUTBOX_MAX) return { queued: false, reason: "full" };
  const queued: QueuedReport = {
    ...input,
    photoData: undefined,
    queueId: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
    queuedAt: new Date().toISOString(),
  };
  items.push(queued);
  saveOutbox(items);
  return { queued: true };
}

export function removeQueued(queueId: string): void {
  saveOutbox(loadOutbox().filter((q) => q.queueId !== queueId));
}
