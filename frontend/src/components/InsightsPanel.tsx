"use client";

import { useCallback, useEffect, useState } from "react";
import {
  fetchAuditLogs,
  fetchInsights,
  type AiInsights,
  type AuditResponse,
  type FloodHotspot,
} from "@/lib/reports";

/* Các prop về vùng ngập trên bản đồ là tùy chọn: trang quản trị không có
   bản đồ nên không truyền chúng, lúc đó chỉ hiện danh sách vùng ngập. */
interface InsightsPanelProps {
  showHotspots?: boolean;
  onToggleHotspots?: () => void;
  onHotspotsChange?: (hotspots: FloodHotspot[]) => void;
  onFocusHotspot?: (lat: number, lng: number) => void;
}

const RISK_STYLE: Record<AiInsights["riskLevel"], { label: string; cls: string }> = {
  CRITICAL: { label: "KHẨN CẤP", cls: "border-red-300 bg-red-50 text-red-700" },
  HIGH: { label: "CẢNH BÁO CAO", cls: "border-amber-300 bg-amber-50 text-amber-700" },
  MODERATE: { label: "TRUNG BÌNH", cls: "border-sky-300 bg-sky-50 text-sky-700" },
  LOW: { label: "AN TOÀN", cls: "border-emerald-300 bg-emerald-50 text-emerald-700" },
};

const ACTION_LABEL: Record<string, string> = {
  REPORT_CREATE: "Tạo báo cáo ngập",
  REPORT_UPDATE: "Cập nhật báo cáo",
  REPORT_DELETE: "Xóa báo cáo",
  REPORT_RESOLVE: "Đổi trạng thái rút nước",
  VOTE_CAST: "Gửi phiếu xác minh",
  VOTE_CHANGE: "Đổi phiếu xác minh",
  VOTE_RETRACT: "Rút phiếu xác minh",
  COMMENT_CREATE: "Bình luận hiện trường",
  COMMENT_DELETE: "Xóa bình luận",
  SHOP_RESERVE: "Giữ hàng 30 phút",
  SHOP_CANCEL: "Hủy giữ hàng",
  SECURITY_RATE_LIMIT: "Chặn gửi quá nhanh",
  SECURITY_SSRF_BLOCK: "Chặn đường dẫn lạ",
};

