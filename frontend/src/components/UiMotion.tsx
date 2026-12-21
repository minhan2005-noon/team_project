"use client";

import { useEffect } from "react";

/* Lớp chuyển động giao diện bản 6 (21/12/2026): user chốt giữ nguyên
   bố cục/màu bản 3 + quản trị bản 4, chỉ tăng mạnh animation cho thấy
   khác rõ. Phần JS ở đây: thẻ nghiêng 3D biên độ lớn hơn (hệ số
   16deg -> 24deg, thêm bóng dịch theo con trỏ qua --shx/--shy),
   parallax nhiều lớp cho mọi trang, hạt sáng bay lên ở bản đồ + đăng
   nhập + giới thiệu + quản trị, sóng lan khi bấm MỌI nút, hiện so le
   khi cuộn tới (IntersectionObserver gắn .ui-v6-reveal/.is-in cho thẻ
   dưới màn hình), số liệu thật đếm tăng khi hiện ra (số quản trị đã có đếm riêng nên không đụng; chỉ trình bày,
   giá trị cuối đúng số thật). Chỉ hiệu ứng nhìn thấy: không chạm
   logic, dữ liệu hay hành vi của bất kỳ tính năng nào. Tôn trọng giảm
   chuyển động của máy (tắt toàn bộ lớp này); nghiêng thẻ + parallax
   chỉ chạy với chuột thật, điện thoại dùng hiệu ứng tự chạy trong CSS
   và phản hồi nén khi chạm. Không gắn gì lên lớp tile bản đồ. */
