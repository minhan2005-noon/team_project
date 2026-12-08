"use client";

import { useEffect, useState } from "react";
import type { StoredReport } from "@/lib/reports";
import type { AreaDetail } from "@/lib/routing";
import { ageOpacity, displayAddress, pinSeverityColor, severityOf } from "@/lib/flood";
import type { CSSProperties } from "react";
import TimeAgo from "./TimeAgo";
import DropMascot from "./DropMascot";

interface FloodListProps {
  reports: StoredReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /* Khu vuc tra tu toa do (phuong/quan) de hien dong phu duoi ten duong
     — FloodApp nap bang reverseGeocodeDetail khi chon diem. Chua co thi
     hien "Bao boi: <ten>" nhu cu. */
  reportAreas?: Record<string, AreaDetail>;
  /* Tieu de khi danh sach trong — FloodApp chon tuy ly do: khong khop
     tim kiem, khu vuc dang xem chua co bao cao, hay chi khong khop bo
     loc. Mac dinh la cau cu. */
  emptyTitle?: string;
}

/* Dong phu duoi ten duong: "Phuong X, Quan Y" khi co du lieu khu vuc
   that, neu khong thi "Bao boi: <ten nguoi bao>". */
export function wardLine(report: StoredReport, area?: AreaDetail): string {
  const parts: string[] = [];
  if (area?.suburb) parts.push(area.suburb);
  if (area?.cityDistrict) parts.push(area.cityDistrict);
  if (parts.length > 0) return parts.join(", ");
  return `Báo bởi: ${report.authorName}`;
}

export default function FloodList({ reports, selectedId, onSelect, reportAreas = {}, emptyTitle = "Chưa có điểm ngập nào khớp bộ lọc." }: FloodListProps) {
  /* Độ mờ theo tuổi cũng dùng Date.now() nên chỉ áp sau khi mount ở client,
     trước đó để opacity 1 cho khớp với bản server render (tránh hydration). */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div className="space-y-3 px-5 py-4">
      {reports.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-8 text-center">
          <DropMascot size={64} />
          <p className="mt-3 text-sm font-semibold">{emptyTitle}</p>
          <p className="mt-1 text-xs text-muted">Thử đổi bộ lọc, hoặc báo điểm ngập mới cho mọi người cùng biết.</p>
        </div>
      ) : null}
      {reports.map((r, i) => {
        const sev = severityOf(r.waterLevelCm);
        const op = mounted ? ageOpacity(r.createdAt) : 1;
        const selected = r.id === selectedId;
        const isResolved = r.status === "RESOLVED";
        const pinColor = pinSeverityColor(r.waterLevelCm, isResolved);
        const area = reportAreas[r.latitude + "," + r.longitude];
        return (
          <button
            key={r.id}
            onClick={() => onSelect(r.id)}
            style={{ opacity: Math.max(op, 0.55), "--d": `${Math.min(i, 8) * 45}ms` } as CSSProperties}
            className={`row-neon lift animate-slide-up flex w-full gap-3 rounded-[20px] p-4 text-left transition ${
              selected ? "row-selected" : "report-card"
            }`}
          >
            <span className="relative mt-1 h-[18px] w-[18px] shrink-0">
              <span
                className="absolute inset-0 rounded-full"
                style={{ background: pinColor, opacity: 0.15 }}
              />
              <span
                className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                style={{ background: pinColor }}
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-base font-semibold text-ink">{displayAddress(r)}</span>
              <span className="mt-0.5 block text-[13px] text-[#587286]">{wardLine(r, area)}</span>
              <span className="mt-2 flex flex-wrap items-center gap-1.5">
                <span className="level-pill" style={{ color: pinColor }}>
                  {isResolved ? "Đã rút" : `${r.waterLevelCm} cm`}
                </span>
                {r.hidden ? (
                  <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                    Cần xác minh
                  </span>
                ) : null}
              </span>
            </span>
            <span className="shrink-0 self-end text-xs text-[#587286]">
              <TimeAgo date={r.createdAt} />
            </span>
          </button>
        );
      })}
    </div>
  );
}
