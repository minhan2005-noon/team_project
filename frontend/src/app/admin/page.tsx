import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import AdminPanel from "@/components/AdminPanel";

export const metadata = {
  title: "Quản trị — Bản đồ điểm ngập",
};

/* Trang quản trị: chỉ tài khoản ADMIN mới vào được.
   Chưa đăng nhập thì về trang đăng nhập; tài khoản thường thì về bản đồ. */
export default async function AdminPage() {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session?.user) redirect("/login");
  const role = (session.user as { role?: unknown } | undefined)?.role;
  if (role !== "ADMIN") redirect("/");
  return <AdminPanel userName={session.user.name} />;
}
