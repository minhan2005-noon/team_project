import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Cho phép mở dev server từ điện thoại trong cùng mạng Wi-Fi (http://192.168.2.69:3000).
  allowedDevOrigins: ["192.168.2.69"],
};

export default nextConfig;
