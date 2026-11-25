import type { SeedDataset } from "../../frontend/src/lib/validators/flood";

export const DEFAULT_SEED_REFERENCE_TIME = new Date("2026-11-25T04:00:00.000Z");

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

function offsetDate(referenceNow: Date, offsetMs: number): Date {
  return new Date(referenceNow.getTime() - offsetMs);
}

export function buildDistrict6SeedDataset(
  referenceNow: Date = new Date(),
): SeedDataset {
  return {
    users: [
      {
        id: "seed-user-an",
        name: "Nguyễn Văn An",
        email: "an.nguyen@example.com",
        emailVerified: true,
        role: "MEMBER",
        image: null,
      },
      {
        id: "seed-user-binh",
        name: "Trần Thị Bình",
        email: "binh.tran@example.com",
        emailVerified: true,
        role: "MEMBER",
        image: "https://example.com/avatars/binh-tran.png",
      },
      {
        id: "seed-user-chau",
        name: "Lê Minh Châu",
        email: "chau.le@example.com",
        emailVerified: false,
        role: "MEMBER",
        image: null,
      },
      {
        id: "seed-user-admin",
        name: "Quản Trị Quận 6",
        email: "admin.q6@example.com",
        emailVerified: true,
        role: "ADMIN",
        image: "https://example.com/avatars/admin-q6.png",
      },
    ],
    reports: [
      // Bucket < 1h (mới nhất, hiển thị đậm nhất)
      {
        id: "seed-report-01",
        userId: "seed-user-an",
        latitude: 10.7482,
        longitude: 106.6395,
        address: "Đường Hậu Giang (đoạn giao Minh Phụng, Phường 6, Quận 6)",
        waterLevelCm: 45,
        photoUrl: "https://example.com/flood/hau-giang-minh-phung.jpg",
        description:
          "Ngập sâu nửa bánh xe máy sau mưa lớn kết hợp triều cường, di chuyển chậm.",
        createdAt: offsetDate(referenceNow, 10 * MINUTE_MS),
      },
      {
        id: "seed-report-02",
        userId: "seed-user-binh",
        latitude: 10.7534,
        longitude: 106.6426,
        address: "Đường Minh Phụng (đoạn gần Hồng Bàng, Phường 9, Quận 6)",
        waterLevelCm: 38,
        photoUrl: "https://example.com/flood/minh-phung-hong-bang.jpg",
        description:
          "Nước ngập tràn lên lề đường, nhiều xe máy bị chết máy ở làn trong.",
        createdAt: offsetDate(referenceNow, 20 * MINUTE_MS),
      },
      {
        id: "seed-report-03",
        userId: "seed-user-chau",
        latitude: 10.7488,
        longitude: 106.6436,
        address: "Đường Phạm Đình Hổ (đoạn giao Hậu Giang, Phường 2, Quận 6)",
        waterLevelCm: 30,
        photoUrl: null,
        description:
          "Nước dâng ngập qua mắt cá chân, cống thoát nước chảy chậm.",
        createdAt: offsetDate(referenceNow, 35 * MINUTE_MS),
      },
      {
        id: "seed-report-04",
        userId: "seed-user-an",
        latitude: 10.7512,
        longitude: 106.6278,
        address:
          "Đường Kinh Dương Vương (gần Vòng xoay Phú Lâm, Phường 13, Quận 6)",
        waterLevelCm: 60,
        photoUrl: "https://example.com/flood/kinh-duong-vuong-phu-lam.jpg",
        description:
          "Điểm ngập nặng, nước ngập tới gần yên xe thấp và tràn vào nhà dân.",
        createdAt: offsetDate(referenceNow, 45 * MINUTE_MS),
      },
      // Bucket 1h - 24h
      {
        id: "seed-report-05",
        userId: "seed-user-binh",
        latitude: 10.7568,
        longitude: 106.6295,
        address:
          "Đường Tân Hòa Đông (đoạn gần Vòng xoay Phú Lâm, Phường 14, Quận 6)",
        waterLevelCm: 52,
        photoUrl: "https://example.com/flood/tan-hoa-dong.jpg",
        description:
          "Mặt đường trũng nước rút chậm, xe tải chạy qua tạo sóng lớn.",
        createdAt: offsetDate(referenceNow, 3 * HOUR_MS),
      },
      {
        id: "seed-report-06",
        userId: "seed-user-chau",
        latitude: 10.7465,
        longitude: 106.6432,
        address: "Đường Bình Tây (gần kênh Hàng Bàng, Phường 1, Quận 6)",
        waterLevelCm: 25,
        photoUrl: null,
        description: null,
        createdAt: offsetDate(referenceNow, 4 * HOUR_MS),
      },
      {
        id: "seed-report-07",
        userId: "seed-user-admin",
        latitude: 10.7548,
        longitude: 106.6352,
        address: "Đường Hồng Bàng (đoạn qua Phường 12, Quận 6)",
        waterLevelCm: 22,
        photoUrl: "https://example.com/flood/hong-bang-p12.jpg",
        description:
          "Ngập cục bộ ở làn xe hai bánh gần miệng cống, đang rút dần.",
        createdAt: offsetDate(referenceNow, 6 * HOUR_MS),
      },
      {
        id: "seed-report-08",
        userId: "seed-user-an",
        latitude: 10.7426,
        longitude: 106.6324,
        address:
          "Đường Nguyễn Văn Luông (đoạn gần cầu Hậu Giang, Phường 10, Quận 6)",
        waterLevelCm: 42,
        photoUrl: null,
        description:
          "Nước triều cường kết hợp mưa lớn làm ngập đoạn đường trước khu dân cư.",
        createdAt: offsetDate(referenceNow, 12 * HOUR_MS),
      },
      {
        id: "seed-report-09",
        userId: "seed-user-binh",
        latitude: 10.7462,
        longitude: 106.6298,
        address:
          "Đường Hậu Giang (đoạn gần cầu Hậu Giang - Lý Chiêu Hoàng, Phường 11, Quận 6)",
        waterLevelCm: 55,
        photoUrl: "https://example.com/flood/hau-giang-cau.jpg",
        description:
          "Ngập sâu kéo dài khoảng 200m, khuyến cáo đi vòng hướng An Dương Vương.",
        createdAt: offsetDate(referenceNow, 18 * HOUR_MS),
      },
      // Bucket > 24h (điểm cũ mờ hẳn)
      {
        id: "seed-report-10",
        userId: "seed-user-chau",
        latitude: 10.7405,
        longitude: 106.6256,
        address:
          "Đường An Dương Vương (đoạn gần Công viên Phú Lâm, Phường 10, Quận 6)",
        waterLevelCm: 28,
        photoUrl: null,
        description:
          "Ngập nhẹ ven đường vào giờ cao điểm chiều qua, hiện nước đang giảm.",
        createdAt: offsetDate(referenceNow, 30 * HOUR_MS),
      },
      {
        id: "seed-report-11",
        userId: "seed-user-admin",
        latitude: 10.7392,
        longitude: 106.6368,
        address: "Đường Lò Gốm (đoạn gần kênh Lò Gốm, Phường 8, Quận 6)",
        waterLevelCm: 18,
        photoUrl: "https://example.com/flood/lo-gom.jpg",
        description: null,
        createdAt: offsetDate(referenceNow, 36 * HOUR_MS),
      },
      {
        id: "seed-report-12",
        userId: "seed-user-an",
        latitude: 10.7582,
        longitude: 106.6414,
        address: "Đường Minh Phụng (đoạn gần chợ Cây Gõ, Phường 9, Quận 6)",
        waterLevelCm: 15,
        photoUrl: null,
        description:
          "Đọng nước cục bộ sau trận mưa tối hôm trước, giao thông đã thông thoáng.",
        createdAt: offsetDate(referenceNow, 48 * HOUR_MS),
      },
    ],
    verifications: [
      {
        id: "seed-verif-01",
        reportId: "seed-report-01",
        userId: "seed-user-binh",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 8 * MINUTE_MS),
      },
      {
        id: "seed-verif-02",
        reportId: "seed-report-01",
        userId: "seed-user-chau",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 5 * MINUTE_MS),
      },
      {
        id: "seed-verif-03",
        reportId: "seed-report-02",
        userId: "seed-user-an",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 15 * MINUTE_MS),
      },
      {
        id: "seed-verif-04",
        reportId: "seed-report-02",
        userId: "seed-user-admin",
        verdict: "FALSE",
        createdAt: offsetDate(referenceNow, 12 * MINUTE_MS),
      },
      {
        id: "seed-verif-05",
        reportId: "seed-report-03",
        userId: "seed-user-an",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 25 * MINUTE_MS),
      },
      {
        id: "seed-verif-06",
        reportId: "seed-report-04",
        userId: "seed-user-admin",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 30 * MINUTE_MS),
      },
      {
        id: "seed-verif-07",
        reportId: "seed-report-05",
        userId: "seed-user-chau",
        verdict: "FALSE",
        createdAt: offsetDate(referenceNow, 2 * HOUR_MS),
      },
      {
        id: "seed-verif-08",
        reportId: "seed-report-07",
        userId: "seed-user-an",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 5 * HOUR_MS),
      },
      {
        id: "seed-verif-09",
        reportId: "seed-report-09",
        userId: "seed-user-an",
        verdict: "TRUE",
        createdAt: offsetDate(referenceNow, 16 * HOUR_MS),
      },
      {
        id: "seed-verif-10",
        reportId: "seed-report-12",
        userId: "seed-user-binh",
        verdict: "FALSE",
        createdAt: offsetDate(referenceNow, 40 * HOUR_MS),
      },
    ],
  };
}

export const district6SeedDataset: SeedDataset = buildDistrict6SeedDataset(
  DEFAULT_SEED_REFERENCE_TIME,
);
