"use client";

import { useEffect } from "react";

/* Lớp chuyển động giao diện bản 2 (21/12/2026): user phán bản 1
   animation/3D còn yếu nên tăng mạnh — thẻ nghiêng 3D biên độ lớn
   theo chuột, các lớp panel lệch parallax theo độ sâu khi di chuột,
   hạt sáng bay lên sau panel, sóng lan khi bấm nút chính.
   Chỉ hiệu ứng nhìn thấy: không chạm logic, dữ liệu hay hành vi
   của bất kỳ tính năng nào. Tôn trọng giảm chuyển động của máy;
   parallax + nghiêng thẻ chỉ chạy với chuột thật, điện thoại dùng
   hiệu ứng tự chạy trong CSS và phản hồi nén khi chạm. */
export default function UiMotion() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    if (reduced.matches) return;

    const root = document.querySelector<HTMLElement>(".ui-v2");

    /* Hạt sáng bay lên sau panel (chỉ trang bản đồ có .ui-v2). */
    let particles: HTMLDivElement | null = null;
    if (root) {
      particles = document.createElement("div");
      particles.className = "ui-particles";
      particles.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 26; i += 1) {
        const dot = document.createElement("span");
        dot.style.left = `${(i * 37 + 11) % 100}%`;
        dot.style.animationDelay = `${-(i % 13) * 1.35}s`;
        dot.style.animationDuration = `${11 + (i % 7) * 2.4}s`;
        dot.style.setProperty("--s", `${3 + (i % 4) * 2}px`);
        particles.appendChild(dot);
      }
      root.appendChild(particles);
    }

    const TILT_SELECTOR =
      ".report-card, .row-selected, .stat-card, .intro-team-card, .card, .ui-v2-detail, .ui-v3-bento-tile, .auth-welcome-feature, .ui-v3-admin .card, .intro-ring-card";
    let tilted: HTMLElement | null = null;
    let raf = 0;
    let lastEvent: PointerEvent | null = null;

    function resetTilt() {
      if (!tilted) return;
      tilted.style.removeProperty("--rx");
      tilted.style.removeProperty("--ry");
      tilted.style.removeProperty("--mxp");
      tilted.style.removeProperty("--myp");
      tilted = null;
    }

    function applyMove() {
      raf = 0;
      const event = lastEvent;
      if (!event) return;

      /* Parallax nhiều lớp: biến -1..1 để CSS dịch từng lớp theo
         độ sâu (dùng thuộc tính translate riêng, không đè transform
         của animation vào trang, không đụng lớp tile bản đồ). */
      if (root) {
        const px = (event.clientX / window.innerWidth - 0.5) * 2;
        const py = (event.clientY / window.innerHeight - 0.5) * 2;
        root.style.setProperty("--par-x", px.toFixed(3));
        root.style.setProperty("--par-y", py.toFixed(3));
      }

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
      /* Biên độ lớn hẳn bản 1 (7deg -> 16deg) cho thấy rõ 3D. */
      target.style.setProperty("--ry", `${((px - 0.5) * 16).toFixed(2)}deg`);
      target.style.setProperty("--rx", `${((0.5 - py) * 16).toFixed(2)}deg`);
      target.style.setProperty("--mxp", `${(px * 100).toFixed(1)}%`);
      target.style.setProperty("--myp", `${(py * 100).toFixed(1)}%`);
    }

    function onPointerMove(event: PointerEvent) {
      if (!finePointer.matches) return;
      lastEvent = event;
      if (!raf) raf = window.requestAnimationFrame(applyMove);
    }

    function onClick(event: MouseEvent) {
      const button = (event.target as HTMLElement | null)?.closest?.(
        ".btn-cta, .btn-neon, .chat-fab, .ui-v2-chat, .ui-v2-tabs button, .ui-v2-segment button, .ui-v3-admin button, .ui-v3-intro a",
      ) as HTMLElement | null;
      if (!button || button.hasAttribute("disabled")) return;
      const rect = button.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.2;
      const ripple = document.createElement("span");
      ripple.className = "ui-ripple";
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - rect.left - size / 2}px`;
      ripple.style.top = `${event.clientY - rect.top - size / 2}px`;
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 750);
    }

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", resetTilt);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetTilt);
      document.removeEventListener("click", onClick);
      if (raf) window.cancelAnimationFrame(raf);
      particles?.remove();
      root?.style.removeProperty("--par-x");
      root?.style.removeProperty("--par-y");
      resetTilt();
    };
  }, []);

  return null;
}