export default function InsightsPanel({
  showHotspots,
  onToggleHotspots,
  onHotspotsChange,
  onFocusHotspot,
}: InsightsPanelProps) {
  const [insights, setInsights] = useState<AiInsights | null>(null);
  const [audit, setAudit] = useState<AuditResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [section, setSection] = useState<"ai" | "security">("ai");

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [aiRes, auditRes] = await Promise.all([fetchInsights(), fetchAuditLogs()]);
      setInsights(aiRes);
      setAudit(auditRes);
      onHotspotsChange?.(aiRes.hotspots);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa tải được dữ liệu phân tích.");
    } finally {
      setLoading(false);
    }
  }, [onHotspotsChange]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const risk = insights ? RISK_STYLE[insights.riskLevel] : null;

  return (
    <div className="flood-scroll ui-v3-insights min-h-0 flex-1 overflow-y-auto p-4">
      <div className="flex items-center justify-between gap-2">
        <div className="ui-v3-seg flex rounded-full border border-line bg-bg p-0.5 text-xs font-bold">
          <button
            type="button"
            onClick={() => setSection("ai")}
            className={
              "rounded-full px-3 py-1 transition " +
              (section === "ai" ? "bg-brand text-white" : "text-muted hover:text-ink")
            }
          >
            Tổng quan
          </button>
          <button
            type="button"
            onClick={() => setSection("security")}
            className={
              "rounded-full px-3 py-1 transition " +
              (section === "security" ? "bg-brand text-white" : "text-muted hover:text-ink")
            }
          >
            An toàn & kiểm tra
          </button>
        </div>
        <button
          type="button"
          onClick={() => void loadAll()}
          className="rounded-full border border-line px-2.5 py-1 text-[11px] font-bold text-muted hover:bg-bg hover:text-ink"
        >
          Làm mới
        </button>
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700">
          {error}
        </div>
      ) : null}

      {loading && !insights ? (
        <p className="mt-6 text-center text-xs text-muted">Đang tổng hợp dữ liệu…</p>
      ) : null}

      {section === "ai" && insights && risk ? (
        <div className="mt-4 space-y-3">
          <div className={`rounded-2xl border p-3.5 ${risk.cls}`}>
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-extrabold tracking-widest">MỨC CẢNH BÁO</span>
              <span className="rounded-full bg-white/70 px-2.5 py-0.5 text-xs font-extrabold">{risk.label}</span>
            </div>
            <p className="mt-2 text-xs leading-relaxed">{insights.advisory}</p>
          </div>

          <div className="ui-v3-statgrid grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-line bg-bg p-3">
              <p className="text-[11px] font-semibold uppercase text-muted">Đang ngập</p>
              <p className="mt-0.5 text-xl font-extrabold text-sky-600">{insights.totalActive}</p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-3">
              <p className="text-[11px] font-semibold uppercase text-muted">Điểm nặng (&gt;30cm)</p>
              <p className="mt-0.5 text-xl font-extrabold text-red-600">{insights.severeCount}</p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-3">
              <p className="text-[11px] font-semibold uppercase text-muted">Điểm nghi ngờ</p>
              <p className="mt-0.5 text-xl font-extrabold text-amber-600">{insights.suspiciousCount}</p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-3">
              <p className="text-[11px] font-semibold uppercase text-muted">Đã rút nước</p>
              <p className="mt-0.5 text-xl font-extrabold text-emerald-600">{insights.resolvedCount}</p>
            </div>
          </div>

          {onToggleHotspots ? (
          <div className="flex items-center justify-between rounded-xl border border-line bg-bg px-3 py-2.5">
            <div>
              <p className="text-xs font-bold text-ink">Vùng ngập tập trung trên bản đồ</p>
              <p className="text-[11px] text-muted">Gom cụm điểm ngập bán kính 650m</p>
            </div>
            <button
              type="button"
              onClick={onToggleHotspots}
              className={
                "rounded-full px-3 py-1 text-xs font-bold " +
                (showHotspots ? "bg-brand text-white" : "border border-line text-muted")
              }
            >
              {showHotspots ? "Đang bật" : "Đang tắt"}
            </button>
          </div>
          ) : null}

          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted">
              Vùng ngập tập trung ({insights.hotspots.length})
            </p>
            {insights.hotspots.length === 0 ? (
              <p className="mt-2 rounded-xl border border-line bg-bg p-3 text-xs text-muted">
                Chưa phát hiện cụm ngập tập trung nào (cần tối thiểu 2 điểm gần nhau trong bán kính 650m).
              </p>
            ) : (
              <div className="mt-2 space-y-2">
                {insights.hotspots.map((h) => {
                  const body = (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-extrabold text-ink">
                          Vùng {h.reportCount} điểm ngập · tối đa {h.maxWaterLevelCm} cm
                        </span>
                        <span
                          className={
                            "rounded-full px-2 py-0.5 text-[10px] font-bold " +
                            (h.severity === "nang"
                              ? "bg-red-100 text-red-700"
                              : h.severity === "vua"
                                ? "bg-amber-100 text-amber-700"
                                : "bg-sky-100 text-sky-700")
                          }
                        >
                          TB {h.avgWaterLevelCm} cm
                        </span>
                      </div>
                      {h.sampleAddresses.length > 0 ? (
                        <p className="mt-1 truncate text-[11px] text-muted">
                          Khu vực: {h.sampleAddresses.join(" · ")}
                        </p>
                      ) : null}
                    </>
                  );
                  const cls =
                    "row-neon block w-full rounded-xl border border-line bg-white p-3 text-left";
                  return onFocusHotspot ? (
                    <button
                      key={h.id}
                      type="button"
                      onClick={() => onFocusHotspot(h.centerLat, h.centerLng)}
                      className={cls}
                    >
                      {body}
                    </button>
                  ) : (
                    <div key={h.id} className={cls}>
                      {body}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {section === "security" && audit ? (
        <div className="mt-4 space-y-3">
          <div className="ui-v3-shield rounded-2xl border border-sky-200 bg-sky-50 p-3.5">
            <p className="text-xs font-extrabold text-sky-700">Lá chắn bảo mật đa tầng đang hoạt động</p>
            <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
              {audit.securityControls.ssrfProtection ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">✓ Chặn đường dẫn lạ</span>
              ) : null}
              {audit.securityControls.polyglotPhotoCheck ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">✓ Kiểm tra ảnh tải lên</span>
              ) : null}
              {audit.securityControls.rowLevelLocking ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">✓ Khóa khi sửa cùng lúc</span>
              ) : null}
              {audit.securityControls.immutableAuditTrail ? (
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">✓ Nhật ký không sửa được</span>
              ) : null}
              <span className="rounded-full bg-sky-100 px-2 py-0.5 text-sky-700">✓ Chặn trang khác giả mạo</span>
            </div>
          </div>

          <div className="ui-v3-statgrid ui-v3-statgrid-3 grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line bg-bg p-2.5 text-center">
              <p className="text-[10px] font-semibold uppercase text-muted">Tổng sự kiện</p>
              <p className="mt-0.5 text-lg font-extrabold text-ink">{audit.summary.totalEvents}</p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-2.5 text-center">
              <p className="text-[10px] font-semibold uppercase text-muted">24h qua</p>
              <p className="mt-0.5 text-lg font-extrabold text-sky-600">{audit.summary.eventsLast24h}</p>
            </div>
            <div className="rounded-xl border border-line bg-bg p-2.5 text-center">
              <p className="text-[10px] font-semibold uppercase text-muted">Bị chặn</p>
              <p className="mt-0.5 text-lg font-extrabold text-red-600">{audit.summary.blockedEvents}</p>
            </div>
          </div>

          <div>
            <p className="text-xs font-extrabold uppercase tracking-wide text-muted">
              Nhật ký hoạt động & bảo mật ({audit.logs.length})
            </p>
            <div className="mt-2 space-y-2">
              {audit.logs.length === 0 ? (
                <p className="rounded-xl border border-line bg-bg p-3 text-xs text-muted">
                  Chưa có sự kiện nào được ghi nhận.
                </p>
              ) : (
                audit.logs.map((entry) => (
                  <div key={entry.id} className="rounded-xl border border-line bg-white p-2.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-ink">
                        {ACTION_LABEL[entry.action] || entry.action}
                      </span>
                      <span
                        className={
                          "rounded-full px-2 py-0.5 text-[10px] font-bold " +
                          (entry.status === "BLOCKED"
                            ? "bg-red-100 text-red-700"
                            : "bg-emerald-100 text-emerald-700")
                        }
                      >
                        {entry.status === "BLOCKED" ? "Đã chặn" : "Xong"}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] text-muted">
                      {new Date(entry.createdAt).toLocaleString("vi-VN")}
                      {entry.ipAddress ? ` · IP ${entry.ipAddress}` : ""}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
