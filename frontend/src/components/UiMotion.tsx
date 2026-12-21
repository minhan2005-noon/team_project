"use client";

import { useEffect } from "react";

/* Lớp chuyển động giao diện bản 9 (21/12/2026): user chốt giữ nguyên
   bố cục/màu bản 3 + quản trị bản 4, bản 8 vẫn "chưa đã" nên tăng
   animation mạnh hơn nữa, thấy ngay cả khi không tương tác. Phần JS ở đây: vòng sáng + vệt hạt theo
   con trỏ (chỉ chuột thật), nút chính hút theo chuột, thẻ nghiêng 3D
   hệ số 36deg -> 48deg kèm lớp trong thẻ lệch parallax (--tx/--ty),
   màn chuyển cảnh giọt nước khi tải trang, tiêu đề chính tách từ
   dựng dậy, thanh tiến trình cuộn ở trang dài, hạt bắn khi bấm nút
   chính, ô mã xác minh nảy khi nhập, pháo giọt nước khi có thông
   báo thành công, parallax nhiều lớp, hạt sáng bay lên, sóng lan khi
   bấm MỌI nút, hiện so le khi cuộn tới, số liệu thật đếm tăng (chỉ
   trình bày, giá trị cuối đúng số thật). Chỉ hiệu ứng nhìn thấy:
   không chạm logic, dữ liệu hay hành vi của bất kỳ tính năng nào.
   Tôn trọng giảm chuyển động của máy (tắt toàn bộ lớp này); hiệu ứng
   theo chuột chỉ chạy với chuột thật, điện thoại dùng hiệu ứng tự
   chạy trong CSS và phản hồi nén khi chạm. Không gắn gì lên lớp tile
   bản đồ, không chặn điều hướng khi bấm liên kết. */
