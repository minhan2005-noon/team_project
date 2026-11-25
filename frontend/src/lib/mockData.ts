import type { FloodReport } from "./types";

/* Bản đồ bao quát cả Việt Nam: tâm giữa nước, khung bao từ Móng Cái
   (23.5°N) tới Cà Mau (8.5°N). MapContainer dùng bounds để vừa khung
   trên mọi màn hình; MAP_ZOOM là mức zoom dự phòng / khi la bàn bay về. */
export const MAP_CENTER: [number, number] = [15.0, 108.0];
export const MAP_ZOOM = 6;
export const VIETNAM_BOUNDS: [[number, number], [number, number]] = [
  [8.5, 102.0],
  [23.5, 110.0],
];

/* Dữ liệu mẫu để xem giao diện khi backend chưa xong — rải khắp cả nước
   (Bắc, Trung, Nam) để bản đồ toàn Việt Nam không bị trống.
   Thời gian tạo tính theo lúc tải trang (20 phút, 90 phút...) nên độ mờ
   theo thời gian lúc nào cũng thấy được. Khi Quân làm xong seed thật và
   Phát làm xong API, thay MOCK_REPORTS bằng dữ liệu gọi từ server.
   Ảnh: ảnh ngập THẬT của từng vùng, lấy từ báo chí (đã kiểm chứng tải được
   ngày 25/11/2026) — ảnh minh họa cho vùng đó, không phải ảnh chụp đúng
   con đường đúng thời điểm của báo cáo mẫu. Khi có dữ liệu thật, mỗi báo
   cáo dùng ảnh người dân tự chụp kèm theo. */
function minutesAgo(min: number): string {
  return new Date(Date.now() - min * 60 * 1000).toISOString();
}

export const MOCK_REPORTS: FloodReport[] = [
  {
    id: "r1",
    latitude: 21.007,
    longitude: 105.825,
    address: "Nguyễn Trãi, đoạn qua ngã tư Sở, Hà Nội",
    waterLevelCm: 25,
    photoUrl:
      "https://i.ex-cdn.com/danviet.vn/files/content/2026/08/27/huynh-thuc-khang-1828.jpg",
    description: "Ngập một làn đường, ô tô đi chậm.",
    createdAt: minutesAgo(20),
    authorName: "An",
    confirmCount: 12,
    disputeCount: 1,
  },
  {
    id: "r2",
    latitude: 18.679,
    longitude: 105.681,
    address: "Quang Trung, gần chợ Vinh, Nghệ An",
    waterLevelCm: 40,
    photoUrl:
      "https://media.thuonghieucongluan.vn/uploads/2024/09/23/5-1727076209.jpg",
    description: "Nước ngập nửa bánh xe, xe máy chết máy nhiều.",
    createdAt: minutesAgo(45),
    authorName: "Bình",
    confirmCount: 8,
    disputeCount: 0,
  },
  {
    id: "r3",
    latitude: 16.469,
    longitude: 107.587,
    address: "Lê Lợi, gần cầu Trường Tiền, Huế",
    waterLevelCm: 35,
    photoUrl:
      "https://thethaovanhoa.mediacdn.vn/thumb_w/1000/372676912336973824/2025/10/30/vnapotallutrencacsongohuedangxuongdannhungnhieunoivanbingap8374130-17617929264651934956935.jpg",
    description: "Ngập tới đầu gối, xe máy không qua được.",
    createdAt: minutesAgo(90),
    authorName: "Chi",
    confirmCount: 5,
    disputeCount: 2,
  },
  {
    id: "r4",
    latitude: 16.061,
    longitude: 108.222,
    address: "Nguyễn Văn Linh, đoạn qua cầu Rồng, Đà Nẵng",
    waterLevelCm: 18,
    photoUrl:
      "https://media-cdn-v2.laodong.vn/storage/newsportal/2023/10/14/1254295/Ngap_Lut_Da_Nang2.jpg",
    description: "Ngập ngang mắt cá chân, phụ huynh đón con phải đi vòng.",
    createdAt: minutesAgo(180),
    authorName: "Dũng",
    confirmCount: 9,
    disputeCount: 1,
  },
  {
    id: "r5",
    latitude: 12.245,
    longitude: 109.191,
    address: "Trần Phú, gần biển, Nha Trang",
    waterLevelCm: 12,
    photoUrl:
      "https://ss-images.saostar.vn/wp700/2025/10/16/pc/1760597384350/h5cds8cn8k1-ax7avjcb8l2-kotky0sr8z3.jpg",
    description: "Nước lấp xấp mặt đường, xe máy vẫn qua được.",
    createdAt: minutesAgo(480),
    authorName: "Hà",
    confirmCount: 3,
    disputeCount: 4,
  },
  {
    id: "r6",
    latitude: 10.7495,
    longitude: 106.65,
    address: "Hậu Giang, gần chợ Bình Tây, Quận 6, TP.HCM",
    waterLevelCm: 40,
    photoUrl:
      "https://quybds.world-bank.us/wp-content/uploads/2018/12/ngap-sai-gon-1.jpg",
    description: "Nước ngập nửa bánh xe, xe máy chết máy nhiều.",
    createdAt: minutesAgo(30),
    authorName: "Khang",
    confirmCount: 15,
    disputeCount: 0,
  },
  {
    id: "r7",
    latitude: 10.033,
    longitude: 105.772,
    address: "Nguyễn Văn Cừ, gần bến Ninh Kiều, Cần Thơ",
    waterLevelCm: 22,
    photoUrl:
      "https://nlt-group.com/wp-content/uploads/2023/10/duong-truong-dinh-thanh-pho-can-tho-ngap-lut.jpg",
    description: "Hôm qua ngập vừa, nay chỉ còn đọng nước.",
    createdAt: minutesAgo(1560),
    authorName: "Linh",
    confirmCount: 6,
    disputeCount: 1,
  },
];
