import { auth } from "@/lib/auth";
import { toNextJsHandler } from "better-auth/next-js";

/* Mọi request auth (/api/auth/sign-in, /api/auth/sign-up, /api/auth/email-otp/*)
   đều đi qua route này, Better Auth tự xử lý. */

export const { GET, POST } = toNextJsHandler(auth);
