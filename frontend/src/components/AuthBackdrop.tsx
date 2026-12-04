"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { useAuthTransition } from "./AuthTransitionContext";
import DropMascot from "./DropMascot";

/* Background bầu trời sáng cho các trang auth (04/12/2026, thay nền vũ trụ
   tối cũ): gradient trời xanh nhạt + mặt trời dịu + mây trắng trôi + giọt
   nước bay lên + linh vật giọt nước. Chung cho login/forgot-password qua
   layout (auth) nên không bị reset khi chuyển trang. Giữ nguyên cơ chế
   chuyển trang (leaving/blast/hitstop) và parallax nhẹ theo chuột. */

const CLOUDS = [
  { top: 10, w: 180, h: 44, dur: 65, delay: -10 },
  { top: 22, w: 240, h: 52, dur: 80, delay: -35 },
  { top: 68, w: 200, h: 46, dur: 70, delay: -20 },
  { top: 80, w: 280, h: 54, dur: 90, delay: -50 },
  { top: 45, w: 150, h: 36, dur: 60, delay: -5 },
];

/* Giọt nước nhỏ bay từ dưới lên (delay âm để giọt nào cũng đang bay dở). */
const DROPS = [
  { left: 8, size: 14, dur: 14, delay: -3, opacity: 0.7 },
  { left: 18, size: 10, dur: 18, delay: -9, opacity: 0.55 },
  { left: 32, size: 16, dur: 15, delay: -6, opacity: 0.65 },
  { left: 47, size: 11, dur: 19, delay: -12, opacity: 0.5 },
  { left: 61, size: 15, dur: 13, delay: -2, opacity: 0.7 },
  { left: 74, size: 10, dur: 17, delay: -8, opacity: 0.55 },
  { left: 86, size: 13, dur: 16, delay: -5, opacity: 0.65 },
  { left: 94, size: 10, dur: 20, delay: -14, opacity: 0.5 },
];

export default function AuthBackdrop() {
  const { leaving, blast, hitstop } = useAuthTransition();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0, t: 0 });
  const page =
    pathname === "/register" ? "register" : pathname === "/forgot-password" ? "forgot-password" : "login";

  /* Parallax nhiều lớp theo chuột (mượt nhờ nội suy), trên mobile / khi không
     dùng chuột thì tự trôi rất nhẹ theo sóng sin. Đặt biến --mx/--my (-1..1)
     lên khung backdrop; các lớp dùng translate để dịch theo độ sâu riêng. */
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const backdrop = el;
    let mx = 0;
    let my = 0;
    let raf = 0;
    function onMove(e: MouseEvent) {
      mouseRef.current = {
        x: (e.clientX / window.innerWidth) * 2 - 1,
        y: (e.clientY / window.innerHeight) * 2 - 1,
        t: performance.now(),
      };
    }
    function tick(now: number) {
      const m = mouseRef.current;
      const recent = now - m.t < 4000;
      const tx = recent ? m.x : Math.sin(now * 0.00012) * 0.22;
      const ty = recent ? m.y : Math.sin(now * 0.00009 + 1.3) * 0.18;
      mx += (tx - mx) * 0.06;
      my += (ty - my) * 0.06;
      backdrop.style.setProperty("--mx", mx.toFixed(3));
      backdrop.style.setProperty("--my", my.toFixed(3));
      raf = requestAnimationFrame(tick);
    }
    window.addEventListener("mousemove", onMove);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-page={page}
      className={
        "auth-backdrop pointer-events-none absolute inset-0 overflow-hidden" +
        (leaving ? " is-leaving" : "") +
        (blast === "launch" ? " is-launching" : blast === "impact" ? " is-impact" : "") +
        (hitstop ? " is-hitstop" : "")
      }
    >
      <div className="auth-entrance-sweep" />
      <div className="auth-sun right-[8%] top-[6%] h-40 w-40" />
      <div className="auth-clouds">
        {CLOUDS.map((c, i) => (
          <div
            key={`cloud-${i}`}
            className="auth-cloud left-0"
            style={{
              top: `${c.top}%`,
              width: c.w,
              height: c.h,
              animationDuration: `${c.dur}s`,
              animationDelay: `${c.delay}s`,
            }}
          />
        ))}
      </div>
      {DROPS.map((d, i) => (
        <span
          key={`drop-${i}`}
          className="auth-drop"
          style={{
            left: `${d.left}%`,
            top: "105%",
            width: d.size,
            height: d.size * 1.25,
            animationDuration: `${d.dur}s`,
            animationDelay: `${d.delay}s`,
            opacity: d.opacity,
          }}
        >
          <svg width={d.size} height={d.size * 1.25} viewBox="0 0 24 30" fill="#38bdf8" aria-hidden="true">
            <path d="M12 1s9 10 9 16.5a9 9 0 0 1-18 0C3 11 12 1 12 1z" />
          </svg>
        </span>
      ))}
      <div className="absolute bottom-[10%] left-[6%] opacity-90">
        <DropMascot size={56} />
      </div>
      <div className="absolute right-[8%] top-[62%] opacity-70">
        <DropMascot size={36} />
      </div>
      <div className="auth-waves" aria-hidden="true">
        <svg className="auth-wave auth-wave-back" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path
            d="M0,60 C240,20 480,100 720,60 C960,20 1200,100 1440,60 L1440,120 L0,120 Z"
            fill="rgba(186,230,253,0.55)"
          />
        </svg>
        <svg className="auth-wave" viewBox="0 0 1440 120" preserveAspectRatio="none">
          <path
            d="M0,70 C240,30 480,110 720,70 C960,30 1200,110 1440,70 L1440,120 L0,120 Z"
            fill="rgba(255,255,255,0.65)"
          />
        </svg>
      </div>
      <div className="auth-darken" />
    </div>
  );
}
