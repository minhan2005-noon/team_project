import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins";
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

export const trustedAuthOrigins = Array.from(
  new Set(
    [
      baseAuthUrl.origin,
      altOrigin,
      ...vercelOrigins,
      "http://localhost:3100",
      "http://127.0.0.1:3100",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
    ].filter((v): v is string => Boolean(v)),
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql", transaction: true }),
  trustedOrigins: trustedAuthOrigins,
  // The account endpoint exposes device labels and IDs, never other session tokens.
  disabledPaths: ["/list-sessions"],
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
  },
  plugins: [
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
