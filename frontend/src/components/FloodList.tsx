"use client";

import { useEffect, useState } from "react";
import type { FloodReport } from "@/lib/types";
import { ageOpacity, severityOf } from "@/lib/flood";
import type { CSSProperties } from "react";
import TimeAgo from "./TimeAgo";

interface FloodListProps {
  reports: FloodReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function FloodList({ reports, selectedId, onSelect }: FloodListProps) {
  /* Độ mờ theo tuổi cũng dùng Date.now() nên chỉ áp sau khi mount ở client,
     trước đó để opacity 1 cho khớp với bản server render (tránh hydration). */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div className="flood-scroll min-h-0 flex-1 overflow-y-auto">
      {reports.length === 0 ? (
        <p className="p-4 text-sm text-muted">Chưa có điểm ngập nào khớp bộ lọc.</p>
      ) : null}
      {reports.map((r, i) => {
        const sev = severityOf(r.waterLevelCm);
        const op = mounted ? ageOpacity(r.createdAt) : 1;
        const selected = r.id === selectedId;
        return (
          <button
            key={r.id}
            onClick={() => onSelect(r.id)}
            style={{ opacity: Math.max(op, 0.55), "--d": `${Math.min(i, 8) * 45}ms` } as CSSProperties}
            className={`row-neon animate-slide-up flex w-full gap-3 border-b border-line px-4 py-3 text-left transition hover:bg-brand-light ${
              selected ? "bg-brand-light" : "bg-white"
            }`}
          >
            <span
              className="mt-1 h-3 w-3 shrink-0 rounded-full"
              style={{ background: sev.color, boxShadow: `0 0 8px ${sev.color}` }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{r.address}</span>
              <span className="mt-0.5 block text-xs text-muted">
                {sev.label} · {r.waterLevelCm} cm
                <TimeAgo date={r.createdAt} prefix=" · " />
              </span>
              <span className="mt-1 block text-xs">
                <span className="font-medium text-emerald-700">✓ {r.confirmCount} đúng</span>
                {" · "}
                <span className="text-muted">✕ {r.disputeCount} sai</span>
              </span>
            </span>
            {r.photoUrl ? (
              <img
                src={r.photoUrl}
                alt=""
                className="h-14 w-14 shrink-0 rounded-lg object-cover"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
