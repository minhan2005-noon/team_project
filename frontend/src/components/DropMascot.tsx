"use client";

/* Linh vat giot nuoc cua ban do ngap — ve bang SVG thu cong (khong dung anh
   raster), dung o trang thai trong, bao cao gui xong va trang quan tri.
   Hinh dang giot nuoc giong logo giot nuoc cyan san co cua app.
   Theo mau thiet ke 05/12/2026: them 2 vong hao quang (vang net dut +
   xanh ngoc mo) quanh dau, tay trai buong xuong, tay phai buong xuong
   (idle) hoac gio len vay (wave, mat cuoi híp lai). */

interface DropMascotProps {
  size?: number;
  className?: string;
  label?: string;
  variant?: "idle" | "wave";
  halo?: boolean;
}

export default function DropMascot({ size = 64, className = "", label = "Giọt nước", variant = "idle", halo = true }: DropMascotProps) {
  const waving = variant === "wave";
  return (
    <span
      role="img"
      aria-label={label}
      className={"animate-mascot-bob mascot-halo inline-block shrink-0 " + className}
      style={{ width: size, height: size }}
    >
      <svg width={size} height={size} viewBox="0 0 120 120" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="dropMascotBody" x1="60" y1="8" x2="60" y2="108" gradientUnits="userSpaceOnUse">
            <stop stopColor="#67e8f9" />
            <stop offset="0.55" stopColor="#06b6d4" />
            <stop offset="1" stopColor="#0891b2" />
          </linearGradient>
        </defs>
        <ellipse cx="60" cy="110" rx="26" ry="4" fill="#22d3ee" opacity="0.25" />
        {halo ? (
          <>
            <circle cx="60" cy="62" r="47" stroke="#C9B77F" strokeWidth="1" opacity="0.6" fill="none" strokeDasharray="110 12 3 12" />
            <circle cx="60" cy="62" r="53" stroke="#9ACCCF" opacity="0.25" fill="none" />
          </>
        ) : null}
        {/* Tay trai buong xuong. */}
        <path d="M29 78q-15 6-13 14" stroke="#4CBBD2" strokeWidth="9" strokeLinecap="round" fill="none" />
        {/* Tay phai: buong xuong (idle) hoac gio len vay (wave). */}
        {waving ? (
          <g className="mascot-wave-arm">
            <path d="M90 79q15-2 15-15" stroke="#43BBD5" strokeWidth="9" strokeLinecap="round" fill="none" />
          </g>
        ) : (
          <path d="M90 79q14 5 13 12" stroke="#43BBD5" strokeWidth="9" strokeLinecap="round" fill="none" />
        )}
        <path
          d="M60 8 C60 8 92 46 92 74 A32 32 0 1 1 28 74 C28 46 60 8 60 8 Z"
          fill="url(#dropMascotBody)"
        />
        <ellipse cx="48" cy="56" rx="6" ry="11" fill="#ffffff" opacity="0.45" transform="rotate(-18 48 56)" />
        {waving ? (
          <path d="M43 72q4-7 8 0m18 0q4-7 8 0" fill="none" stroke="#0b1a33" strokeWidth="2.7" strokeLinecap="round" />
        ) : (
          <>
            <circle cx="48" cy="72" r="4.5" fill="#0b1a33" />
            <circle cx="72" cy="72" r="4.5" fill="#0b1a33" />
            <circle cx="49.5" cy="70.5" r="1.5" fill="#ffffff" />
            <circle cx="73.5" cy="70.5" r="1.5" fill="#ffffff" />
          </>
        )}
        <path d="M50 84 Q60 92 70 84" stroke="#0b1a33" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="40" cy="82" r="5" fill="#f0abfc" opacity="0.55" />
        <circle cx="80" cy="82" r="5" fill="#f0abfc" opacity="0.55" />
        <path d="M43 100q17 8 34 0l-4 9q-14 8-26-1Z" fill="#D7EFE2" />
        <path d="M60 106q3-6 7 0-3 5-7 0" fill="#CBAD68" />
        <path
          d="M14 92 C14 92 19 98 19 102 A5 5 0 1 1 9 102 C9 98 14 92 14 92 Z"
          fill="#22d3ee"
          opacity="0.7"
        />
        <path
          d="M106 96 C106 96 110 101 110 104 A4 4 0 1 1 102 104 C102 101 106 96 106 96 Z"
          fill="#22d3ee"
          opacity="0.55"
        />
      </svg>
    </span>
  );
}
