"use client";

import { useEffect, useRef, type CSSProperties } from "react";
import { usePathname } from "next/navigation";
import { useAuthTransition } from "./AuthTransitionContext";
import PaperCrane from "./PaperCrane";
import LanternCage from "./LanternCage";

/* Background vũ trụ hạc giấy cho các trang auth (kiểu video mẫu): nền tối
   xanh navy + sao nhấp nháy + chân trời hành tinh + vòng hào quang sau thẻ
   + 5 hạc giấy bay theo đường chấm nối + lồng đèn phát sáng góc dưới +
   mây trôi + lưới + tia quét + cực quang + hạt bay + khối 3D + vành quỹ đạo
   + pixel + hoa đăng đỏ-vàng. Toàn bộ bằng CSS/SVG, chung cho
   login/register/forgot-password qua layout (auth) nên không bị reset khi
   chuyển trang. Khi chuyển trang (leaving): lồng đèn thu thẻ lại, mọi thứ
   tối đi; sang trang mới lồng đèn nhả thẻ ra và sáng trở lại. */
const PARTICLES = [
  { left: 6, size: 4, dur: 11, delay: 0, color: "#22d3ee" },
  { left: 14, size: 3, dur: 14, delay: 3, color: "#a78bfa" },
  { left: 22, size: 5, dur: 10, delay: 6, color: "#f0abfc" },
  { left: 31, size: 3, dur: 15, delay: 1.5, color: "#67e8f9" },
  { left: 38, size: 6, dur: 12, delay: 8, color: "#22d3ee" },
  { left: 47, size: 4, dur: 9, delay: 4, color: "#a78bfa" },
  { left: 55, size: 3, dur: 13, delay: 10, color: "#f0abfc" },
  { left: 63, size: 5, dur: 11, delay: 2, color: "#67e8f9" },
  { left: 71, size: 4, dur: 16, delay: 7, color: "#22d3ee" },
  { left: 79, size: 3, dur: 10, delay: 5, color: "#a78bfa" },
  { left: 87, size: 5, dur: 12, delay: 9, color: "#f0abfc" },
  { left: 94, size: 4, dur: 14, delay: 0.5, color: "#67e8f9" },
  { left: 10, size: 5, dur: 13, delay: 5, color: "#f0abfc" },
  { left: 27, size: 4, dur: 10, delay: 11, color: "#22d3ee" },
  { left: 44, size: 6, dur: 15, delay: 2.5, color: "#67e8f9" },
  { left: 58, size: 4, dur: 12, delay: 6.5, color: "#a78bfa" },
  { left: 75, size: 5, dur: 9, delay: 12, color: "#f0abfc" },
  { left: 91, size: 3, dur: 13, delay: 4.5, color: "#22d3ee" },
];

const BLINK_PIXELS = [
  { left: 4, top: 12, size: 6, dur: 2.2, delay: 0, color: "#22d3ee" },
  { left: 12, top: 68, size: 5, dur: 2.8, delay: 0.7, color: "#a78bfa" },
  { left: 18, top: 30, size: 7, dur: 1.9, delay: 1.2, color: "#f0abfc" },
  { left: 25, top: 85, size: 5, dur: 3.1, delay: 0.4, color: "#67e8f9" },
  { left: 33, top: 8, size: 6, dur: 2.5, delay: 1.6, color: "#22d3ee" },
  { left: 42, top: 90, size: 4, dur: 2.1, delay: 0.9, color: "#f0abfc" },
  { left: 50, top: 15, size: 5, dur: 3.4, delay: 0.2, color: "#a78bfa" },
  { left: 58, top: 78, size: 6, dur: 2.6, delay: 1.9, color: "#67e8f9" },
  { left: 66, top: 22, size: 4, dur: 2.3, delay: 0.6, color: "#22d3ee" },
  { left: 73, top: 60, size: 7, dur: 3.0, delay: 1.4, color: "#f0abfc" },
  { left: 81, top: 10, size: 5, dur: 2.0, delay: 0.8, color: "#a78bfa" },
  { left: 88, top: 72, size: 6, dur: 2.9, delay: 1.1, color: "#67e8f9" },
  { left: 93, top: 38, size: 5, dur: 2.4, delay: 0.3, color: "#22d3ee" },
  { left: 8, top: 48, size: 4, dur: 3.2, delay: 1.8, color: "#f0abfc" },
  { left: 96, top: 88, size: 6, dur: 2.7, delay: 0.5, color: "#a78bfa" },
  { left: 70, top: 92, size: 4, dur: 2.2, delay: 2.0, color: "#67e8f9" },
];

