"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type MouseEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useAuthTransition } from "@/components/AuthTransitionContext";

/* Quên mật khẩu bằng mã OTP (plugin emailOTP của Better Auth).
   Bước 1: nhập email -> gửi mã 6 số. Bước 2: nhập mã -> kiểm tra mã.
   Bước 3: nhập mật khẩu mới -> đổi xong, về trang đăng nhập.
   Mã hết hạn sau 5 phút, nhập sai 3 lần thì mã vô hiệu (phải gửi mã mới). */

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const { leaving, busy, setLeaving } = useAuthTransition();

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

  async function sendCode(e: FormEvent) {
    e.preventDefault();
    setError("");
    const cleanEmail = email.trim();
    if (!/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      setError("Email chưa đúng định dạng.");
      return;
    }
    setLoading(true);
    let res;
    try {
      res = await authClient.emailOtp.requestPasswordReset({ email: cleanEmail });
    } catch {
      setLoading(false);
      setError("Không kết nối được máy chủ gửi mã.");
      return;
    }
    setLoading(false);
    if (res?.error) {
      if (res.error.status === 429) {
        setError("Bạn yêu cầu gửi mã quá nhanh. Vui lòng đợi ít giây rồi thử lại.");
        return;
      }
      if (res.error.status >= 500) {
        setError("Máy chủ gửi email (SMTP/DB) chưa sẵn sàng. Kiểm tra cấu hình SMTP và DATABASE_URL.");
        return;
      }
    }
    // Không tiết lộ email có tồn tại hay không (chống dò email).
    setNotice("Nếu email này đã đăng ký, mã xác minh đã được gửi. Mã hết hạn sau 5 phút.");
    setStep(2);
  }

  async function verifyCode(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (otp.trim().length !== 6) {
      setError("Mã xác minh có 6 số.");
      return;
    }
    setLoading(true);
    const res = await authClient.emailOtp.checkVerificationOtp({ email, otp: otp.trim(), type: "forget-password" });
    setLoading(false);
    if (res.error) {
      setError("Mã chưa đúng hoặc đã hết hạn. Kiểm tra lại hoặc bấm gửi lại mã.");
      return;
    }
    setNotice("");
    setStep(3);
  }

  async function resetPass(e: FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < 8) {
      setError("Mật khẩu mới ít nhất 8 ký tự.");
      return;
    }
    if (password !== confirm) {
      setError("Hai mật khẩu chưa khớp.");
      return;
    }
    setLoading(true);
    const res = await authClient.emailOtp.resetPassword({
      email,
      otp: otp.trim(),
      password,
    });
    setLoading(false);
    if (res.error) {
      setError("Mã đã hết hạn hoặc không còn dùng được. Quay lại bước 1 để gửi mã mới.");
      return;
    }
    setStep(4);
  }

  async function resend() {
    setError("");
    await authClient.emailOtp.requestPasswordReset({ email });
    setNotice("Đã gửi lại mã mới. Mã cũ không còn dùng được.");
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
        <h1 className="title-gradient mt-3 text-xl font-extrabold">Quên mật khẩu</h1>
        <p className="mt-1 text-sm text-muted">
          {step === 1 && "Nhập email đã đăng ký để nhận mã xác minh."}
          {step === 2 && "Nhập mã 6 số vừa được gửi về email của bạn."}
          {step === 3 && "Đặt mật khẩu mới cho tài khoản của bạn."}
          {step === 4 && "Đổi mật khẩu xong rồi."}
        </p>
      </div>
      <p className="mt-4 flex gap-1 text-xs font-semibold">
        {[1, 2, 3].map((n) => (
          <span
            key={n}
            className={`auth-step-pill flex-1 rounded-full py-1 text-center ${
              step >= n
                ? "auth-step-done bg-gradient-to-r from-cyan-500 to-violet-500 text-white"
                : "bg-slate-100 text-muted"
            } ${step === n ? "auth-step-current" : ""}`}
          >
            Bước {n}
          </span>
        ))}
      </p>

      {step === 1 ? (
        <form onSubmit={sendCode} className="mt-5">
          <label htmlFor="forgot-password-email" className="block text-sm font-semibold">Email</label>
        <input
          id="forgot-password-email"
          name="email"
          autoComplete="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="ban@email.com"
            className="auth-input mt-1"
          />
          {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
          >
            {loading ? "Đang gửi mã…" : "Gửi mã xác minh"}
          </button>
        </form>
      ) : null}

      {step === 2 ? (
        <form onSubmit={verifyCode} className="mt-5">
          <label htmlFor="forgot-password-otp" className="block text-sm font-semibold">Mã xác minh (6 số)</label>
        <input
          id="forgot-password-otp"
          name="otp"
          autoComplete="one-time-code"
            value={otp}
            onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="123456"
            inputMode="numeric"
            className="auth-input mt-1 text-center text-lg font-bold tracking-[0.5em]"
          />
          {notice ? (
            <p className="mt-3 rounded-lg bg-brand-light p-3 text-sm text-brand-dark">{notice}</p>
          ) : null}
          {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
          >
            {loading ? "Đang kiểm tra…" : "Xác minh mã"}
          </button>
          <button
            type="button"
            onClick={resend}
            className="mt-3 w-full text-sm font-semibold text-brand"
          >
            Gửi lại mã
          </button>
        </form>
      ) : null}

      {step === 3 ? (
        <form onSubmit={resetPass} className="mt-5">
          <label htmlFor="forgot-password-password" className="block text-sm font-semibold">Mật khẩu mới</label>
        <input
          id="forgot-password-password"
          name="password"
          autoComplete="new-password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Ít nhất 8 ký tự"
            className="auth-input mt-1"
          />
          <label htmlFor="forgot-password-confirm" className="mt-4 block text-sm font-semibold">Nhập lại mật khẩu mới</label>
        <input
          id="forgot-password-confirm"
          name="confirm"
          autoComplete="new-password"
            type="password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            placeholder="Nhập lại mật khẩu mới"
            className="auth-input mt-1"
          />
          {error ? <p role="alert" className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
          <button
            type="submit"
            disabled={loading}
            className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
          >
            {loading ? "Đang đổi mật khẩu…" : "Đổi mật khẩu"}
          </button>
        </form>
      ) : null}

      {step === 4 ? (
        <div className="mt-5 text-center">
          <p className="rounded-lg bg-emerald-50 p-3 text-sm font-medium text-emerald-700">
            Mật khẩu mới đã được lưu. Đăng nhập lại bằng mật khẩu mới nhé.
          </p>
          <Link
            href="/login"
            onClick={go("/login")}
            className="btn-neon mt-4 inline-block w-full rounded-xl py-3 text-sm font-bold"
          >
            Về trang đăng nhập
          </Link>
        </div>
      ) : null}

      {step !== 4 ? (
        <p className="mt-4 text-center text-sm">
          <Link href="/login" onClick={go("/login")} className="font-medium text-muted hover:text-ink">
            ← Về trang đăng nhập
          </Link>
        </p>
      ) : null}
    </div>
  );
}
