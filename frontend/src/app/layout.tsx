import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Bản đồ điểm ngập — Quận 6",
  description:
    "Người đi đường báo điểm ngập kèm ảnh và mức nước ước lượng, bản đồ hiển thị theo thời gian, điểm cũ tự mờ dần.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>{children}</body>
    </html>
  );
}
