import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Chuyển hướng sớm khi chưa đăng nhập; API kiểm tra phiên qua Better Auth.
export function proxy(request: NextRequest) {
  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|favicon.ico|sw.js|manifest.json|icon.svg|login|register|forgot-password|gioi-thieu).*)"],
};
