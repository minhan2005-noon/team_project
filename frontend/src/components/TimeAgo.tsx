"use client";

import { useEffect, useState } from "react";
import { timeAgo } from "@/lib/flood";

/* Hien "X phut truoc" — chi render sau khi mount o client. Gia tri phu thuoc
   Date.now() nen server render 1 kieu, client render 1 kieu, React bao loi
   hydration (VD: server "43 phut truoc", client "20 phut truoc" vi du lieu
   mau tinh createdAt bang Date.now() luc tai trang). Truoc khi mount thi
   khong hien gi, sau mount moi hien, khong lech khung. */
export default function TimeAgo({
  date,
  prefix = "",
  suffix = "",
}: {
  date: string;
  prefix?: string;
  suffix?: string;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  return (
    <>
      {prefix}
      {timeAgo(date)}
      {suffix}
    </>
  );
}
