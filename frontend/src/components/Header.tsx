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
    <header className="header-neon flex h-14 shrink-0 items-center gap-2 border-b border-line bg-white px-2 sm:gap-3 sm:px-4">
      <span className="logo-glow hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand text-white min-[360px]:flex">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
          <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
        </svg>
      </span>
      <div className="whitespace-nowrap leading-tight">
        <h1 className="title-gradient text-sm font-extrabold tracking-tight sm:text-base">Bản đồ ngập</h1>
        <p className="hidden text-xs text-muted sm:block">Việt Nam - do người dân báo</p>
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
          className="btn-neon whitespace-nowrap rounded-full px-2.5 py-2 text-xs font-bold shadow sm:px-4 sm:text-sm"
        >
          <span className="sm:hidden">Báo ngập</span>
          <span className="hidden sm:inline">+ Báo điểm ngập</span>
        </button>
        {user ? (
          <>
            <span className="hidden text-sm font-medium text-ink lg:block">
              Xin chào, {user.name}
            </span>
            <Link
              href="/tai-khoan/phien"
              prefetch={false}
              aria-label="Phiên đăng nhập"
              className="whitespace-nowrap rounded-full border border-line px-2.5 py-2 text-xs font-semibold text-ink hover:bg-bg sm:px-3 sm:text-sm"
            >
              Phiên<span className="hidden md:inline"> đăng nhập</span>
            </Link>
            <button
              onClick={onLogout}
              className="whitespace-nowrap rounded-full border border-line px-2.5 py-2 text-xs font-semibold text-ink hover:bg-bg sm:px-4 sm:text-sm"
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
