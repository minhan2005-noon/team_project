import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { emailOTP } from "better-auth/plugins";
import { prisma } from "./prisma";
import { sendOTPEmail } from "./email";

/* Cấu hình Better Auth cho đồ án nhóm.
   - Đăng nhập / đăng ký bằng email + mật khẩu (mật khẩu hash trước khi lưu).
   - Quên mật khẩu dùng plugin emailOTP có sẵn: mã 6 số, hết hạn sau 5 phút,
     nhập sai 3 lần thì mã vô hiệu. Không cần tự làm bảng OTP riêng — mã lưu
     trong bảng verification của Better Auth.
   - Secret đọc từ BETTER_AUTH_SECRET, URL đọc từ BETTER_AUTH_URL trong .env. */

export const auth = betterAuth({
  database: prismaAdapter(prisma, { provider: "postgresql" }),
  emailAndPassword: {
    enabled: true,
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
