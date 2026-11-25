import type { FloodReport, Severity } from "./types";

/* Mức ngập: càng sâu màu càng nóng, tông neon sáng dịu (cyan -> hổ phách -> đỏ hồng). */
export function severityOf(levelCm: number): {
  key: Severity;
  label: string;
  color: string;
  bg: string;
} {
  if (levelCm < 15)
    return { key: "nhe", label: "Nhẹ", color: "#06b6d4", bg: "#cffafe" };
  if (levelCm <= 30)
    return { key: "vua", label: "Vừa", color: "#f59e0b", bg: "#fef3c7" };
  return { key: "nang", label: "Nặng", color: "#ef4444", bg: "#fee2e2" };
}

/* Điểm cũ tự mờ dần theo thời gian (độ mờ dùng cho marker trên bản đồ). */
export function ageOpacity(createdAt: string): number {
  const ageH = (Date.now() - new Date(createdAt).getTime()) / 3600000;
  if (ageH < 1) return 1;
  if (ageH < 6) return 0.8;
  if (ageH < 24) return 0.55;
  return 0.35;
}

/* Thời gian tương đối bằng tiếng Việt. */
export function timeAgo(createdAt: string): string {
  const s = Math.floor((Date.now() - new Date(createdAt).getTime()) / 1000);
  if (s < 60) return "vừa xong";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} phút trước`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

/* Điểm tin cậy của một báo cáo: xác nhận đúng trừ xác nhận sai.
   AI sẽ dùng số này để ẩn báo cáo bị đánh sai nhiều (xem AI/README.md). */
export function trustScore(r: FloodReport): number {
  return r.confirmCount - r.disputeCount;
}
