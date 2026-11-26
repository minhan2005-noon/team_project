import { headers } from "next/headers";
import Link from "next/link";
import { redirect } from "next/navigation";
import AccountSessions from "@/components/AccountSessions";
import { auth } from "@/lib/auth";

export default async function AccountSessionsPage() {
  const session = await auth.api.getSession({
    headers: await headers(),
    query: { disableCookieCache: true },
  });
  if (!session) redirect("/login");

  return (
    <main className="map-dark map-dark-bg min-h-screen px-4 py-8 text-ink sm:px-6 sm:py-12">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm font-semibold text-cyan-300 hover:underline">
          ← Về bản đồ
        </Link>
        <h1 className="mt-5 text-2xl font-extrabold">Phiên đăng nhập</h1>
        <p className="mt-1 break-all text-sm text-muted">{session.user.email}</p>
        <AccountSessions />
      </div>
    </main>
  );
}