export default function UiMotion() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");
    if (reduced.matches) return;

    const doc = document.documentElement;
    const timers: number[] = [];
    /* Quản trị dễ di chuột (21/12/2026): giữ animation nền/radar,
       nhưng tắt vòng sáng/vệt con trỏ, hút chuột, nghiêng thẻ và
       parallax trong admin để nút/thẻ đứng yên khi thao tác. */
    const isAdminPage = window.location.pathname.startsWith("/admin") || window.location.pathname === "/" || window.location.pathname.startsWith("/login");

    /* --- Bản 7: màn chuyển cảnh giọt nước khi tải trang ---
       Lớp phủ sóng lan ngắn rồi tự gỡ, không chặn thao tác (pointer
       events tắt) và không trì hoãn điều hướng. */
    const splash = document.createElement("div");
    splash.className = "ui-v7-splash ui-v8-splash ui-v9-splash";
    splash.setAttribute("aria-hidden", "true");
    splash.innerHTML = "<span></span><span></span><span></span><i></i>";
    document.body.appendChild(splash);
    timers.push(window.setTimeout(() => splash.remove(), 1350));

    /* --- Bản 7: thanh tiến trình cuộn cho trang dài --- */
    let progress: HTMLDivElement | null = null;
    if (
      document.querySelector(".ui-v4-admin") ||
      document.querySelector(".ui-v3-intro")
    ) {
      progress = document.createElement("div");
      progress.className = "ui-v7-scroll-progress ui-v8-scroll-progress ui-v9-scroll-progress";
      progress.setAttribute("aria-hidden", "true");
      document.body.appendChild(progress);
    }
    let progressRaf = 0;
    function onScroll() {
      if (!progress || progressRaf) return;
      progressRaf = window.requestAnimationFrame(() => {
        progressRaf = 0;
        if (!progress) return;
        const max = doc.scrollHeight - window.innerHeight;
        const ratio = max > 0 ? Math.min(1, window.scrollY / max) : 0;
        progress.style.transform = `scaleX(${ratio.toFixed(4)})`;
      });
    }
    if (progress) {
      onScroll();
      window.addEventListener("scroll", onScroll, { passive: true });
    }

    /* --- Bản 7: tiêu đề chính tách từ dựng dậy ---
       Chỉ tiêu đề tĩnh ở đăng nhập/giới thiệu/quản trị, gắn một lần;
       giữ nguyên chữ, chỉ bọc từng từ trong span để CSS dựng dậy. */
    document
      .querySelectorAll<HTMLElement>(
        ".auth-welcome h2, .ui-v3-intro h1, .ui-v4-admin h1",
      )
      .forEach((title) => {
        if (title.dataset.v7Split || title.children.length > 0) return;
        const text = (title.textContent ?? "").trim();
        if (!text) return;
        title.dataset.v7Split = "1";
        title.setAttribute("aria-label", text);
        title.textContent = "";
        let charIndex = 0;
        text.split(/\s+/).forEach((word) => {
          const wordSpan = document.createElement("span");
          wordSpan.className = "ui-v8-word";
          word.split("").forEach((ch) => {
            const span = document.createElement("span");
            span.className = "ui-v8-char ui-v9-char";
            span.style.animationDelay = `${0.08 + charIndex * 0.055}s`;
            span.textContent = ch;
            wordSpan.appendChild(span);
            charIndex += 1;
          });
          title.appendChild(wordSpan);
          title.appendChild(document.createTextNode(" "));
        });
      });

    /* --- Bản 7: vòng sáng + vệt hạt theo con trỏ (chuột thật) --- */
    let cursorRing: HTMLDivElement | null = null;
    let ringX = -100;
    let ringY = -100;
    let ringRaf = 0;
    let lastTrail = 0;
    if (finePointer.matches && !isAdminPage) {
      cursorRing = document.createElement("div");
      cursorRing.className = "ui-v7-cursor-ring ui-v8-cursor-ring ui-v9-cursor-ring";
      cursorRing.setAttribute("aria-hidden", "true");
      document.body.appendChild(cursorRing);
    }
    function trailDot(x: number, y: number) {
      const now = performance.now();
      if (now - lastTrail < 16) return;
      lastTrail = now;
      const dot = document.createElement("span");
      dot.className = "ui-v7-trail-dot ui-v8-trail-dot ui-v9-trail-dot";
      dot.style.left = `${x}px`;
      dot.style.top = `${y}px`;
      document.body.appendChild(dot);
      timers.push(window.setTimeout(() => dot.remove(), 1500));
    }
    function moveRing() {
      ringRaf = 0;
      if (!cursorRing || !lastEvent) return;
      const gapX = lastEvent.clientX - ringX;
      const gapY = lastEvent.clientY - ringY;
      ringX += gapX * 0.46;
      ringY += gapY * 0.46;
      const speed = Math.min(1, Math.hypot(gapX, gapY) / 220);
      cursorRing.style.transform = `translate(${ringX}px, ${ringY}px) translate(-50%, -50%) scale(${(1 + speed * 1.25).toFixed(3)}) rotate(${(speed * 85).toFixed(1)}deg)`;
      if (
        Math.abs(lastEvent.clientX - ringX) > 1 ||
        Math.abs(lastEvent.clientY - ringY) > 1
      ) {
        ringRaf = window.requestAnimationFrame(moveRing);
      }
    }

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
      particles.className = "ui-particles ui-v6-particles ui-v8-particles ui-v9-particles";
      particles.setAttribute("aria-hidden", "true");
      for (let i = 0; i < (isAdminPage ? 28 : 96); i += 1) {
        const dot = document.createElement("span");
        dot.style.left = `${(i * 37 + 11) % 100}%`;
        dot.style.animationDelay = `${-(i % 17) * 1.1}s`;
        dot.style.animationDuration = `${7 + (i % 9) * 1.7}s`;
        dot.style.setProperty("--s", `${3 + (i % 4) * 2.5}px`);
        dot.style.setProperty("--drift", `${((i % 7) - 3) * 3.4}vw`);
        particles.appendChild(dot);
      }
      host.appendChild(particles);
      particleHosts.push(particles);
      /* Bản 9: nền sống — sóng nước/aurora chuyển động liên tục sau
         panel, chỉ trang trí, không nhận chuột, không che nút. */
      const ambient = document.createElement("div");
      ambient.className = "ui-v9-ambient";
      ambient.setAttribute("aria-hidden", "true");
      ambient.innerHTML = "<i></i><i></i><i></i><b></b>";
      host.appendChild(ambient);
      particleHosts.push(ambient);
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
      tilted.style.removeProperty("--tx");
      tilted.style.removeProperty("--ty");
      tilted = null;
    }

    /* Bản 7: nút chính hút theo chuột khi ở gần (dịch bằng thuộc
       tính translate riêng, không đè transform nén/hover của CSS). */
    const MAGNET_SELECTOR =
      ".btn-cta, .btn-neon, .ui-v2-chat, .quick-report-wrap button, .ui-v4-queue-card button";
    let magnet: HTMLElement | null = null;
    function resetMagnet() {
      if (!magnet) return;
      magnet.style.removeProperty("translate");
      magnet = null;
    }
    function applyMagnet(event: PointerEvent) {
      if (isAdminPage) { resetMagnet(); return; }
      const target = (event.target as HTMLElement | null)?.closest?.(
        MAGNET_SELECTOR,
      ) as HTMLElement | null;
      if (!target || target.closest(".leaflet-container")) {
        resetMagnet();
        return;
      }
      if (magnet && magnet !== target) resetMagnet();
      magnet = target;
      const rect = target.getBoundingClientRect();
      const dx = event.clientX - (rect.left + rect.width / 2);
      const dy = event.clientY - (rect.top + rect.height / 2);
      target.style.translate = `${(dx * 0.48).toFixed(1)}px ${(dy * 0.6).toFixed(1)}px`;
    }

    function applyMove() {
      raf = 0;
      const event = lastEvent;
      if (!event) return;

      /* Parallax nhiều lớp: biến -1..1 trên gốc trang để CSS dịch
         từng lớp theo độ sâu ở mọi trang (dùng thuộc tính translate
         riêng, không đè transform của animation vào trang, không
         đụng lớp tile bản đồ). */
      const parX = isAdminPage ? 0 : (event.clientX / window.innerWidth - 0.5) * 2;
      const parY = isAdminPage ? 0 : (event.clientY / window.innerHeight - 0.5) * 2;
      doc.style.setProperty("--par-x", parX.toFixed(3));
      doc.style.setProperty("--par-y", parY.toFixed(3));
      if (cursorRing) {
        if (ringX < 0) {
          ringX = event.clientX;
          ringY = event.clientY;
        }
        cursorRing.classList.add("is-on");
        if (!ringRaf) ringRaf = window.requestAnimationFrame(moveRing);
        trailDot(event.clientX, event.clientY);
      }
      applyMagnet(event);

      const target = (event.target as HTMLElement | null)?.closest?.(
        TILT_SELECTOR,
      ) as HTMLElement | null;
      /* Thẻ bento/chi tiết nằm trong khung bản đồ vẫn nghiêng được;
         chỉ ghim/nút điều khiển bản đồ không thuộc TILT_SELECTOR. */
      if (!target || isAdminPage || target.closest(".ui-v4-admin")) {
        resetTilt();
        return;
      }
      if (tilted && tilted !== target) resetTilt();
      tilted = target;
      const rect = target.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return;
      const px = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
      const py = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
      /* Bản 9: hệ số nghiêng 48deg -> 62deg (mép thẻ khoảng 31deg),
         bóng dịch mạnh hơn, thêm --tx/--ty để lớp trong thẻ (tiêu
         đề/số/icon) lệch parallax theo độ sâu qua CSS. */
      target.style.setProperty("--ry", `${((px - 0.5) * 62).toFixed(2)}deg`);
      target.style.setProperty("--rx", `${((0.5 - py) * 62).toFixed(2)}deg`);
      target.style.setProperty("--mxp", `${(px * 100).toFixed(1)}%`);
      target.style.setProperty("--myp", `${(py * 100).toFixed(1)}%`);
      target.style.setProperty("--shx", `${((0.5 - px) * 124).toFixed(1)}px`);
      target.style.setProperty("--shy", `${(42 + (0.5 - py) * 38).toFixed(1)}px`);
      target.style.setProperty("--tx", `${((px - 0.5) * 34).toFixed(1)}px`);
      target.style.setProperty("--ty", `${((py - 0.5) * 24).toFixed(1)}px`);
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
      if (!button) {
        /* Bản 8: bấm nền trống có sóng lan giọt nước (không chặn
           thao tác, không gắn lên bản đồ để kéo/zoom không bị che). */
        const t = event.target as HTMLElement | null;
        if (t && !isAdminPage && !t.closest(".leaflet-container") && !t.closest("input, textarea, select, a")) {
          const wave = document.createElement("span");
          wave.className = "ui-v8-click-wave ui-v9-click-wave";
          wave.style.left = `${event.clientX}px`;
          wave.style.top = `${event.clientY}px`;
          document.body.appendChild(wave);
          timers.push(window.setTimeout(() => wave.remove(), 1150));
          burst(event.clientX, event.clientY, 12);
        }
        return;
      }
      if (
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
      /* Bản 7: hạt giọt nước bắn ra khi bấm nút chính. */
      if (!isAdminPage && button.matches(".btn-cta, .btn-neon, .ui-v2-chat")) {
        burst(event.clientX || rect.left + rect.width / 2, event.clientY || rect.top + rect.height / 2, 26);
      }
    }

    function burst(x: number, y: number, count: number) {
      for (let i = 0; i < count; i += 1) {
        const drop = document.createElement("span");
        drop.className = "ui-v7-burst-drop";
        const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.35;
        const dist = 84 + (i % 6) * 30;
        drop.style.left = `${x}px`;
        drop.style.top = `${y}px`;
        drop.style.setProperty("--bx", `${(Math.cos(angle) * dist).toFixed(0)}px`);
        drop.style.setProperty("--by", `${(Math.sin(angle) * dist - 26).toFixed(0)}px`);
        drop.style.animationDelay = `${(i % 5) * 24}ms`;
        document.body.appendChild(drop);
        timers.push(window.setTimeout(() => drop.remove(), 1050));
      }
    }

    /* Bản 7: ô mã xác minh nảy khi nhập từng ký tự. */
    function onInput(event: Event) {
      const input = event.target as HTMLInputElement | null;
      if (!input || input.tagName !== "INPUT") return;
      const isCode =
        input.maxLength === 1 ||
        (input.closest(".ui-v3-auth") && input.inputMode === "numeric");
      if (!isCode) return;
      input.classList.remove("ui-v7-otp-pop");
      void input.offsetWidth;
      input.classList.add("ui-v7-otp-pop");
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
    const successSeen = new WeakSet<Element>();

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
      /* Bản 7: pháo giọt nước nhỏ khi thông báo thành công hiện ra. */
      document
        .querySelectorAll<HTMLElement>(
          "[class*='success'], .toast-glow",
        )
        .forEach((el) => {
          if (successSeen.has(el)) return;
          const text = (el.textContent ?? "").toLowerCase();
          if (!/thành công|đã gửi|đã duyệt|đã lưu|cảm ơn/.test(text)) return;
          successSeen.add(el);
          const rect = el.getBoundingClientRect();
          if (rect.width > 0) {
            burst(rect.left + rect.width / 2, rect.top + rect.height / 2, 40);
          }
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
    document.addEventListener("input", onInput);
    return () => {
      document.removeEventListener("pointermove", onPointerMove);
      document.removeEventListener("pointerleave", resetTilt);
      document.removeEventListener("click", onClick);
      document.removeEventListener("input", onInput);
      window.removeEventListener("scroll", onScroll);
      if (raf) window.cancelAnimationFrame(raf);
      if (ringRaf) window.cancelAnimationFrame(ringRaf);
      if (progressRaf) window.cancelAnimationFrame(progressRaf);
      cursorRing?.remove();
      progress?.remove();
      splash.remove();
      document
        .querySelectorAll(".ui-v7-trail-dot, .ui-v7-burst-drop, .ui-v8-click-wave, .ui-v9-ambient")
        .forEach((el) => el.remove());
      resetMagnet();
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