const FALL_PIXELS = [
  { left: 9, size: 6, dur: 16, delay: 0, color: "#22d3ee" },
  { left: 21, size: 5, dur: 20, delay: 5, color: "#a78bfa" },
  { left: 36, size: 7, dur: 14, delay: 9, color: "#f0abfc" },
  { left: 49, size: 5, dur: 18, delay: 2, color: "#67e8f9" },
  { left: 62, size: 6, dur: 15, delay: 7, color: "#22d3ee" },
  { left: 76, size: 5, dur: 21, delay: 4, color: "#a78bfa" },
  { left: 86, size: 7, dur: 17, delay: 11, color: "#f0abfc" },
  { left: 95, size: 5, dur: 19, delay: 1, color: "#67e8f9" },
];

/* Hoa đăng đỏ-vàng bay lên từ dưới: delay âm để đèn nào cũng đang bay dở. */
const LANTERNS = [
  { left: 5, size: 30, dur: 18, delay: -4, sway: 3.2, color: "red" },
  { left: 13, size: 24, dur: 22, delay: -12, sway: 2.6, color: "gold" },
  { left: 24, size: 34, dur: 16, delay: -8, sway: 3.8, color: "gold" },
  { left: 36, size: 26, dur: 20, delay: -16, sway: 2.9, color: "red" },
  { left: 52, size: 32, dur: 17, delay: -2, sway: 3.4, color: "red" },
  { left: 64, size: 24, dur: 23, delay: -10, sway: 2.7, color: "gold" },
  { left: 76, size: 30, dur: 19, delay: -6, sway: 3.1, color: "red" },
  { left: 88, size: 26, dur: 21, delay: -14, sway: 3.6, color: "gold" },
  { left: 95, size: 22, dur: 18, delay: -18, sway: 2.5, color: "red" },
];

/* Mây vùng dưới, trôi chậm ngay trên chân trời hành tinh. */
const LOW_CLOUDS = [
  { top: 82, w: 220, h: 44, dur: 70, delay: -10 },
  { top: 88, w: 280, h: 52, dur: 85, delay: -35 },
  { top: 76, w: 180, h: 38, dur: 60, delay: -50 },
  { top: 90, w: 240, h: 46, dur: 75, delay: -20 },
];

