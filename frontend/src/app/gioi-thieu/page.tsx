"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

/* Trang giới thiệu: 6 thẻ quay vòng tròn 3D, cuộn mượt, con trỏ liquid trong suốt.
   - Vòng 3D: 6 thẻ xếp thành vòng tròn, tự xoay chậm; bấm thẻ / mũi tên / chấm
     để xoay tới thẻ đó (xoay theo đường ngắn nhất, có quán tính).
   - Cuộn xuống: từng section hiện dần mượt (IntersectionObserver).
   - Con trỏ: hình tròn liquid trong suốt bám theo chuột (chỉ trên chuột thật). */

const CARDS = [
  {
    num: "01",
    title: "Báo điểm ngập",
    desc: "Thấy đường ngập, bấm ghim ngay lên bản đồ, nhập mức nước và chụp ảnh. Chỉ mất vài giây.",
    accent: "#ef4444",
    icon: "pin",
  },
  {
    num: "02",
    title: "Bản đồ trực tiếp",
    desc: "Điểm ngập hiện ngay cho mọi người thấy. Điểm càng cũ càng mờ dần theo thời gian.",
    accent: "#22d3ee",
    icon: "live",
  },
  {
    num: "03",
    title: "Xác minh cộng đồng",
    desc: "Người đi đường bấm Đúng hoặc Sai. Báo cáo được nhiều người xác nhận sẽ tin cậy hơn.",
    accent: "#10b981",
    icon: "verify",
  },
  {
    num: "04",
    title: "Tìm đường tránh ngập",
    desc: "Nhập điểm đi và điểm đến, app tìm đường ít ngập nhất, so sánh đi xe và đi bộ.",
    accent: "#8b5cf6",
    icon: "route",
  },
  {
    num: "05",
    title: "Quán ăn gần đó",
    desc: "Quán ăn, cafe quanh chỗ ngập hiện ngay trên bản đồ, bấm là chỉ đường tới đó.",
    accent: "#f59e0b",
    icon: "eatery",
  },
  {
    num: "06",
    title: "Ảnh thật theo vùng",
    desc: "Ảnh ngập thật của từng vùng, không phải ảnh ngẫu nhiên — đúng vùng, đúng thực tế.",
    accent: "#ec4899",
    icon: "photo",
  },
];

const STEPS = [
  { n: "1", t: "Thấy ngập", d: "Người đi đường thấy đường ngập." },
  { n: "2", t: "Báo lên bản đồ", d: "Bấm ghim, nhập mức nước, chụp ảnh." },
  { n: "3", t: "Cộng đồng xác minh", d: "Người khác bấm Đúng hoặc Sai." },
  { n: "4", t: "Mọi người tránh", d: "Bản đồ hiện điểm ngập, tìm đường vòng." },
];

const TEAM = [
  { name: "Ân", role: "Frontend — giao diện + bản đồ" },
  { name: "Phát", role: "Auth + Backend — đăng nhập, CRUD" },
  { name: "Quân", role: "Database — schema + Neon" },
  { name: "Tuấn", role: "AI — lọc báo cáo sai" },
  { name: "Ngọc", role: "Deploy + Môi trường" },
];

function CardIcon({ kind }: { kind: string }) {
  const common = {
    width: 40,
    height: 40,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (kind === "pin")
    return (
      <svg {...common}>
        <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    );
  if (kind === "live")
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="2" fill="currentColor" stroke="none" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="10" opacity="0.5" />
      </svg>
    );
  if (kind === "verify")
    return (
      <svg {...common}>
        <path d="M20 6L9 17l-5-5" />
      </svg>
    );
  if (kind === "route")
    return (
      <svg {...common}>
        <path d="M4 19C8 12 10 8 14 6c2-1 4 0 6-2" />
        <circle cx="4" cy="19" r="2" />
        <circle cx="20" cy="4" r="2" />
      </svg>
    );
  if (kind === "eatery")
    return (
      <svg {...common}>
        <path d="M5 8h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4V8z" />
        <path d="M16 9h2a2 2 0 0 1 0 4h-2" />
      </svg>
    );
  return (
    <svg {...common}>
      <rect x="3" y="5" width="18" height="14" rx="2" />
      <circle cx="9" cy="10" r="1.6" />
      <path d="M3 17l5-4 4 3 4-3 5 4" />
    </svg>
  );
}

