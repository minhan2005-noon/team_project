"use client";

/* Nút xác minh đúng/sai cho một báo cáo.
   Bản giao diện: lượt bấm chỉ lưu trong bộ nhớ trang (mỗi báo cáo bấm 1 lần).
   Bản thật (Phát làm): gọi Server Action, server kiểm tra unique [reportId, userId]
   để 1 người chỉ xác minh 1 lần cho 1 báo cáo. */

interface VerifyButtonsProps {
  reportId: string;
  confirmCount: number;
  disputeCount: number;
  vote: "confirm" | "dispute" | null;
  onVote: (reportId: string, vote: "confirm" | "dispute") => void;
}

export default function VerifyButtons({
  reportId,
  confirmCount,
  disputeCount,
  vote,
  onVote,
}: VerifyButtonsProps) {
  const confirm = confirmCount + (vote === "confirm" ? 1 : 0);
  const dispute = disputeCount + (vote === "dispute" ? 1 : 0);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={vote !== null}
        onClick={() => onVote(reportId, "confirm")}
        className="rounded-full border border-emerald-600 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-700 disabled:opacity-60"
      >
        ✓ Đúng, chỗ này ngập ({confirm})
      </button>
      <button
        type="button"
        disabled={vote !== null}
        onClick={() => onVote(reportId, "dispute")}
        className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-muted disabled:opacity-60"
      >
        ✕ Sai, không ngập ({dispute})
      </button>
      {vote ? <span className="text-xs text-muted">Đã ghi nhận, cảm ơn bạn.</span> : null}
    </div>
  );
}
