import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "better-auth/crypto";

// DB dùng chung cho memory adapter, giữ bên ngoài mock để test seed được
// tài khoản trực tiếp: đăng ký công khai đã đóng (auth.ts: disableSignUp)
// nên không tạo tài khoản qua API được nữa.
const { seedDb } = vi.hoisted(() => {
  const seedDb: {
    user: Record<string, unknown>[];
    session: Record<string, unknown>[];
    account: Record<string, unknown>[];
    verification: Record<string, unknown>[];
  } = { user: [], session: [], account: [], verification: [] };
  return { seedDb };
});

vi.mock("better-auth/adapters/prisma", async () => {
  const { memoryAdapter } = await import("better-auth/adapters/memory");
  return { prismaAdapter: () => memoryAdapter(seedDb) };
});
vi.mock("./prisma", () => ({ prisma: {} }));

let auth: typeof import("./auth").auth;
beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "test-secret-for-vitest-only";
  process.env.BETTER_AUTH_URL = "http://localhost:3100";
  auth = (await import("./auth")).auth;
  // Better Auth bỏ qua origin check mặc định trong NODE_ENV=test; bật lại
  // để kiểm tra cùng hành vi với môi trường triển khai.
  (await auth.$context).skipOriginCheck = false;
});

/** Seed 1 tài khoản (user + account credential) vào DB test. Mật khẩu
 *  hash bằng đúng hàm của Better Auth nên đăng nhập kiểm chứng được
 *  như tài khoản thật do quản trị viên tạo từ trang /admin. */
async function seedUser(email: string) {
  const now = new Date();
  const userId = `user-${email}`;
  seedDb.user.push({
    id: userId,
    name: "Test",
    email,
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  });
  seedDb.account.push({
    id: `account-${email}`,
    userId,
    providerId: "credential",
    // Better Auth tra tài khoản credential theo accountId = id của user
    // (không phải email) — xem sign-in/email trong better-auth.
    accountId: userId,
    password: await hashPassword("password123"),
    createdAt: now,
    updatedAt: now,
  });
}

function signIn(email: string, headers: Record<string, string>) {
  return auth.handler(new Request("http://localhost:3100/api/auth/sign-in/email", {
    method: "POST", headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ email, password: "password123" }),
  }));
}

describe("Better Auth cho web và Expo", () => {
  it("đăng nhập từ app và đọc lại phiên bằng cookie", async () => {
    await seedUser("ios@example.com");
    const response = await signIn("ios@example.com", { "expo-origin": "floodmap://" });
    expect(response.status).toBe(200);
    const cookie = response.headers.get("set-cookie");
    expect(cookie).toContain("better-auth.session_token");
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

  it("giữ đăng nhập web cùng origin và từ chối origin lạ", async () => {
    await seedUser("web@example.com");
    const web = await signIn("web@example.com", { origin: "http://localhost:3100" });
    expect(web.status).toBe(200);
    const response = await auth.handler(new Request("http://localhost:3100/api/auth/sign-out", {
      method: "POST", headers: { origin: "https://attacker.example", cookie: web.headers.get("set-cookie")! },
    }));
    expect(response.status).toBe(403);
  });

  it("từ chối đăng ký mới vì đăng ký công khai đã đóng", async () => {
    const response = await auth.handler(new Request("http://localhost:3100/api/auth/sign-up/email", {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3100" },
      body: JSON.stringify({ name: "Test", email: "moi@example.com", password: "password123" }),
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).code).toBe("EMAIL_PASSWORD_SIGN_UP_DISABLED");
  });
});
