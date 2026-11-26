/* Kiểu dữ liệu dùng chung cho phần giao diện.
   Khớp với schema Prisma sẽ làm ở database/ (FloodReport, Verification):
   - FloodReport: id, userId, latitude, longitude, address, waterLevelCm,
     photoUrl, description, createdAt.
   - Verification: reportId, userId, verdict (ĐÚNG/SAI) — ở giao diện hiện
     bằng confirmCount / disputeCount. */

export type Severity = "nhe" | "vua" | "nang";

export interface FloodReport {
  id: string;
  latitude: number;
  longitude: number;
  address: string;
  waterLevelCm: number;
  photoUrl?: string;
  description?: string;
  createdAt: string; // ISO string
  authorName: string;
  confirmCount: number;
  disputeCount: number;
}
