import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";
import { adminAc, userAc } from "better-auth/plugins/admin/access";

/* Client Better Auth dùng trong các trang (client component).
   emailOTPClient thêm nhóm hàm authClient.emailOtp: requestPasswordReset,
   checkVerificationOtp, resetPassword.
   adminClient thêm nhóm hàm authClient.admin: createUser, setRole,
   listUsers... Chỉ tài khoản quản trị mới gọi được (server kiểm tra).
   roles khai đúng 2 giá trị của app (ADMIN/MEMBER): adminClient() không
   tham số mặc định kiểu role là "user" | "admin", lệch với cấu hình phía
   server (auth.ts) nên createUser báo lỗi kiểu TS2322. */
export const authClient = createAuthClient({
  plugins: [adminClient({ roles: { ADMIN: adminAc, MEMBER: userAc } }), emailOTPClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
