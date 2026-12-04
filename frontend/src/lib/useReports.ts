"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportRequest, type ReportInput, type StoredReport, type Verdict } from "./reports";
import { loadOutbox, removeQueued } from "./offlineOutbox";

export function useReports(live: boolean, includeDisputed = false) {
  const [reports, setReports] = useState<StoredReport[]>([]);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [loadError, setLoadError] = useState("");
  const [saving, setSaving] = useState(false);
  const revision = useRef(0);
  const locked = useRef(false);

  const refresh = useCallback(async () => {
    if (locked.current) return;
    const version = ++revision.current;
    try {
      const result = new Map<string, StoredReport>();
      let cursor: string | null = null;
      do {
        const query = new URLSearchParams({ limit: "250" });
        if (includeDisputed) query.set("includeDisputed", "true");
        if (cursor) query.set("cursor", cursor);
        const page: { reports: StoredReport[]; nextCursor: string | null } = await reportRequest("?" + query);
        if (revision.current !== version) return;
        for (const report of page.reports) result.set(report.id, report);
        cursor = page.nextCursor;
      } while (cursor);
      setReports([...result.values()]);
      setLastSync(Date.now());
      setLoadError("");
    } catch (error) {
      if (revision.current === version) setLoadError(error instanceof Error ? error.message : "Chưa tải được báo cáo.");
    }
  }, [includeDisputed]);

  /* Hang doi offline (xem lib/offlineOutbox): bao cao gui luc mat mang
     duoc luu o localStorage, flushOutbox gui lai tung bao cao khi co
     mang; gap loi thi dung lai de lan sau gui tiep, khong lam mat doi. */
  const [outboxCount, setOutboxCount] = useState(0);
  const refreshOutbox = useCallback(() => {
    try {
      setOutboxCount(loadOutbox().length);
    } catch {
      setOutboxCount(0);
    }
  }, []);
  useEffect(() => {
    refreshOutbox();
  }, [refreshOutbox]);

  const flushOutbox = useCallback(async (): Promise<number> => {
    const queued = loadOutbox();
    if (queued.length === 0) {
      refreshOutbox();
      return 0;
    }
    let sent = 0;
    for (const item of queued) {
      try {
        await reportRequest("", "POST", {
          address: item.address,
          waterLevelCm: item.waterLevelCm,
          photoUrl: item.photoUrl,
          description: item.description,
          latitude: item.latitude,
          longitude: item.longitude,
          reporterName: item.reporterName,
          reporterPhone: item.reporterPhone,
        });
        removeQueued(item.queueId);
        sent++;
      } catch {
        break;
      }
    }
    refreshOutbox();
    if (sent > 0) void refresh();
    return sent;
  }, [refresh, refreshOutbox]);

  useEffect(() => {
    let active = true;
    let timer: number;
    async function tick() {
      await refresh();
      if (active && live) timer = window.setTimeout(tick, 15000);
    }
    if (live) void tick();
    return () => {
      active = false;
      ++revision.current;
      window.clearTimeout(timer);
    };
  }, [live, refresh]);

  async function change(path: string, method: string, body?: ReportInput | { verdict: Verdict } | { status: "ACTIVE" | "RESOLVED" | "PENDING" | "REJECTED" }) {
    if (locked.current) throw new Error("Một thay đổi đang được lưu.");
    locked.current = true;
    ++revision.current;
    setSaving(true);
    try {
      const response = await reportRequest<{ report: StoredReport } | undefined>(path, method, body);
      const report = response?.report;
      const id = report?.id || path.split("/")[1] || path.slice(1);
      setReports((previous) => {
        const remaining = previous.filter((r) => r.id !== id);
        // Hang doi duyet: bao cao moi tao dang cho duyet (PENDING) thi khong
        // dua vao danh sach hien tai — no chua hien cong khai, doi quan tri
        // vien duyet roi lan dong bo sau (15 giay) moi thay.
        if (report?.status === "PENDING") return remaining;
        return report && (!report.hidden || report.isOwner || report.myVerdict) ? [report, ...remaining] : remaining;
      });
      return report;
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  return { reports, refresh, loadError, lastSync, saving, change, outboxCount, flushOutbox, refreshOutbox };
}
