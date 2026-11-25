"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type MouseEvent } from "react";
import { signUp } from "@/lib/auth-client";
import { useAuthTransition } from "@/components/AuthTransitionContext";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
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
    if (name.trim() === "") {
      setError("Nhập tên của bạn đã.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setError("Email chưa đúng định dạng.");
      return;
    }
    if (password.length < 8) {
      setError("Mật khẩu ít nhất 8 ký tự.");
      return;
    }
    setLoading(true);
    const res = await signUp.email({ email, password, name: name.trim() });
    setLoading(false);
    if (res.error) {
      setError("Email này đã có tài khoản rồi. Thử đăng nhập hoặc dùng email khác.");
      return;
    }
    // Đăng ký xong: thẻ bay vào cổng vũ trụ (0.55s) rồi mới sang bản đồ;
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
        <h1 className="title-gradient mt-3 text-xl font-extrabold">Đăng ký</h1>
        <p className="mt-1 text-sm text-muted">Tạo tài khoản để báo điểm ngập và xác minh báo cáo.</p>
      </div>
      <form onSubmit={submit} className="mt-5">
        <label className="block text-sm font-semibold">Tên hiển thị</label>
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="VD: Minh Ân"
          className="auth-input mt-1"
        />
        <label className="mt-4 block text-sm font-semibold">Email</label>
        <input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="ban@email.com"
          className="auth-input mt-1"
        />
        <label className="mt-4 block text-sm font-semibold">Mật khẩu</label>
        <input
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="Ít nhất 8 ký tự"
          className="auth-input mt-1"
        />
        {error ? <p className="mt-3 text-sm font-medium text-danger">{error}</p> : null}
        <button
          type="submit"
          disabled={loading}
          className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold disabled:opacity-60"
        >
          {loading ? "Đang tạo tài khoản…" : "Đăng ký"}
        </button>
      </form>
      <p className="mt-4 text-center text-sm text-muted">
        Đã có tài khoản?{" "}
        <Link href="/login" onClick={go("/login")} className="font-semibold text-brand">
          Đăng nhập
        </Link>
      </p>
    </div>
  );
}
