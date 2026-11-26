import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";
import { contentSecurityPolicy } from "@/lib/contentSecurityPolicy";

// Chuyển hướng sớm khi chưa đăng nhập; API kiểm tra phiên qua Better Auth.
export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development");
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const pathname = request.nextUrl.pathname;
  const publicPage = ["/login", "/register", "/forgot-password", "/gioi-thieu"].includes(pathname);
  const sessionCookie = getSessionCookie(request);
  const response = !publicPage && !sessionCookie
    ? NextResponse.redirect(new URL("/login", request.url))
    : NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!api|_next|favicon.ico).*)"],
};
