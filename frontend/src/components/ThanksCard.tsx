"use client";

import DropMascot from "./DropMascot";

/* The cam on (05/12/2026, theo mau thiet ke): linh vat vay tay + 2 dong
   cam on, dat cuoi danh sach diem ngap trong sidebar. Chi la the tinh
   cam, khong co chuc nang — khong doi hanh vi nao. */
export default function ThanksCard() {
  return (
    <div className="mx-5 mb-4 flex items-center gap-3 rounded-[20px] bg-[#EDF7F4] p-4">
      <DropMascot size={80} variant="wave" />
      <div className="min-w-0">
        <p className="text-base font-semibold leading-snug text-ink">
          Một báo cáo nhỏ,
          <br />
          một hành trình an toàn.
        </p>
        <p className="mt-1.5 text-xs text-[#587286]">Cảm ơn bạn đã góp sức.</p>
      </div>
    </div>
  );
}