export default function UiMotion() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    if (reduced.matches) return;

    const doc = document.documentElement;

    /* Hạt sáng bay lên: bản đồ, đăng nhập/quên mật khẩu, giới thiệu,
       quản trị. Chỉ trang trí, không nhận chuột. */
    const particleHosts: HTMLDivElement[] = [];
    const host =
      document.querySelector<HTMLElement>(".ui-v2") ??
      document.querySelector<HTMLElement>(".ui-v3-auth") ??
      document.querySelector<HTMLElement>(".ui-v4-admin") ??
      document.querySelector<HTMLElement>(".ui-v3-intro");
    if (host) {
      const particles = document.createElement("div");
      particles.className = "ui-particles ui-v6-particles";
      particles.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 42; i += 1) {
        const dot = document.createElement("span");
        dot.style.left = `${(i * 37 + 11) % 100}%`;
        dot.style.animationDelay = `${-(i % 17) * 1.1}s`;
        dot.style.animationDuration = `${9 + (i % 7) * 2.1}s`;
        dot.style.setProperty("--s", `${3 + (i % 4) * 2.5}px`);
        dot.style.setProperty("--drift", `${((i % 5) - 2) * 3.2}vw`);
        particles.appendChild(dot);
      }
      host.appendChild(particles);
      particleHosts.push(particles);
    }

    /* --- Nghiêng 3D theo chuột, biên độ lớn --- */
    const TILT_SELECTOR =
      ".report-card, .row-selected, .stat-card, .intro-team-card, .intro-stat-chip, .card, .ui-v2-detail, .ui-v3-bento-tile, .auth-welcome-feature, .ui-v4-stat, .ui-v4-queue-card, .ui-v3-statgrid > div";
    let tilted: HTMLElement | null = null;
    let raf = 0;
    let lastEvent: PointerEvent | null = null;

    function resetTilt() {
      if (!tilted) return;
      tilted.style.removeProperty("--rx");
      tilted.style.removeProperty("--ry");
      tilted.style.removeProperty("--mxp");
      tilted.style.removeProperty("--myp");
      tilted.style.removeProperty("--shx");
      tilted.style.removeProperty("--shy");
      tilted = null;
    }

    function applyMove() {
      raf = 0;
      const event = lastEvent;
      if (!event) return;

      /* Parallax nhiều lớp: biến -1..1 trên gốc trang để CSS dịch
         từng lớp theo độ sâu ở mọi trang (dùng thuộc tính translate
         riêng, không đè transform của animation vào trang, không
         đụng lớp tile bản đồ). */
      const parX = (event.clientX / window.innerWidth - 0.5) * 2;
      const parY = (event.clientY / window.innerHeight - 0.5) * 2;
      doc.style.setProperty("--par-x", parX.toFixed(3));
      doc.style.setProperty("--par-y", parY.toFixed(3));

      const target = (event.target as HTMLElement | null)?.closest?.(
        TILT_SELECTOR,
      ) as HTMLElement | null;
      if (!target || target.closest(".leaflet-container")) {
        resetTilt();
        return;
      }
      if (tilted && tilted !== target) resetTilt();
      tilted = target;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      /* Biên độ lớn hẳn bản trước (hệ số 16deg -> 24deg, mép thẻ
         đạt khoảng 12deg) cho thấy rõ 3D; bóng dịch ngược hướng
         nghiêng qua --shx/--shy để thẻ trông nổi khỏi mặt trang. */
      target.style.setProperty("--ry", `${((px - 0.5) * 24).toFixed(2)}deg`);
      target.style.setProperty("--rx", `${((0.5 - py) * 24).toFixed(2)}deg`);
      target.style.setProperty("--mxp", `${(px * 100).toFixed(1)}%`);
      target.style.setProperty("--myp", `${(py * 100).toFixed(1)}%`);
      target.style.setProperty("--shx", `${((0.5 - px) * 44).toFixed(1)}px`);
      target.style.setProperty("--shy", `${(26 + (0.5 - py) * 22).toFixed(1)}px`);
    }

    function onPointerMove(event: PointerEvent) {
      if (!finePointer.matches) return;
      lastEvent = event;
      if (!raf) raf = window.requestAnimationFrame(applyMove);
    }

    /* --- Sóng lan khi bấm mọi nút (trừ nút điều khiển bản đồ) --- */
    function onClick(event: MouseEvent) {
      const button = (event.target as HTMLElement | null)?.closest?.(
        "button, a.btn-neon, a.btn-cta, .ui-v3-admin-link, .ui-v4-nav a, .ui-v4-ghost-btn, [role='button']",
      ) as HTMLElement | null;
      if (
        !button ||
        button.hasAttribute("disabled") ||
        button.closest(".leaflet-container") ||
        button.classList.contains("chat-fab")
      ) {
        return;
      }
      button.classList.add("ui-v6-ripple-host");
      const rect = button.getBoundingClientRect();
      const size = Math.max(rect.width, rect.height) * 2.4;
      const cx = event.clientX > 0 ? event.clientX - rect.left : rect.width / 2;
      const cy = event.clientY > 0 ? event.clientY - rect.top : rect.height / 2;
      const ripple = document.createElement("span");
      ripple.className = "ui-ripple ui-v6-ripple";
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${cx - size / 2}px`;
      ripple.style.top = `${cy - size / 2}px`;
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 800);
    }

    /* --- Hiện so le khi cuộn tới + số đếm tăng ---
       Chỉ gắn trạng thái ẩn cho phần tử còn dưới màn hình lúc quét,
       nên nội dung đang nhìn thấy không bao giờ bị ẩn đi; phần tử
       hiện ra theo thứ tự trong cùng một đợt cuộn. Sau khi hiện xong
       gỡ lớp để nghiêng 3D theo chuột hoạt động bình thường. */
    const REVEAL_SELECTOR =
      ".ui-v4-admin .card, .ui-v4-map-card, .ui-v4-chart-card, .ui-v4-queue-card, .ui-v3-admin .card, .ui-v3-statgrid > div, .ui-v3-shield, .ui-v2 .report-card";
    const COUNT_SELECTOR =
      ".ui-v3-bento-value, .ui-v3-statgrid p:last-child, .intro-stat-chip b, .ui-v4-bar-row b, .stat-num";
    const revealSeen = new WeakSet<Element>();
    const countSeen = new WeakSet<Element>();
    const timers: number[] = [];

    function countUp(el: HTMLElement): boolean {
      const raw = (el.textContent ?? "").trim();
      const match = raw.match(/^([^\d]*?)(\d[\d.,]*)\s*(.*)$/);
      if (!match) return false;
      const [, prefix, numText, suffix] = match;
      if (/\d|\//.test(suffix) || prefix.length > 3) return false;
      const hasThousands = /\d\.\d{3}(\D|$)/.test(numText) || numText.includes(".");
      const normalized = hasThousands
        ? numText.replace(/\./g, "").replace(",", ".")
        : numText.replace(",", ".");
      const target = Number.parseFloat(normalized);
      if (!Number.isFinite(target) || target <= 0) return false;
      const decimals = normalized.includes(".")
        ? normalized.split(".")[1].length
        : 0;
      const format = (value: number) => {
        const fixed = value.toFixed(decimals);
        const [intPart, decPart] = fixed.split(".");
        const grouped = hasThousands
          ? intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".")
          : intPart;
        return prefix + grouped + (decPart ? `,${decPart}` : "") + (suffix ? ` ${suffix}` : "");
      };
      const duration = 1150;
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        const eased = 1 - Math.pow(2, -10 * t);
        el.textContent = format(target * eased);
        if (t < 1) {
          window.requestAnimationFrame(tick);
        } else {
          el.textContent = raw;
          el.classList.add("ui-v6-count-done");
          timers.push(
            window.setTimeout(() => el.classList.remove("ui-v6-count-done"), 650),
          );
        }
      };
      window.requestAnimationFrame(tick);
      return true;
    }

    const revealObserver = new IntersectionObserver(
      (entries) => {
        let order = 0;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          revealObserver.unobserve(el);
          el.style.setProperty("--v6d", `${Math.min(order * 80, 400)}ms`);
          order += 1;
          el.classList.add("is-in");
          timers.push(
            window.setTimeout(() => {
              el.classList.remove("ui-v6-reveal", "is-in");
              el.classList.add("ui-v6-done");
              el.style.removeProperty("--v6d");
            }, 1250),
          );
        }
      },
      { threshold: 0.08, rootMargin: "0px 0px -6% 0px" },
    );

    const countObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          countObserver.unobserve(entry.target);
          /* Số chưa tải xong (đang là 0/trống) thì để đợt quét sau
             thử lại khi số thật hiện ra. */
          if (!countUp(entry.target as HTMLElement)) {
            countSeen.delete(entry.target);
          }
        }
      },
      { threshold: 0.35 },
    );

    function scan() {
      const viewportBottom = window.innerHeight;
      document.querySelectorAll<HTMLElement>(REVEAL_SELECTOR).forEach((el) => {
        if (revealSeen.has(el) || el.closest(".leaflet-container")) return;
        revealSeen.add(el);
        const rect = el.getBoundingClientRect();
        if (rect.top > viewportBottom - 24) {
          el.classList.add("ui-v6-reveal");
          revealObserver.observe(el);
        }
      });
      document.querySelectorAll<HTMLElement>(COUNT_SELECTOR).forEach((el) => {
        if (countSeen.has(el)) return;
        countSeen.add(el);
        countObserver.observe(el);
      });
    }

    scan();
    /* Dữ liệu tải thêm sau (hàng đợi quản trị, danh sách điểm ngập)
       cũng được hiện so le + đếm số; bỏ qua biến động của bản đồ để
       kéo/zoom không bị quét lại liên tục. */
    let scanTimer = 0;
    const mutationObserver = new MutationObserver((mutations) => {
      const relevant = mutations.some(
        (m) => !(m.target as HTMLElement).closest?.(".leaflet-container"),
      );
      if (!relevant || scanTimer) return;
      scanTimer = window.setTimeout(() => {
        scanTimer = 0;
        scan();
      }, 280);
    });
    mutationObserver.observe(document.body, { childList: true, characterData: true, subtree: true });

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    document.addEventListener("pointerleave", resetTilt);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetTilt);
      document.removeEventListener("click", onClick);
      if (raf) window.cancelAnimationFrame(raf);
      particleHosts.forEach((p) => p.remove());
      doc.style.removeProperty("--par-x");
      doc.style.removeProperty("--par-y");
      revealObserver.disconnect();
      countObserver.disconnect();
      mutationObserver.disconnect();
      timers.forEach((t) => window.clearTimeout(t));
      if (scanTimer) window.clearTimeout(scanTimer);
      resetTilt();
    };
  }, []);

  return null;
}
