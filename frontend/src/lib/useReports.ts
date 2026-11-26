"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { reportRequest, type ReportInput, type StoredReport, type Verdict } from "./reports";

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

  async function change(path: string, method: string, body?: ReportInput | { verdict: Verdict } | { status: "ACTIVE" | "RESOLVED" }) {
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
        return report && (!report.hidden || report.isOwner || report.myVerdict) ? [report, ...remaining] : remaining;
      });
      return report;
    } finally {
      locked.current = false;
      setSaving(false);
    }
  }

  return { reports, refresh, loadError, lastSync, saving, change };
}
