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
  /* Ten nguoi bao tu nhap (neu co); hien cong khai dang "Bao boi: <ten>".
     SDT chi admin thay (server chi tra ve khi la admin); ly do tu choi
     neu bao cao bi tu choi tu dong vi sdt khong hop le. */
  reporterName?: string | null;
  reporterPhone?: string | null;
  rejectReason?: string | null;
  /* Xac nhan tai cho (05/12/2026): so nguoi dung gan diem (<= 200 m) da
     xac nhan. Chi dem so luong, khong bao gio tra ve IP hay toa do nguoi
     xac nhan. Tuy chon vi du lieu mau / mo phong chua co so nay (thieu
     thi coi nhu 0); API that luon tra ve. */
  onsiteConfirmCount?: number;
  onsiteClearedCount?: number;
  /* Du bao rut nuoc (05/12/2026): so gio uoc luong den khi diem rut
     nuoc, tinh tu lich su rut nuoc that (trung vi thoi gian rut cua
     bao cao da xong gan do / toan thanh pho). null = chua du lich su
     de uoc luong — giao dien khong hien gi. */
  estimatedClearInHours?: number | null;
}
