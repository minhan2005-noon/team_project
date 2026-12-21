"use client";

import { useEffect, useRef } from "react";

/* Nut giot kinh nuoc chuyen sang/toi cho trang quan tri.
   Trai = sang (ban ngay), phai = toi (hoang hon). Giot lao qua da, va cuoi
   thanh, hoi nguoc ro roi dinh dich; dap chi toe mot dot giot, khong vuong
   mien, khong keo soi dinh. Mat troi chi di thang xuong sau nui.
   Chi trinh bay: theme that do AdminPanel giu va luu localStorage. */

type Particle = {
  px: number; py: number; vx: number; vy: number; r: number;
  life: number; max: number; warm: boolean; film: boolean;
};
type Ripple = { px: number; r: number; max: number; life: number; warm: boolean };

const TRACK_W = 160;
const TRACK_H = 54;
const KNOB = 34;
const PAD = 9;
const MAX_X = TRACK_W - KNOB - PAD * 2;

const clamp = (n: number, a = 0, b = 1) => Math.max(a, Math.min(b, n));
const rand = (a: number, b: number) => a + Math.random() * (b - a);

function hexRgb(h: string): [number, number, number] {
  return [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
}
function lerpColor(a: string, b: string, t: number): string {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return `rgb(${A.map((n, i) => Math.round(n + (B[i] - n) * t)).join(",")})`;
}

export default function AdminThemeDropToggle({
  theme,
  onToggle,
}: {
  theme: "light" | "dark";
  onToggle: () => void;
}) {
  const rootRef = useRef<HTMLButtonElement>(null);
  const knobRef = useRef<HTMLSpanElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const sunRef = useRef<HTMLSpanElement>(null);
  const skySunsetRef = useRef<HTMLSpanElement>(null);
  const starsRef = useRef<HTMLSpanElement>(null);
  const trailRef = useRef<HTMLSpanElement>(null);
  const shadowRef = useRef<HTMLSpanElement>(null);
  const causticRef = useRef<HTMLSpanElement>(null);
  const landRef = useRef<SVGSVGElement>(null);

  const stateRef = useRef({
    x: theme === "dark" ? 1 : 0,
    v: 0,
    target: theme === "dark" ? 1 : 0,
    wob: 0,
    wobV: 0,
    arrived: true,
    journeyFrom: theme === "dark" ? 1 : 0,
    wet: 0,
    spawnAcc: 0,
    particles: [] as Particle[],
    ripples: [] as Ripple[],
    raf: 0,
    last: 0,
    mounted: false,
  });

  useEffect(() => {
    const s = stateRef.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const nextTarget = theme === "dark" ? 1 : 0;

    const knobPx = () => PAD + clamp(s.x) * MAX_X;
    const waterCol = (a: number) =>
      clamp(s.x) > 0.5 ? `rgba(251,146,60,${a})` : `rgba(56,189,248,${a})`;

    function addDrop(px: number, py: number, vx: number, vy: number, r: number, life: number) {
      s.particles.push({ px, py, vx, vy, r, life, max: life, warm: clamp(s.x) > 0.5, film: false });
      if (s.particles.length > 320) s.particles.splice(0, s.particles.length - 320);
    }
    function addRipple(px: number, big: boolean) {
      s.ripples.push({ px, r: big ? 8 : 3, max: big ? 58 : 20, life: big ? 0.9 : 0.5, warm: clamp(s.x) > 0.5 });
    }
    function burst(side: number, impact: number) {
      const cx = side > 0 ? TRACK_W - 9 : 9;
      const inward = side > 0 ? -1 : 1;
      const power = 1.35;
      const n = Math.round((70 + impact * 38) * power);
      for (let i = 0; i < n; i++) {
        const ang = rand(-1.35, 1.35);
        const sp = rand(70, 340) * power * (0.55 + impact * 0.5);
        const big = Math.random() < 0.15;
        addDrop(cx + rand(-2, 2), TRACK_H / 2 + rand(-14, 14),
          inward * Math.cos(ang) * sp, Math.sin(ang) * sp - 60,
          big ? rand(2.2, 3.6) : rand(0.8, 2.4), rand(0.5, 1.05));
      }
      for (let i = 0; i < Math.round(16 * power); i++) {
        addDrop(cx, TRACK_H / 2 + rand(-5, 5), inward * rand(170, 340) * power,
          rand(-100, -20), rand(1, 2.2), rand(0.45, 0.8));
      }
      for (let i = 0; i < Math.round(28 * power); i++) {
        const ang = rand(-1.5, 1.5);
        const sp = rand(120, 400) * power;
        addDrop(cx, TRACK_H / 2 + rand(-15, 15), inward * Math.cos(ang) * sp,
          Math.sin(ang) * sp - 40, rand(0.5, 1.1), rand(0.3, 0.6));
      }
      addRipple(cx, true);
      window.setTimeout(() => addRipple(cx, true), 110);
      window.setTimeout(() => addRipple(cx, false), 220);
    }
    function shed(dt: number) {
      if (s.arrived) return;
      const speed = Math.abs(s.v);
      if (speed < 0.45) return;
      s.spawnAcc += speed * dt * 44;
      const dir = s.v > 0 ? 1 : -1;
      const px = knobPx();
      while (s.spawnAcc >= 1) {
        s.spawnAcc -= 1;
        addDrop(px + (dir > 0 ? rand(0, 7) : rand(KNOB - 7, KNOB)),
          TRACK_H / 2 + rand(-10, 10), -dir * rand(14, 55) - s.v * 26,
          rand(-30, 30), rand(0.8, 2.1), rand(0.4, 0.75));
      }
    }
    function coalesce() {
      for (let i = 0; i < s.particles.length; i++) {
        const a = s.particles[i];
        if (!a) continue;
        for (let j = i + 1; j < s.particles.length; j++) {
          const b = s.particles[j];
          if (!b) continue;
          if (Math.hypot(a.px - b.px, a.py - b.py) < (a.r + b.r) * 0.86) {
            const m1 = a.r * a.r;
            const m2 = b.r * b.r;
            const m = m1 + m2;
            a.px = (a.px * m1 + b.px * m2) / m;
            a.py = (a.py * m1 + b.py * m2) / m;
            a.vx = (a.vx * m1 + b.vx * m2) / m;
            a.vy = (a.vy * m1 + b.vy * m2) / m;
            a.r = Math.min(4.4, Math.sqrt(m));
            a.life = Math.max(a.life, b.life);
            a.max = Math.max(a.max, b.max);
            s.particles.splice(j, 1);
            j -= 1;
          }
        }
      }
    }
    function updateDrops(dt: number) {
      for (const d of s.particles) {
        d.life -= dt;
        if (d.film) {
          d.vx *= Math.exp(-3.2 * dt);
          d.px += d.vx * dt;
          d.py = TRACK_H - 4 - d.r * 0.5;
          continue;
        }
        d.vy += 640 * dt;
        d.vx *= Math.exp(-0.12 * dt);
        d.px += d.vx * dt;
        d.py += d.vy * dt;
        if (d.py > TRACK_H - 5 - d.r) {
          d.py = TRACK_H - 5 - d.r;
          if (Math.abs(d.vy) > 150) {
            d.vy *= -0.3;
            d.vx *= 0.78;
            if (Math.random() < 0.3) addRipple(d.px, false);
          } else {
            d.film = true;
            d.vy = 0;
            d.life = Math.max(d.life, 0.6);
            addRipple(d.px, false);
          }
        }
        if (d.py < 3 + d.r) { d.py = 3 + d.r; d.vy = Math.abs(d.vy) * 0.3; }
        if (d.px < 3 + d.r) { d.px = 3 + d.r; d.vx = Math.abs(d.vx) * 0.4; }
        if (d.px > TRACK_W - 3 - d.r) { d.px = TRACK_W - 3 - d.r; d.vx = -Math.abs(d.vx) * 0.4; }
      }
      coalesce();
      s.particles = s.particles.filter((d) => d.life > 0);
      for (const r of s.ripples) { r.r += 80 * dt; r.life -= dt; }
      s.ripples = s.ripples.filter((r) => r.life > 0 && r.r < r.max + 24);
    }
    function drawDrops() {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      if (canvas.width !== Math.round(TRACK_W * dpr)) {
        canvas.width = TRACK_W * dpr;
        canvas.height = TRACK_H * dpr;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, TRACK_W, TRACK_H);
      const cx = knobPx() + KNOB / 2;
      if (s.wet > 0.01) {
        const x1 = PAD + s.journeyFrom * MAX_X + KNOB / 2;
        const left = Math.min(x1, cx);
        const w = Math.abs(cx - x1);
        ctx.fillStyle = waterCol(0.14 * s.wet);
        ctx.beginPath();
        ctx.roundRect(left, TRACK_H - 12, Math.max(w, 3), 6, 3);
        ctx.fill();
      }
      for (const r of s.ripples) {
        const a = clamp(r.life / 0.9) * 0.55 * (1 - r.r / (r.max + 24));
        ctx.strokeStyle = r.warm ? `rgba(251,146,60,${a})` : `rgba(125,211,252,${a})`;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.ellipse(r.px, TRACK_H - 5, r.r, r.r * 0.24, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      for (const d of s.particles) {
        const a = clamp(d.life / d.max) * 0.92;
        const sp = Math.hypot(d.vx, d.vy);
        const len = 1 + Math.min(1.6, sp / 170);
        ctx.save();
        ctx.translate(d.px, d.py);
        if (d.film) ctx.scale(1.7, 0.48);
        else {
          ctx.rotate(Math.atan2(d.vy, d.vx));
          ctx.scale(len, 1 / Math.sqrt(len));
        }
        ctx.beginPath();
        ctx.arc(0, 0, d.r, 0, Math.PI * 2);
        ctx.fillStyle = d.warm ? `rgba(251,146,60,${a})` : `rgba(56,189,248,${a})`;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-d.r * 0.32, -d.r * 0.36, d.r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${a * 0.95})`;
        ctx.fill();
        ctx.restore();
      }
    }
    function render() {
      const p = clamp(s.x);
      const px = knobPx();
      const knob = knobRef.current;
      if (knob) {
        const speed = Math.abs(s.v);
        const stretch = Math.min(0.07, speed * 0.04);
        knob.style.left = `${px}px`;
        knob.style.transform =
          `rotate(${clamp(s.v * 2.6, -6, 6)}deg) ` +
          `scale(${1 + stretch + clamp(s.wob, -0.5, 0.5) * 0.06}, ${1 - stretch * 0.42 - clamp(s.wob, -0.5, 0.5) * 0.05})`;
        knob.style.borderRadius =
          `${50 + s.wob * 12}% ${50 - s.wob * 12}% ${50 + s.wob * 7}% ${50 - s.wob * 7}% / ` +
          `${50 - s.wob * 9}% ${50 + s.wob * 9}% ${50 - s.wob * 9}% ${50 + s.wob * 9}%`;
        knob.style.setProperty("--hx", `${clamp(-s.v * 3, -4, 4)}px`);
        knob.style.setProperty("--hy", `${clamp(s.wob * 4, -3, 3)}px`);
        knob.dataset.warm = p > 0.5 ? "1" : "0";
      }
      if (skySunsetRef.current) skySunsetRef.current.style.opacity = String(p);
      if (starsRef.current) {
        const t = clamp((p - 0.55) / 0.45);
        starsRef.current.style.opacity = String(t * t * (3 - 2 * t) * 0.9);
      }
      if (sunRef.current) {
        /* Mat troi chi di thang xuong sau nui, khong chay theo nut. */
        sunRef.current.style.transform = `translateY(${p * 34}px) scale(${1 + p * 0.16})`;
        sunRef.current.dataset.warm = p > 0.4 ? "1" : "0";
      }
      const land = landRef.current;
      if (land) {
        land.querySelectorAll<SVGElement>("[data-day]").forEach((el) => {
          el.setAttribute("fill", lerpColor(el.dataset.day || "#000", el.dataset.dusk || "#000", p));
        });
        const layers: Array<[string, number]> = [
          ["far", -3], ["mid", -6], ["near", -10], ["fore", -15],
        ];
        for (const [name, shift] of layers) {
          const g = land.querySelector<SVGGElement>(`[data-layer="${name}"]`);
          if (g) g.setAttribute("transform", `translate(${p * shift} 0)`);
        }
      }
      const dir = s.v >= 0 ? 1 : -1;
      const speed = Math.abs(s.v);
      if (trailRef.current) {
        const tw = Math.min(92, 20 + speed * 92);
        trailRef.current.style.width = `${tw}px`;
        trailRef.current.style.left =
          `${clamp(dir > 0 ? px + KNOB / 2 - tw : px + KNOB / 2, 2, TRACK_W - tw - 2)}px`;
        trailRef.current.style.opacity = String(Math.min(0.75, speed * 1.3));
        trailRef.current.dataset.dir = dir > 0 ? "r" : "l";
      }
      if (shadowRef.current) {
        shadowRef.current.style.left =
          `${clamp(px - 1 - dir * Math.min(10, speed * 11), 6, TRACK_W - 42)}px`;
        shadowRef.current.style.transform = `scaleX(${1 + Math.min(0.3, speed * 0.32)})`;
        shadowRef.current.style.opacity = String(0.62 - Math.min(1, speed * 0.55) * 0.18);
      }
      if (causticRef.current) {
        causticRef.current.style.left =
          `${clamp(px + 2 + dir * Math.min(5, speed * 6), 6, TRACK_W - 38)}px`;
        causticRef.current.style.transform = `scaleX(${1 + Math.min(0.3, speed * 0.32)})`;
        causticRef.current.style.opacity = String(0.6 + Math.min(1, speed * 0.55) * 0.36);
      }
      drawDrops();
    }
    function step(t: number) {
      if (!s.last) s.last = t;
      const dt = Math.min(0.032, (t - s.last) / 1000);
      s.last = t;
      s.v += (96 * (s.target - s.x) - 6.9 * s.v) * dt;
      s.x += s.v * dt;
      if (s.x > 1) {
        s.x = 1;
        if (s.v > 0) {
          if (!s.arrived) { burst(1, Math.min(1.5, s.v)); s.arrived = true; }
          s.wobV -= s.v * 9.5;
          s.v = -s.v * 0.36;
        }
      }
      if (s.x < 0) {
        s.x = 0;
        if (s.v < 0) {
          if (!s.arrived) { burst(-1, Math.min(1.5, -s.v)); s.arrived = true; }
          s.wobV += s.v * 9.5;
          s.v = -s.v * 0.36;
        }
      }
      s.wobV += (-210 * s.wob - 4.2 * s.wobV) * dt;
      s.wob += s.wobV * dt;
      if (s.arrived) s.wet = Math.max(0, s.wet - dt * 0.3);
      shed(dt);
      updateDrops(dt);
      render();
      if (
        Math.abs(s.target - s.x) < 0.0012 && Math.abs(s.v) < 0.012 &&
        Math.abs(s.wob) < 0.01 && s.particles.length === 0 &&
        s.ripples.length === 0 && s.wet <= 0.01
      ) {
        s.x = s.target;
        s.v = 0;
        s.wob = 0;
        s.wobV = 0;
        render();
        s.raf = 0;
        s.last = 0;
        return;
      }
      s.raf = requestAnimationFrame(step);
    }

    if (!s.mounted || reduced) {
      /* Lan dau (ke ca khoi phuc tu localStorage) va reduced-motion:
         dat thang vao dich, khong toe giot. */
      s.mounted = true;
      s.x = nextTarget;
      s.target = nextTarget;
      s.journeyFrom = nextTarget;
      s.v = 0;
      s.wob = 0;
      s.wobV = 0;
      s.arrived = true;
      s.particles = [];
      s.ripples = [];
      s.wet = 0;
      render();
      return;
    }
    if (nextTarget !== s.target) {
      s.target = nextTarget;
      s.journeyFrom = s.x;
      s.arrived = false;
      s.wet = 1;
      s.spawnAcc = 0;
      s.last = 0;
      if (!s.raf) s.raf = requestAnimationFrame(step);
    } else {
      render();
    }
  }, [theme]);

  useEffect(() => {
    const s = stateRef.current;
    return () => {
      if (s.raf) cancelAnimationFrame(s.raf);
      s.raf = 0;
    };
  }, []);

  const dark = theme === "dark";
  return (
    <button
      ref={rootRef}
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label={dark ? "Chuyển quản trị sang hiển thị sáng" : "Chuyển quản trị sang hiển thị tối"}
      title={dark ? "Hiển thị sáng" : "Hiển thị tối"}
      className="admin-drop-toggle"
      onClick={onToggle}
    >
      <span className="admin-drop-scene" aria-hidden="true">
      <span className="admin-drop-sky admin-drop-sky-day" aria-hidden="true" />
      <span ref={skySunsetRef} className="admin-drop-sky admin-drop-sky-sunset" aria-hidden="true" />
      <span ref={starsRef} className="admin-drop-stars" aria-hidden="true" />
      <span ref={sunRef} className="admin-drop-sun" aria-hidden="true" />
      <svg
        ref={landRef}
        className="admin-drop-land"
        viewBox="0 0 320 100"
        preserveAspectRatio="xMidYMax slice"
        aria-hidden="true"
      >
        <g data-layer="far">
          <path d="M-30 100 L-30 58 L28 32 L66 52 L112 16 L156 50 L204 12 L252 50 L296 26 L350 52 L350 100 Z" data-day="#a5c8e8" data-dusk="#6d5aa8" />
          <path d="M112 16 L156 50 L128 50 L112 32 Z M204 12 L252 50 L222 50 L204 30 Z" data-day="#7fa8cf" data-dusk="#4c3a7d" opacity=".75" />
          <path d="M98 30 L112 16 L127 31 L117 26 L111 34 L104 25 Z M189 27 L204 12 L220 28 L210 23 L203 31 L196 22 Z" data-day="#ffffff" data-dusk="#fda4af" />
        </g>
        <g data-layer="mid">
          <path d="M-30 100 L-30 74 L44 42 L88 66 L140 30 L192 68 L244 36 L296 70 L350 46 L350 100 Z" data-day="#4f86a8" data-dusk="#43307a" />
          <path d="M140 30 L192 68 L160 68 L140 46 Z M244 36 L296 70 L264 70 L244 52 Z" data-day="#35627f" data-dusk="#2c1e57" opacity=".8" />
          <path d="M127 43 L140 30 L154 44 L145 40 L139 47 L133 39 Z" data-day="#f8fafc" data-dusk="#fb7185" />
        </g>
        <g data-layer="near">
          <path d="M-30 100 L-30 84 Q60 62 140 78 T350 80 L350 100 Z" data-day="#2e7d5b" data-dusk="#241447" />
          <path d="M196 76 Q208 86 198 100 L220 100 Q212 88 222 78 Q208 70 196 76 Z" data-day="#7dd3fc" data-dusk="#fb923c" opacity=".82" />
        </g>
        <g data-layer="fore">
          <path d="M-30 100 L-30 90 Q50 72 120 92 Q160 100 200 100 Z" data-day="#14532d" data-dusk="#120826" />
          <path d="M350 100 L350 88 Q280 70 230 92 Q200 100 170 100 Z" data-day="#14532d" data-dusk="#120826" />
        </g>
      </svg>
      <span ref={trailRef} className="admin-drop-trail" aria-hidden="true" />
      <span ref={shadowRef} className="admin-drop-shadow" aria-hidden="true" />
      <span ref={causticRef} className="admin-drop-caustic" aria-hidden="true" />
      </span>
      <span ref={knobRef} className="admin-drop-knob" aria-hidden="true">
        <span className="admin-drop-core" />
        <span className="admin-drop-crescent" />
        <span className="admin-drop-bubble b1" />
        <span className="admin-drop-bubble b2" />
        <span className="admin-drop-bubble b3" />
        <svg className="admin-drop-icon" viewBox="0 0 48 48" aria-hidden="true">
          <circle cx="32" cy="14" r="6" fill="#facc15" />
          <path d="M4 40 L18 18 L26 30 L33 20 L44 40 Z" fill="#075985" opacity=".9" />
          <path d="M14.5 24 L18 18 L21.8 24.4 L19.4 22.8 L17.8 25 L16.2 22.6Z" fill="#fff" />
        </svg>
      </span>
      <canvas ref={canvasRef} className="admin-drop-canvas" aria-hidden="true" />
    </button>
  );
}
