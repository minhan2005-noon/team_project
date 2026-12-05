import { beforeAll, describe, expect, it, vi } from "vitest";
import { hashPassword } from "better-auth/crypto";

// DB dùng chung cho memory adapter, giữ bên ngoài mock để test seed được
// tài khoản trực tiếp (đăng ký công khai đã đóng nên không tạo qua API).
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
// Chặn gửi email thật: requestPasswordReset chạy gửi mail nền; test chỉ cần
// mã OTP được lưu trong DB, đọc trực tiếp từ bảng verification.
vi.mock("./email", () => ({ sendOTPEmail: vi.fn(async () => {}) }));

let auth: typeof import("./auth").auth;
beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "test-secret-for-vitest-only";
  process.env.BETTER_AUTH_URL = "http://localhost:3100";
  auth = (await import("./auth")).auth;
  (await auth.$context).skipOriginCheck = false;
});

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
    accountId: userId,
    password: await hashPassword("password123"),
    createdAt: now,
    updatedAt: now,
  });
}

function call(path: string, body: unknown) {
  return auth.handler(
    new Request(`http://localhost:3100/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "http://localhost:3100" },
      body: JSON.stringify(body),
    }),
  );
}

function readOtp(email: string): string {
  const record = seedDb.verification.find(
    (v) => v.identifier === `forget-password-otp-${email}`,
  );
  expect(record).toBeDefined();
  return String(record!.value).split(":")[0];
}

describe("Quên mật khẩu bằng OTP (emailOTP)", () => {
  it("đặt lại mật khẩu xong thì đăng nhập được bằng mật khẩu mới", async () => {
    await seedUser("quenmk@example.com");
    const requested = await call("email-otp/request-password-reset", { email: "quenmk@example.com" });
    expect(requested.status).toBe(200);
    const otp = readOtp("quenmk@example.com");
    expect(otp).toMatch(/^\d{6}$/);

    const checked = await call("email-otp/check-verification-otp", {
      email: "quenmk@example.com",
      otp,
      type: "forget-password",
    });
    expect(checked.status).toBe(200);

    const reset = await call("email-otp/reset-password", {
      email: "quenmk@example.com",
      otp,
      password: "newpassword123",
    });
    expect(reset.status).toBe(200);

    const loginNew = await call("sign-in/email", { email: "quenmk@example.com", password: "newpassword123" });
    expect(loginNew.status).toBe(200);
    const loginOld = await call("sign-in/email", { email: "quenmk@example.com", password: "password123" });
    expect(loginOld.status).toBe(401);
    expect((await loginOld.json()).code).toBe("INVALID_EMAIL_OR_PASSWORD");
  });

  it("server từ chối email còn dính khoảng trắng ở bước nhập mã và đặt lại mật khẩu", async () => {
    // Đây là hợp đồng phía server mà client phải tôn trọng: trang Quên mật
    // khẩu từng gửi email gốc (chưa cắt trắng) ở bước 2 và 3 nên luôn nhận
    // 400 INVALID_EMAIL dù mã đúng. Client sửa bằng normalizeEmailInput.
    await seedUser("trang@example.com");
    const requested = await call("email-otp/request-password-reset", { email: "trang@example.com" });
    expect(requested.status).toBe(200);
    const otp = readOtp("trang@example.com");

    const checked = await call("email-otp/check-verification-otp", {
      email: "trang@example.com ",
      otp,
      type: "forget-password",
    });
    expect(checked.status).toBe(400);
    expect((await checked.json()).code).toBe("INVALID_EMAIL");

    const reset = await call("email-otp/reset-password", {
      email: "trang@example.com ",
      otp,
      password: "newpassword123",
    });
    expect(reset.status).toBe(400);
    expect((await reset.json()).code).toBe("INVALID_EMAIL");

    // Mã vẫn còn hiệu lực: lỗi chỉ do khoảng trắng, email đã cắt trắng thì qua.
    const checkedClean = await call("email-otp/check-verification-otp", {
      email: "trang@example.com",
      otp,
      type: "forget-password",
    });
    expect(checkedClean.status).toBe(200);
  });
});
