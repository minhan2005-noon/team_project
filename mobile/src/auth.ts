import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

// Mặc định trỏ về bản web đang chạy (production). Khi chạy local thì đặt
// EXPO_PUBLIC_API_URL trong file .env thành origin của frontend đang chạy.
export const baseURL = (process.env.EXPO_PUBLIC_API_URL || "https://teamproject-sand.vercel.app").replace(/\/$/, "");

export const authClient = createAuthClient({
  baseURL,
  plugins: [expoClient({ scheme: "floodmap", storagePrefix: "floodmap", storage: SecureStore })],
});
