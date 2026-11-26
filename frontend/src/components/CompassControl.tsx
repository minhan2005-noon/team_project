"use client";

import L from "leaflet";
import { useEffect, useRef } from "react";
import { useMap } from "react-leaflet";
import { VIETNAM_BOUNDS } from "@/lib/mapConfig";

/* La bàn trên bản đồ: mũi tên 2 mặt (cyan/tím) xoay 3D liên tục quanh trục Y,
   cả nút nhấp nhô nhẹ. Bấm vào thì bản đồ bay về toàn cảnh Việt Nam. */
export default function CompassControl() {
  const map = useMap();
  const ref = useRef<HTMLButtonElement>(null);

  /* Ngăn Leaflet coi bấm/kéo trên nút là thao tác kéo bản đồ. */
  useEffect(() => {
    if (ref.current) L.DomEvent.disableClickPropagation(ref.current);
  }, []);

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => map.flyToBounds(VIETNAM_BOUNDS, { duration: 1 })}
      title="Về toàn cảnh Việt Nam"
      aria-label="Về toàn cảnh Việt Nam"
      className="compass-3d absolute right-3 top-3 z-[1000] flex h-14 w-14 items-center justify-center rounded-full border border-cyan-400/50 bg-slate-900/80 shadow-lg shadow-cyan-500/20 backdrop-blur"
      style={{ animation: "float-soft 3s ease-in-out infinite" }}
    >
      <span className="compass-3d-inner relative block h-9 w-9">
        <span className="compass-face absolute inset-0 flex items-center justify-center">
          <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
            <path d="M18 2 L24 20 L18 16.5 L12 20 Z" fill="#06b6d4" />
            <path d="M18 34 L12 20 L18 23.5 L24 20 Z" fill="#94a3b8" />
            <circle cx="18" cy="20" r="2.5" fill="#ffffff" />
          </svg>
        </span>
        <span className="compass-face compass-face-back absolute inset-0 flex items-center justify-center">
          <svg width="34" height="34" viewBox="0 0 36 36" aria-hidden="true">
            <path d="M18 2 L24 20 L18 16.5 L12 20 Z" fill="#8b5cf6" />
            <path d="M18 34 L12 20 L18 23.5 L24 20 Z" fill="#94a3b8" />
            <circle cx="18" cy="20" r="2.5" fill="#ffffff" />
          </svg>
        </span>
      </span>
    </button>
  );
}
