"use client";

import { useEffect } from "react";

/* Lớp chuyển động giao diện (21/12/2026): chỉ gắn hiệu ứng nhìn thấy —
   thẻ nghiêng 3D nhẹ theo chuột và sóng lan khi bấm nút chính.
   Không chạm logic, dữ liệu hay hành vi của bất kỳ tính năng nào.
   Tôn trọng cài đặt giảm chuyển động của máy và chỉ chạy với chuột thật. */
export default function UiMotion() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    if (reduced.matches) return;

    const TILT_SELECTOR =
      ".report-card, .row-selected, .stat-card, .intro-team-card, .card";
    let tilted: HTMLElement | null = null;

    function resetTilt() {
      if (!tilted) return;
      tilted.style.removeProperty("--rx");
      tilted.style.removeProperty("--ry");
      tilted.style.removeProperty("--mxp");
      tilted.style.removeProperty("--myp");
      tilted = null;
    }

    function onPointerMove(event: PointerEvent) {
      if (!finePointer.matches) return;
      const target = (event.target as HTMLElement | null)?.closest?.(
        TILT_SELECTOR,
      ) as HTMLElement | null;
      if (!target) {
        resetTilt();
        return;
      }
      if (tilted && tilted !== target) resetTilt();
      tilted = target;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = (event.clientX - rect.left) / rect.width;
      const py = (event.clientY - rect.top) / rect.height;
      target.style.setProperty("--ry", `${((px - 0.5) * 7).toFixed(2)}deg`);
      target.style.setProperty("--rx", `${((0.5 - py) * 7).toFixed(2)}deg`);
      target.style.setProperty("--mxp", `${(px * 100).toFixed(1)}%`);
      target.style.setProperty("--myp", `${(py * 100).toFixed(1)}%`);
    }

    function onClick(event: MouseEvent) {
      const button = (event.target as HTMLElement | null)?.closest?.(
        ".btn-cta, .btn-neon, .chat-fab",
      ) as HTMLElement | null;
      if (!button || button.hasAttribute("disabled")) return;
      const rect = button.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2;
      const ripple = document.createElement("span");
      ripple.className = "ui-ripple";
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 700);
    }

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", resetTilt);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetTilt);
      document.removeEventListener("click", onClick);
      resetTilt();
    };
  }, []);

  return null;
}
