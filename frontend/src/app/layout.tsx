import type { Metadata } from "next";
import "leaflet/dist/leaflet.css";
import "./globals.css";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import UiMotion from "@/components/UiMotion";

export const metadata: Metadata = {
  title: "Bản đồ điểm ngập — Quận 6",
  description:
    "Người đi đường báo điểm ngập kèm ảnh và mức nước ước lượng, bản đồ hiển thị theo thời gian, điểm cũ tự mờ dần.",
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { url: "/icon.png", sizes: "512x512", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        <ServiceWorkerRegister />
        <UiMotion />
        {children}
      </body>
    </html>
  );
}
