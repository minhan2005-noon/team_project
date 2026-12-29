import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";

/* Phong thu sau (29/12/2026): gac cac tuyen chi danh cho quan tri
   vien (vi du proxy tile ket xe Vietmap, tinh phi theo luot goi).
   Chua dang nhap -> 401, tai khoan thuong -> 403, ADMIN -> null
   (cho di tiep). Kiem tra phia may chu, khong tin giao dien an nut. */
export async function requireAdmin(request: NextRequest): Promise<NextResponse | null> {
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  if (!session?.user) {
    return NextResponse.json({ error: "Vui lòng đăng nhập." }, { status: 401 });
  }
  const role = (session.user as { role?: unknown } | undefined)?.role;
  if (role !== "ADMIN") {
    return NextResponse.json({ error: "Chỉ quản trị viên mới dùng được phần này." }, { status: 403 });
  }
  return null;
}
