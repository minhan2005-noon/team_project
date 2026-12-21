"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type MouseEvent } from "react";
import { authClient, signIn } from "@/lib/auth-client";
import { normalizeEmailInput } from "@/lib/auth-email";
import { useAuthTransition } from "@/components/AuthTransitionContext";
import AuthWelcomePanel from "@/components/AuthWelcomePanel";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { leaving, busy, setLeaving, setExiting } = useAuthTransition();

  // Bấm chuyển trang: thẻ thu nhỏ + mờ dần (0.5s), màn sáng lên;
  // 700ms sau mới chuyển trang thật, thẻ mới hiện dần ra.
  // busy chặn bấm liên tiếp trong lúc chuỗi chuyển trang đang chạy (không chồng hiệu ứng).
  function go(href: string) {
    return (e: MouseEvent) => {
      e.preventDefault();
      if (busy) return;
      setLeaving(true);
      window.setTimeout(() => router.push(href), 700);
    };
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError("");
    const cleanEmail = normalizeEmailInput(email);
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Email chưa đúng định dạng.");
      return;
    }
    if (password.length < 8) {
      setError("Mật khẩu ít nhất 8 ký tự.");
      return;
    }
    setLoading(true);
    let res;
    try {
      res = await signIn.email({ email: cleanEmail, password });
    } catch {
      setLoading(false);
      setError("Không kết nối được, vui lòng thử lại sau.");
      return;
    }
    setLoading(false);
    if (res.error) {
      if (res.error.status >= 500) {
        setError("Máy chủ đăng nhập tạm thời chưa sẵn sàng. Vui lòng thử lại sau.");
      } else if (res.error.status === 429 || res.error.code === "TOO_MANY_REQUESTS") {
        setError("Bạn thử đăng nhập quá nhanh. Vui lòng đợi vài giây rồi thử lại.");
      } else if (res.error.status === 403 || res.error.code === "INVALID_ORIGIN") {
        setError("Đăng nhập từ trang này chưa được cho phép, vui lòng thử lại sau.");
      } else {
        setError("Email hoặc mật khẩu chưa đúng. Kiểm tra lại rồi thử lại.");
      }
      return;
    }
    // Đăng nhập xong: thẻ bay lên + mờ đi (0.55s) rồi mới chuyển trang;
    // cờ justLoggedIn để bản đồ mở ra từ lớp phủ sáng thay vì cắt đột ngột.
    // Quản trị viên về trang quản trị, thành viên về bản đồ.
    setExiting(true);
    try {
      window.sessionStorage.setItem("justLoggedIn", "1");
    } catch {
      /* bỏ qua nếu không ghi được */
    }
    let dest = "/";
    try {
      const sess = await authClient.getSession();
      if ((sess.data?.user as { role?: unknown } | undefined)?.role === "ADMIN") dest = "/admin";
    } catch {
      /* không đọc được phiên thì về bản đồ */
    }
    window.setTimeout(() => {
      router.push(dest);
      router.refresh();
    }, 550);
  }

  return (
    <>
      {/* Về bản đồ công khai — nằm ngoài thẻ đăng nhập, cố định góc trái trên cùng
          nên thấy ngay không cần cuộn, cả trên điện thoại (panel chào mừng ẩn ở đó). */}
      <Link
        href="/"
        onClick={go("/")}
        className="ui-v3-auth-back fixed left-4 top-4 z-20 inline-flex items-center gap-2 rounded-full border border-line bg-white/85 px-4 py-2.5 text-sm font-semibold text-ink shadow-sm backdrop-blur-md transition hover:bg-white"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M19 12H5" />
          <path d="m12 19-7-7 7-7" />
        </svg>
        Quay lại bản đồ
      </Link>
      <div
        className={`${leaving ? "auth-card-leaving" : "auth-card-entering"} auth-card ui-v3-auth-card relative w-full max-w-3xl overflow-hidden rounded-3xl`}
      >
        <div className="grid sm:grid-cols-[1fr_1.15fr]">
        <AuthWelcomePanel showIntro={false} />
        <div className="ui-v3-auth-form p-6 sm:p-8">
          <div className="flex flex-col items-center text-center">
            <span className="logo-glow flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-sky-400 to-sky-600 text-white">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
              </svg>
            </span>
            <h1 className="title-gradient mt-3 text-xl font-extrabold">Đăng nhập</h1>
            <p className="mt-1 text-sm text-muted">Dành cho quản trị viên và thành viên nhóm. Người dân xem bản đồ và báo ngập.</p>
          </div>
          <form onSubmit={submit} className="mt-5">
            <label htmlFor="login-email" className="block text-sm font-semibold">Email</label>
            <div className="auth-field relative mt-1">
              <span className="auth-field-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="2" y="4" width="20" height="16" rx="2" />
                  <path d="M22 7l-10 6L2 7" />
                </svg>
              </span>
              <input
                id="login-email"
                name="email"
                autoComplete="email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="ban@email.com"
                className="auth-input auth-input-icon"
              />
            </div>
            <label htmlFor="login-password" className="mt-4 block text-sm font-semibold">Mật khẩu</label>
            <div className="auth-field relative mt-1">
              <span className="auth-field-icon" aria-hidden="true">
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
              </span>
              <input
                id="login-password"
                name="password"
                autoComplete="current-password"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Ít nhất 8 ký tự"
                className="auth-input auth-input-icon"
              />
            </div>
            {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
            <button
              type="submit"
              disabled={loading}
              className="btn-neon btn-sheen mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
            >
              {loading ? "Đang đăng nhập…" : "Đăng nhập"}
            </button>
          </form>
          <p className="mt-4 text-center text-sm">
            <Link href="/forgot-password" onClick={go("/forgot-password")} className="font-semibold text-brand">
              Quên mật khẩu?
            </Link>
          </p>
          <p className="mt-2 text-center text-xs text-muted">
            Tài khoản do quản trị viên cấp. Cần tài khoản mới? Liên hệ quản trị viên.
          </p>
        </div>
      </div>
      </div>
    </>
  );
}

