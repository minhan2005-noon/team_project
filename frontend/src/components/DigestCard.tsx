"use client";

import { useEffect, useState } from "react";
import { formatDigestDate, type Digest } from "@/lib/digest";

/* The "Ban tin ngap hom nay" (05/12/2026, muc 5/10 — muc cuoi):
   the o dau tab danh sach, tren ca du bao mua. Noi dung do server
   tao moi sang tu bao cao that + du bao mua Open-Meteo (tuyen
   /api/digest, toi da 1 lan/ngay); the chi doc va hien. Khong co
   bao cao thi van hien the voi du bao mua + dong "chua co bao cao
   ngap nao" — khong giau the di. */
export default function DigestCard() {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    fetch("/api/digest", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("bad status"))))
      .then((data: { digest?: Digest }) => {
        if (active && data.digest) setDigest(data.digest);
        else if (active) setError(true);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="border-b border-line bg-gradient-to-b from-sky-50 to-white px-4 py-3">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        <p className="mt-1 text-xs text-muted">Chưa tải được bản tin hôm nay.</p>
      </div>
    );
  }
  if (!digest) {
    return (
      <div className="border-b border-line bg-gradient-to-b from-sky-50 to-white px-4 py-3">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        <p className="mt-1 text-xs text-muted">Đang tải bản tin…</p>
      </div>
    );
  }
  return (
    <div className="border-b border-line bg-gradient-to-b from-sky-50 to-white px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        <p className="text-[11px] text-muted">{formatDigestDate(digest.date)}</p>
      </div>
      <p className="mt-1.5 text-sm leading-relaxed text-ink">{digest.summary}</p>
      <p className="mt-1.5 text-[11px] text-muted">
        Cập nhật lúc{" "}
        {new Date(digest.generatedAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}
        {" · "}
        {digest.ai
          ? "Tóm tắt bằng AI từ báo cáo thật và dự báo mưa."
          : "Tóm tắt từ báo cáo thật và dự báo mưa."}{" "}
        Cập nhật mỗi sáng.
      </p>
    </div>
  );
}
