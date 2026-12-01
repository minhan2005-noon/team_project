import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins";
import { expo } from "@better-auth/expo";
import { prisma } from "./prisma";
import { sendOTPEmail } from "./email";

/* Cấu hình Better Auth cho đồ án nhóm.
   - Hỗ trợ đồng thời chạy local Docker (localhost:3100 / 127.0.0.1:3100),
     dev local (:3000) và Vercel production/preview (BETTER_AUTH_URL, VERCEL_URL). */

const baseAuthUrl = new URL(process.env.BETTER_AUTH_URL || "http://localhost:3100");
const altHost = baseAuthUrl.hostname === "localhost" ? "127.0.0.1" : baseAuthUrl.hostname === "127.0.0.1" ? "localhost" : null;
const altOrigin = altHost ? `${baseAuthUrl.protocol}//${altHost}${baseAuthUrl.port ? ":" + baseAuthUrl.port : ""}` : null;

const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : null,
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null,
];

const trustedOrigins = Array.from(
  new Set(
    [
      baseAuthUrl.origin,
      altOrigin,
      ...vercelOrigins,
      "http://localhost:3100",
      "http://127.0.0.1:3100",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "floodmap://",
      ...(process.env.NODE_ENV === "development" ? ["exp://**"] : []),
    ].filter((v): v is string => Boolean(v)),
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins,
  // Vai trò người dùng (M2): MEMBER mặc định, ADMIN quản trị. Khai báo ở đây để
  // Better Auth đưa role vào phiên đăng nhập; input: false để không ai tự nâng
  // quyền lúc đăng ký — chỉ đổi được bằng SQL trực tiếp trên bảng user.
  user: {
    additionalFields: {
      role: { type: "string", defaultValue: "MEMBER", input: false },
    },
  },
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
  },
  plugins: [
    expo(),
    emailOTP({
      otpLength: 6,
      expiresIn: 300, // 5 phút
      allowedAttempts: 3,
      async sendVerificationOTP({ email, otp, type }) {
        if (type === "forget-password") {
          await sendOTPEmail(email, otp);
        }
      },
    }),
  ],
});
