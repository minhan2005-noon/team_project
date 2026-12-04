import { expoClient } from "@better-auth/expo/client";
import { createAuthClient } from "better-auth/react";
import * as SecureStore from "expo-secure-store";

export const baseURL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:3100").replace(/\/$/, "");

export const authClient = createAuthClient({
  baseURL,
  plugins: [expoClient({ scheme: "floodmap", storagePrefix: "floodmap", storage: SecureStore })],
});
