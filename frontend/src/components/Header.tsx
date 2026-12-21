"use client";

import Link from "next/link";
import DropMascot from "./DropMascot";

interface HeaderProps {
  user: { name: string; email: string } | null;
  isAdmin?: boolean;
}

/* Thanh header noi dang kinh (05/12/2026, theo mau thiet ke): khong con
   la thanh full-width — la 1 the kinh bo tron 24px noi tren nen trang.
   Trai: linh vat giot nuoc (vanh hao quang) + ten + dong phu. Phai:
   loi chao dung ten that cua nguoi dang nhap (tu cuoi cua ho ten),
   link "Quan tri" (admin -> /admin, chua dang nhap -> /login) va chip
   ten (nen #E9F4F7, chu #328A7B dam). Khong con nut bao cao o header —
   nut bao cao chuyen xuong day sidebar + nut "Bao nhanh" tren ban do. */
export default function Header({ user, isAdmin }: HeaderProps) {
  const firstName = user?.name?.trim().split(/\s+/).pop() ?? "";
  return (
    <header className="glass ui-v2-topbar ui-v3-brand flex h-[76px] shrink-0 items-center gap-3 rounded-[24px] px-4">
      <DropMascot size={54} className="ui-v2-mascot" />
      <div className="min-w-0 leading-tight">
        <h1 className="truncate text-[23px] font-bold leading-none text-ink">Bản đồ ngập</h1>
        <p className="mt-1 truncate text-xs text-[#587286]">Cùng nhau tránh đường ngập</p>
      </div>
      <div className="ml-auto flex shrink-0 items-center gap-3">
        <span className="ui-v3-greeting hidden text-sm text-[#587286] md:block">
          {firstName ? `Chào ${firstName}, đi đường an toàn nhé.` : "Đi đường an toàn nhé."}
        </span>
        {isAdmin || !user ? (
          <Link
            href={isAdmin ? "/admin" : "/login"}
            className="ui-v3-admin-link text-sm font-semibold text-ink transition hover:text-brand-dark"
          >
            Quản trị
          </Link>
        ) : null}
        {firstName ? (
          <span className="flex h-[42px] min-w-[68px] items-center justify-center rounded-[15px] bg-[#E9F4F7] px-3 text-[15px] font-bold text-[#328A7B]">
            {firstName}
          </span>
        ) : null}
      </div>
    </header>
  );
}
