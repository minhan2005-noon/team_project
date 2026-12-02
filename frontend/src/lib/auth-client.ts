import { createAuthClient } from "better-auth/react";
import { adminClient, emailOTPClient } from "better-auth/client/plugins";

/* Client Better Auth dùng trong các trang (client component).
   emailOTPClient thêm nhóm hàm authClient.emailOtp: requestPasswordReset,
   checkVerificationOtp, resetPassword.
   adminClient thêm nhóm hàm authClient.admin: createUser, setRole,
   listUsers... — chỉ tài khoản quản trị mới gọi được (server kiểm tra). */

export const authClient = createAuthClient({
  plugins: [adminClient(), emailOTPClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
