import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  const db = { user: [], session: [], account: [], verification: [] };
  return { prismaAdapter: () => memoryAdapter(db) };
});
vi.mock("./prisma", () => ({ prisma: {} }));

let auth: typeof import("./auth").auth;
beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "test-only-secret-at-least-32-characters-long";
  process.env.BETTER_AUTH_URL = "http://localhost:3100";
  auth = (await import("./auth")).auth;
  // Better Auth bỏ qua origin check mặc định trong NODE_ENV=test; bật lại
  // để kiểm tra cùng hành vi với môi trường triển khai.
  (await auth.$context).skipOriginCheck = false;
});

function signUp(email: string, headers: Record<string, string>) {
  return auth.handler(new Request("http://localhost:3100/api/auth/sign-up/email", {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ name: "Test", email, password: "password123" }),
  }));
}

describe("Better Auth cho web và Expo", () => {
  it("đăng ký từ app và đọc lại phiên bằng cookie", async () => {
    const response = await signUp("ios@example.com", { "expo-origin": "floodmap://" });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain("session_token=");
    const session = await auth.handler(new Request("http://localhost:3100/api/auth/get-session", {
      headers: { cookie: cookie!, "expo-origin": "floodmap://" },
    }));
    expect(session.status).toBe(200);
    expect((await session.json()).user.email).toBe("ios@example.com");
    const signOut = await auth.handler(new Request("http://localhost:3100/api/auth/sign-out", {
      method: "POST", headers: { cookie: cookie!, "expo-origin": "floodmap://" },
    }));
    expect(signOut.status).toBe(200);
  });

  it("giữ đăng ký web cùng origin và từ chối origin lạ", async () => {
    const web = await signUp("web@example.com", { origin: "http://localhost:3100" });
    expect(web.status).toBe(200);
    const response = await auth.handler(new Request("http://localhost:3100/api/auth/sign-out", {
      method: "POST", headers: { origin: "https://attacker.example", cookie: web.headers.get("set-cookie")! },
    }));
    expect(response.status).toBe(403);
  });
});
