import { createAuthClient } from "better-auth/react";
import { emailOTPClient } from "better-auth/client/plugins";

/* Client Better Auth dùng trong các trang (client component).
   emailOTPClient thêm nhóm hàm authClient.emailOtp: requestPasswordReset,
   checkVerificationOtp, resetPassword. */

export const authClient = createAuthClient({
  plugins: [emailOTPClient()],
});

export const { signIn, signUp, signOut, useSession } = authClient;
