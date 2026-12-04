"use client";

/* Linh vat giot nuoc cua ban do ngap — ve bang SVG thu cong (khong dung anh
   raster), dung o trang thai trong, bao cao gui xong va trang quan tri.
   Hinh dang giot nuoc giong logo giot nuoc cyan san co cua app. */

interface DropMascotProps {
  size?: number;
  className?: string;
  label?: string;
}

export default function DropMascot({ size = 64, className = "", label = "Giọt nước" }: DropMascotProps) {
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
        <path
          d="M60 8 C60 8 92 46 92 74 A32 32 0 1 1 28 74 C28 46 60 8 60 8 Z"
          fill="url(#dropMascotBody)"
        />
        <ellipse cx="48" cy="56" rx="6" ry="11" fill="#ffffff" opacity="0.45" transform="rotate(-18 48 56)" />
        <circle cx="48" cy="72" r="4.5" fill="#0b1a33" />
        <circle cx="72" cy="72" r="4.5" fill="#0b1a33" />
        <circle cx="49.5" cy="70.5" r="1.5" fill="#ffffff" />
        <circle cx="73.5" cy="70.5" r="1.5" fill="#ffffff" />
        <path d="M50 84 Q60 92 70 84" stroke="#0b1a33" strokeWidth="3" strokeLinecap="round" fill="none" />
        <circle cx="40" cy="82" r="5" fill="#f0abfc" opacity="0.55" />
        <circle cx="80" cy="82" r="5" fill="#f0abfc" opacity="0.55" />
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