/* Sao nhấp nháy rải khắp nền. */
const STARS = [
  { left: 3, top: 6, size: 2, dur: 2.4, delay: 0 },
  { left: 9, top: 22, size: 1, dur: 3.1, delay: 0.8 },
  { left: 15, top: 4, size: 2, dur: 2.8, delay: 1.4 },
  { left: 21, top: 16, size: 1, dur: 3.6, delay: 0.3 },
  { left: 27, top: 3, size: 3, dur: 2.2, delay: 1.9 },
  { left: 33, top: 12, size: 1, dur: 3.3, delay: 0.6 },
  { left: 39, top: 5, size: 2, dur: 2.6, delay: 1.1 },
  { left: 45, top: 14, size: 1, dur: 3.9, delay: 2.2 },
  { left: 51, top: 4, size: 2, dur: 2.5, delay: 0.4 },
  { left: 57, top: 11, size: 1, dur: 3.2, delay: 1.6 },
  { left: 63, top: 3, size: 2, dur: 2.9, delay: 0.9 },
  { left: 69, top: 15, size: 1, dur: 3.5, delay: 2.0 },
  { left: 75, top: 5, size: 3, dur: 2.3, delay: 0.2 },
  { left: 81, top: 18, size: 1, dur: 3.8, delay: 1.3 },
  { left: 87, top: 7, size: 2, dur: 2.7, delay: 0.7 },
  { left: 93, top: 20, size: 1, dur: 3.4, delay: 1.8 },
  { left: 97, top: 10, size: 2, dur: 2.4, delay: 1.0 },
  { left: 6, top: 40, size: 1, dur: 3.0, delay: 2.4 },
  { left: 12, top: 70, size: 2, dur: 2.8, delay: 0.5 },
  { left: 18, top: 88, size: 1, dur: 3.7, delay: 1.7 },
  { left: 24, top: 45, size: 2, dur: 2.5, delay: 2.1 },
  { left: 30, top: 82, size: 1, dur: 3.1, delay: 0.9 },
  { left: 36, top: 68, size: 2, dur: 2.9, delay: 1.5 },
  { left: 48, top: 88, size: 1, dur: 3.6, delay: 0.1 },
  { left: 54, top: 75, size: 2, dur: 2.6, delay: 2.3 },
  { left: 66, top: 85, size: 1, dur: 3.3, delay: 1.2 },
  { left: 72, top: 65, size: 2, dur: 2.4, delay: 0.8 },
  { left: 78, top: 90, size: 1, dur: 3.9, delay: 2.0 },
  { left: 84, top: 72, size: 2, dur: 2.7, delay: 1.4 },
  { left: 90, top: 55, size: 1, dur: 3.2, delay: 0.6 },
  { left: 95, top: 78, size: 2, dur: 2.5, delay: 1.9 },
  { left: 42, top: 30, size: 1, dur: 3.4, delay: 0.3 },
  { left: 58, top: 26, size: 2, dur: 2.8, delay: 1.1 },
  { left: 68, top: 38, size: 1, dur: 3.0, delay: 2.2 },
  { left: 94, top: 42, size: 2, dur: 2.6, delay: 0.4 },
  { left: 4, top: 92, size: 1, dur: 3.5, delay: 1.6 },
];

/* Hạc giấy bay dọc đường chấm nối (vòng cung trên đầu thẻ): tất cả xuất phát
   từ đầu cung (10%, 62%), bay hết cung rồi mờ dần và lặp lại. Mỗi con một
   tốc độ + nhịp vỗ + nhịp nhấp nhô riêng để không lặp cùng chu kỳ. */
const CRANES = [
  { left: 10, top: 62, w: 84, dur: 19, delay: -2, flap: 0.82, bob: 2.1 },
  { left: 10, top: 62, w: 66, dur: 24, delay: -9, flap: 1.08, bob: 2.6 },
  { left: 10, top: 62, w: 78, dur: 21, delay: -15, flap: 0.94, bob: 2.3 },
  { left: 10, top: 62, w: 60, dur: 27, delay: -6, flap: 1.22, bob: 2.8 },
  { left: 10, top: 62, w: 72, dur: 18, delay: -12, flap: 0.88, bob: 2.0 },
];

/* Nút sáng trên đường chấm nối các hạc. */
const CRANE_NODES = [
  { left: 10, top: 62 },
  { left: 14, top: 12 },
  { left: 78, top: 9 },
  { left: 88, top: 30 },
];

/* Tinh cầu trên viền tròn (hào quang): mỗi tinh cầu bay quanh viền với tốc độ riêng. */
const ORBS = [
  { size: 14, color: "#22d3ee", dur: 43, reverse: false, delay: -8 },
  { size: 10, color: "#a78bfa", dur: 61, reverse: true, delay: -20 },
  { size: 18, color: "#f0abfc", dur: 79, reverse: false, delay: -35 },
  { size: 12, color: "#f59e0b", dur: 53, reverse: true, delay: -12 },
  { size: 16, color: "#60a5fa", dur: 71, reverse: false, delay: -48 },
];

/* Sao băng từ góc trên phải bắn xuống, mỗi 5s có 5 vệt (cách nhau 0.9s). */
const METEORS = [
  { top: 3, right: 3, delay: 0, w: 150 },
  { top: 8, right: 12, delay: 0.9, w: 120 },
  { top: 5, right: 22, delay: 1.8, w: 170 },
  { top: 14, right: 6, delay: 2.7, w: 110 },
  { top: 10, right: 30, delay: 3.6, w: 140 },
];

