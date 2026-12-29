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
     dev local (:3000) và Vercel production/preview (BETTER_AUTH_URL, VERCEL_URL).
   - Origin localhost/127.0.0.1 và exp://** chỉ được tin khi chạy
     development; production chỉ tin origin thật (BETTER_AUTH_URL, các
     origin Vercel của chính project) và scheme floodmap:// của app iOS. */

const isDevelopment = process.env.NODE_ENV === "development";

const baseAuthUrl = new URL(process.env.BETTER_AUTH_URL || "http://localhost:3100");
const altHost = baseAuthUrl.hostname === "localhost" ? "127.0.0.1" : baseAuthUrl.hostname === "127.0.0.1" ? "localhost" : null;
const altOrigin = altHost ? `${baseAuthUrl.protocol}//${altHost}${baseAuthUrl.port ? ":" + baseAuthUrl.port : ""}` : null;

const vercelOrigins = [
  process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : null,
  process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : null,
  process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null,
];

// Origin chỉ dùng khi phát triển local: Docker (:3100), dev server (:3000)
// và Expo Go (exp://**). Production không tin các origin này, kể cả khi
// BETTER_AUTH_URL lỡ trỏ về localhost.
const devOrigins = isDevelopment
  ? [
      "http://localhost:3100",
      "http://127.0.0.1:3100",
      "http://localhost:3000",
      "http://127.0.0.1:3000",
      "exp://**",
    ]
  : [];

const trustedOrigins = Array.from(
  new Set(
    [
      baseAuthUrl.origin,
      altOrigin,
      ...vercelOrigins,
      ...devOrigins,
      // App iOS (Expo): deep link floodmap:// luôn cho phép.
      "floodmap://",
    ].filter(
      (v): v is string =>
        Boolean(v) &&
        (isDevelopment || !/^https?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(v as string)),
    ),
  ),
);

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  trustedOrigins,
  // Hạn phiên: 1 ngày thay cho mặc định 7 ngày của Better Auth, để phiên
  // quản trị quên đăng xuất trên máy dùng chung/máy trình bày tự hết hạn
  // trong vòng 1 ngày sau lần dùng cuối. Đang dùng thật thì phiên được gia
  // hạn tối đa mỗi giờ (updateAge) nên không bị văng giữa buổi demo.
  session: {
    expiresIn: 60 * 60 * 24, // 1 ngày
    updateAge: 60 * 60, // gia hạn tối đa mỗi 1 giờ khi đang dùng
  },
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
    // Phong thu sau (29/12/2026): duong nhay cam chat hon mac dinh
    // chung de chong do mat khau va spam email OTP. Gioi han tinh theo
    // IP; dang nhap sai vai lan van vao duoc, do tu dong thi bi chan.
    customRules: {
      "/sign-in/email": { window: 60, max: 10 },
      "/email-otp/request-password-reset": { window: 300, max: 3 },
      "/email-otp/check-verification-otp": { window: 60, max: 10 },
      "/email-otp/reset-password": { window: 60, max: 10 },
    },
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
      // Phòng thủ chiều sâu: OTP không bao giờ tự tạo tài khoản cho email
      // chưa đăng ký, khớp với disableSignUp của emailAndPassword ở trên.
      // OTP hiện chỉ gửi cho quên mật khẩu (xem sendVerificationOTP).
      disableSignUp: true,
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
