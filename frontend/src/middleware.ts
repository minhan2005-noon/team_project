import { NextRequest, NextResponse } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

/* Chưa đăng nhập thì mở app phải ở trang đăng nhập, không cho vào bản đồ.
   Chỉ kiểm tra cookie session có tồn tại hay không (không gọi DB),
   nên cổng chặn vẫn chạy được cả khi DATABASE_URL còn là placeholder.
   Bảo vệ thật nằm ở Server Actions (requireUser) — đây chỉ là cổng chặn ở trang. */
export function middleware(request: NextRequest) {
  /* ĐƯỜNG TẠM — CHỈ XEM TRƯỚC Ở LOCAL: bỏ chặn để xem bản đồ khi chưa có
     database thật. Chỉ chạy khi dev server (NODE_ENV=development) VÀ
     .env có DEV_BYPASS_AUTH=true. Trên Vercel (production) không bao giờ
     chạy. KHI NÀO CÓ DATABASE_URL THẬT THÌ XÓA KHỐI NÀY + XÓA DÒNG
     DEV_BYPASS_AUTH TRONG .env. */
  if (
    process.env.NODE_ENV === "development" &&
    process.env.DEV_BYPASS_AUTH === "true"
  ) {
    return NextResponse.next();
  }
  const sessionCookie = getSessionCookie(request);
  if (!sessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!api|_next|favicon.ico|login|register|forgot-password).*)"],
};
