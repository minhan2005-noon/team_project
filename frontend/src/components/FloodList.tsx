"use client";

import { useEffect, useState } from "react";
import type { StoredReport } from "@/lib/reports";
import { ageOpacity, displayAddress, severityOf } from "@/lib/flood";
import type { CSSProperties } from "react";
import TimeAgo from "./TimeAgo";
import DropMascot from "./DropMascot";

interface FloodListProps {
  reports: StoredReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export default function FloodList({ reports, selectedId, onSelect }: FloodListProps) {
  /* Độ mờ theo tuổi cũng dùng Date.now() nên chỉ áp sau khi mount ở client,
     trước đó để opacity 1 cho khớp với bản server render (tránh hydration). */
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return (
    <div>
      {reports.length === 0 ? (
        <div className="flex flex-col items-center px-4 py-8 text-center">
          <DropMascot size={64} />
          <p className="mt-3 text-sm font-semibold">Chưa có điểm ngập nào khớp bộ lọc.</p>
          <p className="mt-1 text-xs text-muted">Thử đổi bộ lọc, hoặc báo điểm ngập mới cho mọi người cùng biết.</p>
        </div>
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
            className={`row-neon lift animate-slide-up flex w-full gap-3 border-b border-line px-4 py-3 text-left transition hover:bg-brand-light ${
              selected ? "row-selected" : "bg-white"
            }`}
          >
            <span
              className="mt-1 h-3 w-3 shrink-0 rounded-full"
              style={{ background: `linear-gradient(135deg, ${sev.color}, ${sev.color}cc)`, boxShadow: `0 0 0 3px ${sev.bg}, 0 0 10px ${sev.color}` }}
            />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold">{displayAddress(r)}</span>
              <span className="mt-0.5 block text-xs text-muted">Báo bởi: {r.authorName}</span>
              {r.hidden ? (
                <span className="mt-1 inline-block rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                  Cần xác minh
                </span>
              ) : null}
              <span className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-muted">
                <span className={sev.chip}>{sev.label} · {r.waterLevelCm} cm</span>
                {r.hidden ? "Đã ẩn trên bản đồ" : ""}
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
                className="h-14 w-14 shrink-0 rounded-lg object-cover shadow-sm ring-1 ring-line"
              />
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