/* Section hiện dần khi cuộn tới. */
function Reveal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const en of entries) {
          if (en.isIntersecting) {
            el.classList.add("is-visible");
            io.disconnect();
          }
        }
      },
      { threshold: 0.15 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={ref} className={"reveal " + className}>
      {children}
    </div>
  );
}

export default function GioiThieuPage() {
  const ringRef = useRef<HTMLDivElement>(null);
  const angleRef = useRef(0);
  const targetRef = useRef<number | null>(null);
  const pausedRef = useRef(false);
  const resumeAtRef = useRef(0);
  const lastIdxRef = useRef(0);
  const [activeIdx, setActiveIdx] = useState(0);

  const cursorRef = useRef<HTMLDivElement>(null);
  const trailRef = useRef<HTMLDivElement>(null);

  /* Chuyển trang về bản đồ: trang giới thiệu thu nhỏ + mờ dần rồi mới chuyển;
     tới từ bản đồ thì trang giới thiệu phóng to dần hiện ra. */
  const router = useRouter();
  const [pageLeaving, setPageLeaving] = useState(false);
  const [pageEntering, setPageEntering] = useState(false);
  /* Ref chống StrictMode gọi effect 2 lần lúc mount: lần 1 đã đọc + xóa cờ
     sessionStorage và đặt timeout, lần 2 mà chạy lại thì không còn cờ nên
     pageEntering kẹt true mãi — con trỏ liquid bị ẩn vĩnh viễn. */
  const enteringHandledRef = useRef(false);
  useEffect(() => {
    if (enteringHandledRef.current) return;
    enteringHandledRef.current = true;
    let flag = false;
    try {
      flag = window.sessionStorage.getItem("pageEnter") === "zoom-in";
      window.sessionStorage.removeItem("pageEnter");
    } catch {
      flag = false;
    }
    if (!flag) return;
    setPageEntering(true);
    window.setTimeout(() => setPageEntering(false), 600);
  }, []);
  function goToMap(e?: React.MouseEvent) {
    if (e) e.preventDefault();
    if (pageLeaving) return;
    setPageLeaving(true);
    try {
      window.sessionStorage.setItem("pageEnter", "zoom-in");
    } catch {
      /* bỏ qua nếu không ghi được sessionStorage */
    }
    window.setTimeout(() => {
      router.push("/");
    }, 500);
  }

  /* Cuộn mượt cho link neo trong trang. */
  useEffect(() => {
    const prev = document.documentElement.style.scrollBehavior;
    document.documentElement.style.scrollBehavior = "smooth";
    return () => {
      document.documentElement.style.scrollBehavior = prev;
    };
  }, []);

  /* Vòng 3D: tự xoay chậm; bấm thẻ/mũi tên thì xoay tới thẻ đó theo đường ngắn nhất. */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(now - last, 50);
      last = now;
      const ring = ringRef.current;
      if (ring) {
        if (targetRef.current !== null) {
          const diff = targetRef.current - angleRef.current;
          angleRef.current += diff * 0.08;
          if (Math.abs(diff) < 0.1) {
            angleRef.current = targetRef.current;
            targetRef.current = null;
            resumeAtRef.current = now + 3000;
          }
        } else if (!pausedRef.current && now >= resumeAtRef.current) {
          angleRef.current += (dt / 1000) * 6;
        }
        ring.style.transform = "rotateY(" + angleRef.current + "deg)";
        const idx = ((-Math.round(angleRef.current / 60)) % 6 + 6) % 6;
        if (idx !== lastIdxRef.current) {
          lastIdxRef.current = idx;
          setActiveIdx(idx);
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  /* Con trỏ liquid trong suốt bám theo chuột (chỉ trên chuột thật). */
  useEffect(() => {
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const cursor = cursorRef.current;
    const trail = trailRef.current;
    if (!cursor || !trail) return;
    let mx = window.innerWidth / 2;
    let my = window.innerHeight / 2;
    let cx = mx;
    let cy = my;
    let tx = mx;
    let ty = my;
    const onMove = (e: MouseEvent) => {
      mx = e.clientX;
      my = e.clientY;
    };
    const onOver = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      cursor.classList.toggle("is-hover", !!t?.closest("a, button"));
    };
    let raf = 0;
    const tick = () => {
      cx += (mx - cx) * 0.35;
      cy += (my - cy) * 0.35;
      tx += (mx - tx) * 0.14;
      ty += (my - ty) * 0.14;
      cursor.style.transform = "translate(" + cx + "px, " + cy + "px) translate(-50%, -50%)";
      trail.style.transform = "translate(" + tx + "px, " + ty + "px) translate(-50%, -50%)";
      raf = requestAnimationFrame(tick);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseover", onOver);
    raf = requestAnimationFrame(tick);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseover", onOver);
      cancelAnimationFrame(raf);
    };
  }, []);

  function goToCard(i: number) {
    const desired = -i * 60;
    const cur = angleRef.current;
    const delta = (((desired - cur) % 360) + 540) % 360 - 180;
    targetRef.current = cur + delta;
    setActiveIdx(i);
  }

  function step(dir: 1 | -1) {
    /* next: xoay -60 để thẻ kế tiếp lên trước; prev: +60. */
    targetRef.current = angleRef.current + (dir === 1 ? -60 : 60);
  }

  return (
    <div
      className={
        "intro-page" +
        (pageLeaving ? " page-leaving" : "") +
        (pageEntering ? " page-entering" : "")
      }
    >
      <div ref={cursorRef} className="liquid-cursor" aria-hidden="true" />
      <div ref={trailRef} className="liquid-cursor-trail" aria-hidden="true" />

      <header className="mx-auto flex w-full max-w-6xl items-center gap-3 px-4 pt-5">
        <Link href="/" onClick={goToMap} className="flex items-center gap-2">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-cyan-400 text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.5)]">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
            </svg>
          </span>
          <span className="text-base font-extrabold tracking-tight text-white">Bản đồ ngập</span>
        </Link>
        <span className="ml-auto flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-full border border-white/20 px-4 py-2 text-sm font-semibold text-slate-200 hover:bg-white/10"
          >
            Đăng nhập
          </Link>
          <Link
            href="/"
            onClick={goToMap}
            className="rounded-full bg-cyan-400 px-4 py-2 text-sm font-bold text-slate-950 shadow-[0_0_20px_rgba(34,211,238,0.45)] hover:bg-cyan-300"
          >
            Mở bản đồ
          </Link>
        </span>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4">
        <section className="pb-10 pt-10 text-center lg:pt-14">
          <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-cyan-300">
            Việt Nam — do người dân báo
          </p>
          <h1 className="mx-auto mt-3 max-w-3xl text-4xl font-extrabold leading-tight text-white lg:text-6xl">
            Biết đường nào ngập,
            <span className="bg-gradient-to-r from-cyan-300 via-sky-400 to-violet-400 bg-clip-text text-transparent">
              {" "}
              trước khi đi.
            </span>
          </h1>
          <div
            className="intro-ring-scene"
            onMouseEnter={() => {
              pausedRef.current = true;
            }}
            onMouseLeave={() => {
              pausedRef.current = false;
            }}
          >
            <div ref={ringRef} className="intro-ring">
              {CARDS.map((c, i) => (
                <button
                  key={c.num}
                  type="button"
                  onClick={() => goToCard(i)}
                  aria-label={"Thẻ " + c.num + ": " + c.title}
                  className="intro-ring-card"
                  style={{ "--i": i, "--accent": c.accent } as CSSProperties}
                >
                  <span
                    className="flex h-14 w-14 items-center justify-center rounded-2xl"
                    style={{ color: c.accent, background: c.accent + "22", boxShadow: "0 0 24px " + c.accent + "44" }}
                  >
                    <CardIcon kind={c.icon} />
                  </span>
                  <span className="mt-4 block text-xs font-extrabold tracking-widest" style={{ color: c.accent }}>
                    {c.num}
                  </span>
                  <span className="mt-1 block text-lg font-extrabold leading-snug text-white">{c.title}</span>
                  <span className="mt-2 block text-sm leading-relaxed text-slate-300">{c.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Thẻ trước"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-lg font-bold text-slate-200 hover:bg-white/10"
            >
              ←
            </button>
            <div className="flex items-center gap-2">
              {CARDS.map((c, i) => (
                <button
                  key={c.num}
                  type="button"
                  onClick={() => goToCard(i)}
                  aria-label={"Tới thẻ " + c.title}
                  className={
                    "h-2.5 rounded-full transition-all " +
                    (i === activeIdx
                      ? "w-7 bg-cyan-400 shadow-[0_0_10px_rgba(34,211,238,0.8)]"
                      : "w-2.5 bg-slate-600 hover:bg-slate-400")
                  }
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Thẻ sau"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-white/20 text-lg font-bold text-slate-200 hover:bg-white/10"
            >
              →
            </button>
          </div>
          <a
            href="#quy-trinh"
            className="mx-auto mt-8 flex w-max flex-col items-center gap-1 text-xs font-semibold text-slate-300"
          >
            Cuộn xuống để xem thêm
            <span className="intro-scroll-hint text-base leading-none text-cyan-300">↓</span>
          </a>
        </section>

        <Reveal>
          <section id="quy-trinh" className="scroll-mt-8 py-12">
            <h2 className="text-center text-2xl font-extrabold text-white lg:text-3xl">Quy trình 4 bước</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-slate-300">
              Từ lúc thấy ngập tới lúc mọi người tránh được — chỉ qua 4 bước đơn giản.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <div
                  key={s.n}
                  className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur transition hover:border-cyan-400/40 hover:bg-white/10"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-cyan-400 text-base font-extrabold text-slate-950 shadow-[0_0_16px_rgba(34,211,238,0.5)]">
                    {s.n}
                  </span>
                  <h3 className="mt-3 text-base font-extrabold text-white">{s.t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-slate-300">{s.d}</p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12">
            <h2 className="text-center text-2xl font-extrabold text-white lg:text-3xl">Vì sao tin được?</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-slate-300">
              Dữ liệu do người dân báo nên cần lọc — app dùng 3 lớp để giữ độ tin cậy.
            </p>
            <div className="mt-8 grid gap-4 md:grid-cols-3">
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
                <h3 className="text-base font-extrabold text-white">Xác minh Đúng / Sai</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">
                  Người đi đường khác bấm xác nhận. Báo cáo bị nhiều người đánh sai sẽ bị hạ độ tin cậy.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
                <h3 className="text-base font-extrabold text-white">Ảnh thật theo vùng</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">
                  Mỗi điểm ngập gắn ảnh thật của vùng đó, không phải ảnh ngẫu nhiên — đúng vùng, đúng thực tế.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur">
                <h3 className="text-base font-extrabold text-white">Điểm cũ tự mờ dần</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-300">
                  Điểm ngập càng cũ càng mờ trên bản đồ, để người xem luôn thấy tình hình mới nhất.
                </p>
              </div>
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12">
            <h2 className="text-center text-2xl font-extrabold text-white lg:text-3xl">Nhóm thực hiện</h2>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              {TEAM.map((m) => (
                <div
                  key={m.name}
                  className="w-44 rounded-2xl border border-white/10 bg-white/5 p-5 text-center backdrop-blur"
                >
                  <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-gradient-to-br from-cyan-400 to-violet-500 text-lg font-extrabold text-slate-950">
                    {m.name.charAt(0)}
                  </span>
                  <p className="mt-3 text-base font-extrabold text-white">{m.name}</p>
                  <p className="mt-1 text-xs leading-relaxed text-slate-300">{m.role}</p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

      </main>

      <footer className="border-t border-white/10 py-6 text-center text-xs text-slate-400">
        Bản đồ điểm ngập do người dân báo — Đồ án nhóm PHY10615.
      </footer>
    </div>
  );
}
