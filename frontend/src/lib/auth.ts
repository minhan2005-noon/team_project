import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins";
import { admin } from "better-auth/plugins/admin";
import { adminAc, userAc } from "better-auth/plugins/admin/access";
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
      // App iOS (Expo): deep link floodmap:// luôn cho phép; exp://** chỉ ở dev.
      "floodmap://",
      ...(process.env.NODE_ENV === "development" ? ["exp://**"] : []),
    ].filter((v): v is string => Boolean(v)),
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins,
  // Đăng ký mở đã đóng: không ai tự tạo tài khoản được nữa, chỉ quản trị
  // viên tạo tài khoản mới từ trang /admin (plugin admin bên dưới).
  // Tài khoản đã có vẫn đăng nhập bình thường.
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
    maxPasswordLength: 128,
  },
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
  },
  plugins: [
    // Plugin quản trị: tạo tài khoản + gán quyền, chỉ tài khoản ADMIN mới
    // gọi được (plugin tự kiểm tra quyền phía server). Vai trò dùng đúng
    // 2 giá trị của app (ADMIN/MEMBER) nên khai roles tường minh — tra cứu
    // quyền của plugin phân biệt chữ hoa/thường, role mặc định "admin"
    // viết thường sẽ không khớp với "ADMIN" của app. Trường role do
    // plugin này quản lý (thay cho additionalFields role trước đây);
    // cột banned/banReason/banExpires/impersonatedBy xem migration
    // frontend/prisma/migrations/public_reports_admin.sql.
    admin({
      defaultRole: "MEMBER",
      adminRoles: ["ADMIN"],
      roles: { ADMIN: adminAc, MEMBER: userAc },
    }),
    // Plugin Expo: cho phép app iOS đăng nhập qua scheme floodmap://.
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
