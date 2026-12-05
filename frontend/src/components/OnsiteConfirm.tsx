"use client";

import { useEffect, useState } from "react";
import type { OnsiteVerdict, StoredReport } from "@/lib/reports";
import { distanceM, formatDistanceM, onsiteCountLines, ONSITE_RADIUS_M } from "@/lib/flood";

export interface OnsiteCoords {
  lat: number;
  lng: number;
}

interface OnsiteConfirmProps {
  report: StoredReport;
  onConfirm: (report: StoredReport, verdict: OnsiteVerdict, coords: OnsiteCoords) => Promise<void>;
}

type GeoState =
  | { kind: "checking" }
  | { kind: "near"; distanceM: number; coords: OnsiteCoords }
  | { kind: "far"; distanceM: number }
  | { kind: "unavailable"; reason: string };

/* Xac nhan tai cho (05/12/2026): chi hien 2 nut khi nguoi dung dang
   dung trong vong 200 m quanh diem ngap (tinh o client de an/hien nut;
   server kiem tra lai truoc khi ghi nhan). An danh, khong can dang nhap. */
export default function OnsiteConfirm({ report, onConfirm }: OnsiteConfirmProps) {
  const [geo, setGeo] = useState<GeoState>({ kind: "checking" });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setGeo({ kind: "checking" });
    if (!("geolocation" in navigator)) {
      setGeo({ kind: "unavailable", reason: "Trình duyệt này không lấy được vị trí." });
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (cancelled) return;
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const d = distanceM(coords.lat, coords.lng, report.latitude, report.longitude);
        setGeo(d <= ONSITE_RADIUS_M ? { kind: "near", distanceM: d, coords } : { kind: "far", distanceM: d });
      },
      (error) => {
        if (cancelled) return;
        setGeo({
          kind: "unavailable",
          reason:
            error.code === 1
              ? "Bật quyền vị trí để xác nhận tại chỗ."
              : "Chưa lấy được vị trí. Thử lại sau.",
        });
      },
      { timeout: 10000, enableHighAccuracy: false },
    );
    return () => {
      cancelled = true;
    };
  }, [report.id, report.latitude, report.longitude]);

  async function confirm(verdict: OnsiteVerdict) {
    if (geo.kind !== "near" || busy) return;
    setBusy(true);
    try {
      await onConfirm(report, verdict, geo.coords);
    } finally {
      setBusy(false);
    }
  }

  const countLines = onsiteCountLines(report);
  return (
    <div className="mt-2">
      {countLines.map((line, i) => (
        <p key={i} className={i === 0 ? "text-xs font-bold text-emerald-700" : "mt-0.5 text-xs text-muted"}>
          {line}
        </p>
      ))}
      {geo.kind === "checking" ? (
        <p className="mt-1 text-xs text-muted">Đang lấy vị trí của bạn…</p>
      ) : geo.kind === "near" ? (
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm("CONFIRM")}
            className="rounded-full border border-sky-600 bg-sky-50 px-3 py-1.5 text-xs font-bold text-sky-700 disabled:opacity-60"
          >
            Đúng, đang ngập ở đây
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void confirm("CLEARED")}
            className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-muted disabled:opacity-60"
          >
            Đã rút rồi
          </button>
          <span className="text-[11px] text-muted">Bạn đang ở gần điểm này (cách {formatDistanceM(geo.distanceM)}).</span>
        </div>
      ) : geo.kind === "far" ? (
        <p className="mt-1 text-xs text-muted">
          Đứng gần điểm ngập mới xác nhận được (bạn đang cách khoảng {formatDistanceM(geo.distanceM)}).
        </p>
      ) : (
        <p className="mt-1 text-xs text-muted">{geo.reason}</p>
      )}
    </div>
  );
}
