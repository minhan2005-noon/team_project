"use client";

import { useEffect, useState } from "react";
import { formatDigestDate, type Digest } from "@/lib/digest";

/* The "Ban tin ngap hom nay" (05/12/2026, muc 5/10 — muc cuoi):
   the o dau tab danh sach, tren ca du bao mua. Noi dung do server
   tao moi sang tu bao cao that + du bao mua Open-Meteo (tuyen
   /api/digest, toi da 1 lan/ngay); the chi doc va hien. Khong co
   bao cao thi van hien the voi du bao mua + dong "chua co bao cao
   ngap nao" — khong giau the di.
   NHAN PHAM VI (loi 09/12/2026): ban tin tinh TAT CA bao cao dang
   ngap tren ca nuoc (khong loc theo khu vuc dang xem) va du bao
   mua cua TP.HCM (6 gio toi) — trong khi the nam trong muc "Quanh
   ban luc nay" von loc theo khu vuc dang xem, nen doc gia tuong
   "2 diem ngap" + "mua 0%" la cua Da Nang dang xem. Dong nhan
   pham vi duoi tieu de noi ro dieu do; noi dung ban tin khong doi. */
export default function DigestCard() {
  const [digest, setDigest] = useState<Digest | null>(null);
  const [error, setError] = useState(false);

  /* Dong nhan pham vi, dung chung cho ca 3 trang thai cua the vi
     pham vi cua ban tin khong phu thuoc vao du lieu da tai hay chua. */
  const scopeNote = (
    <p className="mt-1 text-[11px] text-muted">Phạm vi cả nước · Dự báo mưa: TP.HCM</p>
  );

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
      <div className="glass mx-5 mt-4 rounded-[20px] px-4 py-3">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        {scopeNote}
        <p className="mt-1 text-xs text-muted">Chưa tải được bản tin hôm nay.</p>
      </div>
    );
  }
  if (!digest) {
    return (
      <div className="glass mx-5 mt-4 rounded-[20px] px-4 py-3">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        {scopeNote}
        <p className="mt-1 text-xs text-muted">Đang tải bản tin…</p>
      </div>
    );
  }
  return (
    <div className="glass mx-5 mt-4 rounded-[20px] px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold">Bản tin ngập hôm nay</p>
        <p className="text-[11px] text-muted">{formatDigestDate(digest.date)}</p>
      </div>
      {scopeNote}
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
