"use client";

import type { StoredReport, Verdict } from "@/lib/reports";

interface VerifyButtonsProps {
  report: StoredReport;
  busy: boolean;
  onVote: (report: StoredReport, verdict: Verdict | null) => void;
}

export default function VerifyButtons({ report, busy, onVote }: VerifyButtonsProps) {
  if (report.isOwner) {
    return <p className="text-xs text-muted">Cộng đồng xác minh báo cáo của bạn · {report.confirmCount} đúng · {report.disputeCount} sai</p>;
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={busy || report.myVerdict === "DUNG"}
        aria-pressed={report.myVerdict === "DUNG"}
        onClick={() => onVote(report, "DUNG")}
        className="rounded-full border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 disabled:opacity-60"
      >✓ Đúng, chỗ này ngập ({report.confirmCount})</button>
      <button
        type="button"
        disabled={busy || report.myVerdict === "SAI"}
        aria-pressed={report.myVerdict === "SAI"}
        onClick={() => onVote(report, "SAI")}
        className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-muted disabled:opacity-60"
      >✕ Sai, không ngập ({report.disputeCount})</button>
      {report.myVerdict && <button type="button" onClick={() => onVote(report, null)} disabled={busy}
        className="text-xs font-semibold text-muted underline">Rút xác minh</button>}
    </div>
  );
}
