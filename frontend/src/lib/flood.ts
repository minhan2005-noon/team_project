import type { FloodReport, Severity } from "./types";

/* Mức ngập: càng sâu màu càng nóng (xanh trời -> hổ phách -> đỏ).
   Nền badge dùng tông nhạt trong suốt để đọc rõ trên nền sáng.
   `chip` là class pill gradient dùng trên danh sách + thẻ chi tiết. */
export function severityOf(levelCm: number): {
  key: Severity;
  label: string;
  color: string;
  bg: string;
  chip: string;
} {
  if (levelCm < 15)
    return { key: "nhe", label: "Nhẹ", color: "#0ea5e9", bg: "rgba(14, 165, 233, 0.12)", chip: "chip-nhe" };
  if (levelCm <= 30)
    return { key: "vua", label: "Vừa", color: "#f59e0b", bg: "rgba(245, 158, 11, 0.12)", chip: "chip-vua" };
  return { key: "nang", label: "Nặng", color: "#ef4444", bg: "rgba(239, 68, 68, 0.12)", chip: "chip-nang" };
}

/* Dia chi hien thi: bao nhanh co the khong co dia chi (chi co toa do) —
   hien toa do thay vi de trong. */
export function displayAddress(report: Pick<FloodReport, "address" | "latitude" | "longitude">): string {
  const a = report.address?.trim();
  if (a) return a;
  return `${report.latitude.toFixed(5)}, ${report.longitude.toFixed(5)}`;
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
