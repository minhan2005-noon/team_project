"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type MouseEvent } from "react";
import { signIn } from "@/lib/auth-client";
import { useAuthTransition } from "@/components/AuthTransitionContext";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const { leaving, busy, setLeaving, setExiting } = useAuthTransition();

  // Bấm chuyển trang: lồng đèn thu thẻ lại (0.7s, có lực cản), mọi thứ tối đi;
  // 700ms sau (lúc tối nhất) mới chuyển trang thật, lồng đèn nhả thẻ mới ra.
  // busy chặn bấm liên tiếp trong lúc chuỗi ultimate đang chạy (không chồng hiệu ứng).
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
    const cleanEmail = email.trim();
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
      setError("Không kết nối được máy chủ đăng nhập. Hãy kiểm tra http://localhost:3100.");
      return;
    }
    setLoading(false);
    if (res.error) {
      if (res.error.status >= 500) {
        const isDev3000 = typeof window !== "undefined" && window.location.hostname === "localhost" && window.location.port === "3000";
        setError(
          isDev3000
            ? "Cổng 3000 đang thiếu cấu hình DB thật. Hãy chuyển sang http://localhost:3100 của Docker."
            : "Máy chủ đăng nhập tạm thời chưa kết nối được cơ sở dữ liệu.",
        );
      } else if (res.error.status === 429 || res.error.code === "TOO_MANY_REQUESTS") {
        setError("Bạn thử đăng nhập quá nhanh. Vui lòng đợi vài giây rồi thử lại.");
      } else if (res.error.status === 403 || res.error.code === "INVALID_ORIGIN") {
        setError("Nguồn truy cập chưa hợp lệ (kiểm tra BETTER_AUTH_URL).");
      } else {
        setError("Email hoặc mật khẩu chưa đúng. Kiểm tra lại rồi thử lại.");
      }
      return;
    }
    // Đăng nhập xong: thẻ bay vào cổng vũ trụ (0.55s) rồi mới sang bản đồ;
    // cờ justLoggedIn để bản đồ mở ra từ vũ trụ thay vì cắt đột ngột.
    setExiting(true);
    try {
      window.sessionStorage.setItem("justLoggedIn", "1");
    } catch {
      /* bỏ qua nếu không ghi được */
    }
    window.setTimeout(() => {
      router.push("/");
      router.refresh();
    }, 550);
  }

  return (
    <div
      className={`${leaving ? "auth-card-leaving" : "auth-card-entering"} auth-card relative w-full max-w-sm rounded-3xl p-6`}
    >
      <div className="flex flex-col items-center text-center">
        <span className="logo-glow flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-violet-500 text-white">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
          </svg>
        </span>
        <h1 className="title-gradient mt-3 text-xl font-extrabold">Đăng nhập</h1>
        <p className="mt-1 text-sm text-muted">Vào để báo điểm ngập và xác minh báo cáo.</p>
      </div>
      <form onSubmit={submit} className="mt-5">
        <label htmlFor="login-email" className="block text-sm font-semibold">Email</label>
        <input
          id="login-email"
          name="email"
          autoComplete="email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ban@email.com"
          className="auth-input mt-1"
        />
        <label htmlFor="login-password" className="mt-4 block text-sm font-semibold">Mật khẩu</label>
        <input
          id="login-password"
          name="password"
          autoComplete="current-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Ít nhất 8 ký tự"
          className="auth-input mt-1"
        />
        {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
        >
          {loading ? "Đang đăng nhập…" : "Đăng nhập"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm">
        <Link href="/forgot-password" onClick={go("/forgot-password")} className="font-semibold text-brand">
          Quên mật khẩu?
        </Link>
      </p>
      <p className="mt-2 text-center text-sm text-muted">
        Chưa có tài khoản?{" "}
        <Link href="/register" onClick={go("/register")} className="font-semibold text-brand">
          Đăng ký
        </Link>
      </p>
    </div>
  );
}