export default function AuthBackdrop() {
  const { leaving, blast, hitstop } = useAuthTransition();
  const pathname = usePathname();
  const rootRef = useRef<HTMLDivElement>(null);
  const mouseRef = useRef({ x: 0, y: 0, t: 0 });
  const page =
    pathname === "/register" ? "register" : pathname === "/forgot-password" ? "forgot-password" : "login";

  /* Lực đẩy theo khoảng cách đến tâm nổ: càng gần tâm càng mạnh, càng xa càng
     phản ứng chậm (sóng lan ra); weight = độ nặng riêng (nhẹ bay xa, nặng ít dịch).
     Trả về biến CSS cho 2 cú nổ: phase 2 tâm là lõi lồng đèn, phase 3 tâm là giữa thẻ. */
  function pushVars(x: number, y: number, weight = 1) {
    function from(cx: number, cy: number, power: number) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.hypot(dx, dy) || 1;
      const falloff = Math.max(0.3, 1 - dist / 130);
      const amp = power * falloff * weight;
      return {
        x: ((dx / dist) * amp).toFixed(1) + "px",
        y: ((dy / dist) * amp).toFixed(1) + "px",
        d: (dist * 0.0022).toFixed(3) + "s",
      };
    }
    const p2 = from(6.5, 86, 26);
    const p3 = from(50, 50, 46);
    return {
      "--p2x": p2.x,
      "--p2y": p2.y,
      "--p2d": p2.d,
      "--p3x": p3.x,
      "--p3y": p3.y,
      "--p3d": p3.d,
    } as CSSProperties;
  }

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

  /* Lực đẩy ultimate bằng Web Animations API: animate trực tiếp thuộc tính
     translate/rotate/scale (độc lập với CSS animation) nên hiệu ứng nền
     (bay, rơi, xoay, nhấp nháy...) không bị thay thế hay reset — vật thể
     không biến mất rồi đột ngột xuất hiện nữa. Đọc lực đẩy từ biến CSS
     --p2x/--p2y/--p2d (cú phóng từ lõi đèn) và --p3x/--p3y/--p3d (cú nổ
     từ giữa thẻ) đã tính theo khoảng cách + độ nặng riêng từng vật. */
  const blastAnims = useRef<Animation[]>([]);
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const rootEl = root;
    blastAnims.current.forEach((a) => a.cancel());
    blastAnims.current = [];
    const els = Array.from(
      root.querySelectorAll<HTMLElement>(
        ".blastable, .paper-crane, .lantern-cage, .auth-orbit, .auth-planet, .crane-path",
      ),
    );
    function readVars(el: HTMLElement, prefix: "p2" | "p3") {
      const cs = getComputedStyle(el);
      return {
        x: parseFloat(cs.getPropertyValue(`--${prefix}x`)) || 0,
        y: parseFloat(cs.getPropertyValue(`--${prefix}y`)) || 0,
        d: (parseFloat(cs.getPropertyValue(`--${prefix}d`)) || 0) * 1000,
      };
    }
    function springFrames(x: number, y: number): Keyframe[] {
      return [
        { translate: "0px 0px" },
        { translate: `${x.toFixed(1)}px ${y.toFixed(1)}px`, offset: 0.2 },
        { translate: `${(-x * 0.35).toFixed(1)}px ${(-y * 0.35).toFixed(1)}px`, offset: 0.5 },
        { translate: `${(x * 0.15).toFixed(1)}px ${(y * 0.15).toFixed(1)}px`, offset: 0.75 },
        { translate: "0px 0px" },
      ];
    }
    function pushAll(prefix: "p2" | "p3", duration: number) {
      els.forEach((el) => {
        const v = readVars(el, prefix);
        if (v.x === 0 && v.y === 0) return;
        const a = el.animate(springFrames(v.x, v.y), {
          duration,
          delay: v.d,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "none",
        });
        blastAnims.current.push(a);
      });
    }
    /* Sóng ánh sáng đi trước sóng đẩy (nhanh gần gấp đôi): vật nào sóng
       tới thì sáng lên rồi tối lại theo khoảng cách. Đọc filter gốc của
       từng vật (vd mây có blur) để giữ nguyên khi chớp sáng. */
    function flashAll(prefix: "p2" | "p3") {
      const flashEls = Array.from(
        rootEl.querySelectorAll<HTMLElement>(
          ".paper-crane, .auth-cloud, .auth-cloud-low, .lantern-cage, .lantern-sway, .auth-particle",
        ),
      );
      flashEls.forEach((el) => {
        const v = readVars(el, prefix);
        const baseFilter = getComputedStyle(el).filter;
        const base = baseFilter === "none" ? "" : baseFilter + " ";
        const peak = el.classList.contains("lantern-cage") ? 2.2 : 1.9;
        const a = el.animate(
          [
            { filter: `${base}brightness(1)` },
            { filter: `${base}brightness(${peak})`, offset: 0.35 },
            { filter: `${base}brightness(1)` },
          ],
          { duration: 350, delay: v.d * 0.55, easing: "ease-out", fill: "none" },
        );
        blastAnims.current.push(a);
      });
    }
    if (leaving) {
      els.forEach((el) => {
        const v = readVars(el, "p2");
        if (v.x === 0 && v.y === 0) return;
        const a = el.animate(
          [
            { translate: "0px 0px" },
            { translate: `${(-v.x * 0.28).toFixed(1)}px ${(-v.y * 0.28).toFixed(1)}px` },
          ],
          { duration: 700, easing: "ease-in", fill: "forwards" },
        );
        blastAnims.current.push(a);
      });
    } else if (blast === "launch") {
      pushAll("p2", 400);
      flashAll("p2");
      root.querySelectorAll<HTMLElement>(".paper-crane").forEach((el) => {
        blastAnims.current.push(
          el.animate(
            [
              { rotate: "0deg" },
              { rotate: "22deg", offset: 0.3 },
              { rotate: "-8deg", offset: 0.6 },
              { rotate: "0deg" },
            ],
            { duration: 500, easing: "ease-out", fill: "none" },
          ),
        );
      });
      root.querySelectorAll<HTMLElement>(".auth-orbit").forEach((el) => {
        blastAnims.current.push(
          el.animate(
            [
              { scale: "1 1" },
              { scale: "1.16 0.8", offset: 0.25 },
              { scale: "0.93 1.07", offset: 0.6 },
              { scale: "1 1" },
            ],
            { duration: 600, easing: "ease-out", fill: "none" },
          ),
        );
      });
    } else if (blast === "impact") {
      pushAll("p3", 1100);
      flashAll("p3");
      const halo = root.querySelector<HTMLElement>(".auth-halo-ring");
      if (halo) {
        blastAnims.current.push(
          halo.animate(
            [{ scale: "0.9" }, { scale: "1.12", offset: 0.3 }, { scale: "1" }],
            { duration: 1000, easing: "ease-out", fill: "none" },
          ),
        );
      }
    }
  }, [leaving, blast]);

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
      style={{ perspective: "900px" }}
    >
      <div className="auth-entrance-sweep" />
      <div className="auth-grid" />
      <div className="auth-planet" />
      <div className="auth-halo-ring">
        <span className="auth-halo-dot" />
      </div>
      {ORBS.map((o, i) => (
        <span
          key={`orb-${i}`}
          className="auth-orb-orbit blastable"
          style={{
            animationDuration: `${o.dur}s`,
            animationDirection: o.reverse ? "reverse" : "normal",
            animationDelay: `${o.delay}s`,
            ...pushVars(
              50 + 27 * Math.cos((i * 72 * Math.PI) / 180),
              50 + 43 * Math.sin((i * 72 * Math.PI) / 180),
              0.8,
            ),
          } as CSSProperties}
        >
          <span
            className="auth-orb"
            style={{
              width: o.size,
              height: o.size,
              marginLeft: -o.size / 2,
              top: -o.size / 2,
              background: `radial-gradient(circle at 35% 35%, #ffffff, ${o.color} 55%, transparent 100%)`,
              boxShadow: `0 0 14px ${o.color}`,
            }}
          />
        </span>
      ))}
      <svg className="crane-path" viewBox="0 0 100 100" preserveAspectRatio="none">
        <path
          d="M 10,62 C 6,35 8,16 14,12 C 25,6 60,5 78,9 C 86,12 89,20 88,30"
          fill="none"
          stroke="rgba(147,197,253,0.45)"
          strokeWidth="0.35"
          strokeDasharray="0.8 1.6"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      {CRANE_NODES.map((n, i) => (
        <span key={`cn-${i}`} className="crane-node" style={{ left: `${n.left}%`, top: `${n.top}%` }} />
      ))}
      {CRANES.map((c, i) => (
        <span
          key={`c-${i}`}
          className="paper-crane"
          style={{
            left: `${c.left}%`,
            top: `${c.top}%`,
            width: c.w,
            animationDuration: `${c.dur}s`,
            animationDelay: `${c.delay}s`,
            "--flap": `${c.flap}s`,
            "--bob": `${c.bob}s`,
            ...pushVars(10 + i * 19, 62 - i * 12, 1),
          } as CSSProperties}
        >
          <PaperCrane />
        </span>
      ))}
      {STARS.map((s, i) => (
        <span
          key={`s-${i}`}
          className="auth-star"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            animationDuration: `${s.dur}s`,
            animationDelay: `${s.delay}s`,
          }}
        />
      ))}
      <div className="auth-beam" />
      <div className="auth-clouds">
        <div
          className="auth-cloud blastable left-0 top-[12%] h-10 w-40"
          style={{ animationDuration: "55s", ...pushVars(50, 12, 1.2) } as CSSProperties}
        />
        <div
          className="auth-cloud blastable left-0 top-[22%] h-12 w-56"
          style={{ animationDuration: "75s", animationDelay: "-20s", ...pushVars(50, 22, 1.2) } as CSSProperties}
        />
        <div
          className="auth-cloud blastable left-0 top-[7%] h-9 w-32"
          style={{ animationDuration: "65s", animationDelay: "-40s", ...pushVars(50, 7, 1.2) } as CSSProperties}
        />
        {LOW_CLOUDS.map((c, i) => (
          <div
            key={`lc-${i}`}
            className="auth-cloud-low blastable left-0"
            style={{
              top: `${c.top}%`,
              width: c.w,
              height: c.h,
              animationDuration: `${c.dur}s`,
              animationDelay: `${c.delay}s`,
              ...pushVars(50, c.top, 1.2),
            } as CSSProperties}
          />
        ))}
      </div>
      <div
        className="auth-aurora left-[-10%] top-[-15%] h-[55vh] w-[55vh] bg-cyan-400/35"
        style={{ animationDuration: "26.3s" }}
      />
      <div
        className="auth-aurora bottom-[-20%] right-[-12%] h-[60vh] w-[60vh] bg-violet-400/35"
        style={{ animationDuration: "31.7s", animationDirection: "reverse" }}
      />
      <div
        className="absolute -left-20 -top-20 h-72 w-72 rounded-full bg-cyan-300/40 blur-3xl"
        style={{ animation: "float-soft 7s ease-in-out infinite" }}
      />
      <div
        className="absolute -bottom-24 -right-16 h-80 w-80 rounded-full bg-violet-300/40 blur-3xl"
        style={{ animation: "float-soft 8s ease-in-out infinite 1s" }}
      />
      <div
        className="absolute right-1/4 top-1/3 h-56 w-56 rounded-full bg-pink-300/30 blur-3xl"
        style={{ animation: "float-soft 9s ease-in-out infinite 2s" }}
      />
      {PARTICLES.map((p, i) => (
        <span
          key={`p-${i}`}
          className="auth-particle blastable"
          style={{
            left: `${p.left}%`,
            top: "105%",
            width: p.size,
            height: p.size,
            background: p.color,
            boxShadow: `0 0 8px ${p.color}`,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
            ...pushVars(p.left, 70, 1.6),
          } as CSSProperties}
        />
      ))}
      <span
        className="auth-cube blastable"
        style={{ left: "8%", top: "16%", width: 44, height: 44, animationDuration: "11s", ...pushVars(8, 16, 0.9) } as CSSProperties}
      >
        <span className="cube-face bg-cyan-400/40" />
        <span className="cube-face cube-face-back bg-violet-400/40" />
      </span>
      <span
        className="auth-cube blastable"
        style={{
          right: "9%",
          top: "22%",
          width: 34,
          height: 34,
          animationDuration: "14s",
          animationDirection: "reverse",
          ...pushVars(91, 22, 0.9),
        } as CSSProperties}
      >
        <span className="cube-face bg-violet-400/40" />
        <span className="cube-face cube-face-back bg-cyan-400/40" />
      </span>
      <span
        className="auth-cube blastable"
        style={{ left: "15%", bottom: "14%", width: 28, height: 28, animationDuration: "9s", animationDelay: "1s", ...pushVars(15, 86, 0.9) } as CSSProperties}
      >
        <span className="cube-face bg-pink-400/40" />
        <span className="cube-face cube-face-back bg-cyan-400/40" />
      </span>
      <div
        className="auth-orbit border-2 border-cyan-300/50"
        style={{ left: "10%", bottom: "10%", width: 150, height: 150, animationDuration: "16s", ...pushVars(10, 90, 0.7) } as CSSProperties}
      >
        <span
          className="absolute h-2.5 w-2.5 rounded-full bg-cyan-300"
          style={{ left: "calc(50% - 5px)", top: -5, boxShadow: "0 0 10px #22d3ee" }}
        />
      </div>
      <div
        className="auth-orbit border-2 border-violet-300/50"
        style={{
          right: "7%",
          top: "12%",
          width: 110,
          height: 110,
          animationDuration: "12s",
          animationDirection: "reverse",
          ...pushVars(93, 12, 0.7),
        } as CSSProperties}
      >
        <span
          className="absolute h-2 w-2 rounded-full bg-pink-300"
          style={{ left: "calc(50% - 4px)", top: -4, boxShadow: "0 0 10px #f0abfc" }}
        />
      </div>
      {BLINK_PIXELS.map((p, i) => (
        <span
          key={`b-${i}`}
          className="auth-pixel"
          style={{
            left: `${p.left}%`,
            top: `${p.top}%`,
            width: p.size,
            height: p.size,
            background: p.color,
            boxShadow: `0 0 8px ${p.color}`,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
      {FALL_PIXELS.map((p, i) => (
        <span
          key={`f-${i}`}
          className="auth-pixel-fall"
          style={{
            left: `${p.left}%`,
            top: 0,
            width: p.size,
            height: p.size,
            background: p.color,
            boxShadow: `0 0 8px ${p.color}`,
            animationDuration: `${p.dur}s`,
            animationDelay: `${p.delay}s`,
          }}
        />
      ))}
      {LANTERNS.map((l, i) => (
        <span
          key={`l-${i}`}
          className="auth-lantern blastable"
          style={{
            left: `${l.left}%`,
            width: l.size,
            animationDuration: `${l.dur}s`,
            animationDelay: `${l.delay}s`,
            ...pushVars(l.left, 80, 1.3),
          } as CSSProperties}
        >
          <span className="lantern-sway" style={{ animationDuration: `${l.sway}s` }}>
            <span className={`lantern-body ${l.color === "red" ? "lantern-red" : "lantern-gold"}`} />
            <span className="lantern-flame" />
          </span>
        </span>
      ))}
      {METEORS.map((m, i) => (
        <span
          key={`m-${i}`}
          className="auth-meteor"
          style={{ top: `${m.top}%`, right: `${m.right}%`, width: m.w, animationDelay: `${m.delay}s` }}
        />
      ))}
      <div className="auth-darken" />
      {!leaving && <div className="auth-shockwave" />}
      <div className="auth-lantern-flare" />
      <div className="auth-charge-glow" />
      {blast === "launch" && <div className="auth-flight-trail" />}
      {blast === "impact" && (
        <>
          <div className="auth-impact-converge" />
          <div className="auth-impact-ring auth-impact-ring-1" />
          <div className="auth-impact-ring auth-impact-ring-2" />
          <div className="auth-impact-ring auth-impact-ring-3" />
          <div className="auth-impact-flash" />
          <div className="auth-impact-refract" />
        </>
      )}
      <LanternCage leaving={leaving} />
    </div>
  );
}
