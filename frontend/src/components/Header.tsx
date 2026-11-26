"use client";

import Link from "next/link";

interface HeaderProps {
  user: { name: string; email: string } | null;
  onReport: () => void;
  onLogout: () => void;
  onIntro?: () => void;
}

export default function Header({ user, onReport, onLogout, onIntro }: HeaderProps) {
  return (
    <header className="header-neon flex h-14 shrink-0 items-center gap-3 border-b border-line bg-white px-4">
      <span className="logo-glow flex h-9 w-9 items-center justify-center rounded-xl bg-brand text-white">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
        </svg>
      </span>
      <div className="leading-tight">
        <h1 className="title-gradient text-base font-extrabold tracking-tight">Bản đồ ngập</h1>
        <p className="text-xs text-muted">Việt Nam - do người dân báo</p>
      </div>
      <div className="ml-auto flex items-center gap-2">
        {onIntro ? (
          <button
            type="button"
            onClick={onIntro}
            className="hidden rounded-full border border-line px-3 py-1.5 text-xs font-semibold text-muted hover:bg-bg hover:text-ink sm:inline-flex"
          >
            Giới thiệu
          </button>
        ) : null}
        <button
          onClick={onReport}
          className="btn-neon rounded-full px-4 py-2 text-sm font-bold shadow"
        >
          + Báo điểm ngập
        </button>
        {user ? (
          <>
            <span className="hidden text-sm font-medium text-ink sm:block">
              Xin chào, {user.name}
            </span>
            <button
              onClick={onLogout}
              className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
            >
              Đăng xuất
            </button>
          </>
        ) : (
          <Link
            href="/login"
            className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
          >
            Đăng nhập
          </Link>
        )}
      </div>
    </header>
  );
}
