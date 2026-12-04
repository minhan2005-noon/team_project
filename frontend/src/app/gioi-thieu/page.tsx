"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import DropMascot from "@/components/DropMascot";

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
    accent: "#0ea5e9",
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
    accent: "#0284c7",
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
    accent: "#ea580c",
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
  { name: "Ân", role: "Phụ trách giao diện và điều hành nhóm", accent: "#0ea5e9" },
  { name: "Phát", role: "Phụ trách phần chạy phía sau (máy chủ, đăng nhập)", accent: "#0284c7" },
  { name: "Quân", role: "Phụ trách lưu trữ dữ liệu", accent: "#10b981" },
  { name: "Tuấn", role: "Phụ trách trí tuệ nhân tạo và trợ lý chat", accent: "#f59e0b" },
  { name: "Ngọc", role: "Phụ trách triển khai, môi trường và kiểm thử", accent: "#ea580c" },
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
          <span className="logo-mark flex h-9 w-9 items-center justify-center rounded-xl text-white">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M12 2s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z" />
            </svg>
          </span>
          <span className="text-base font-extrabold tracking-tight text-ink">Bản đồ ngập</span>
        </Link>
        <span className="ml-auto flex items-center gap-2">
          <Link
            href="/login"
            className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-white"
          >
            Quản trị
          </Link>
          <Link
            href="/"
            onClick={goToMap}
            className="btn-neon btn-sheen rounded-full px-4 py-2 text-sm font-bold text-white shadow-[0_0_20px_rgba(14,165,233,0.4)] hover:bg-brand-dark"
          >
            Mở bản đồ
          </Link>
        </span>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4">
        <section className="intro-hero-bg -mx-4 px-4 pb-10 pt-10 text-center lg:pt-14">
          <div className="intro-hero-mascot mx-auto w-max">
            <DropMascot size={96} />
          </div>
          <p className="intro-eyebrow mt-5">Miễn phí · Không cần đăng nhập</p>
          <h1 className="mx-auto mt-3 max-w-2xl text-3xl font-extrabold leading-tight text-ink lg:text-4xl">
            Bản đồ ngập — <span className="title-gradient">cùng nhau tránh đường ngập</span>
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base leading-relaxed text-muted">
            Thấy đường ngập, báo lên bản đồ để người khác biết mà tránh. Bản đồ mở cho mọi người xem, không cần đăng nhập.
          </p>
          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            <span className="intro-stat-chip"><b>6</b> tính năng chính</span>
            <span className="intro-stat-chip"><b>4</b> bước báo ngập</span>
            <span className="intro-stat-chip"><b>5</b> thành viên</span>
          </div>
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
                  <span className="mt-1 block text-lg font-extrabold leading-snug text-ink">{c.title}</span>
                  <span className="mt-2 block text-sm leading-relaxed text-muted">{c.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-2 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => step(-1)}
              aria-label="Thẻ trước"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-lg font-bold text-ink shadow-sm hover:bg-sky-50"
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
                      ? "w-7 bg-brand shadow-[0_0_10px_rgba(14,165,233,0.8)]"
                      : "w-2.5 bg-slate-300 hover:bg-slate-400")
                  }
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => step(1)}
              aria-label="Thẻ sau"
              className="flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white text-lg font-bold text-ink shadow-sm hover:bg-sky-50"
            >
              →
            </button>
          </div>
          <a
            href="#quy-trinh"
            className="mx-auto mt-8 flex w-max flex-col items-center gap-1 text-xs font-semibold text-muted"
          >
            Cuộn xuống để xem thêm
            <span className="intro-scroll-hint text-base leading-none text-sky-600">↓</span>
          </a>
        </section>

        <Reveal>
          <section id="quy-trinh" className="scroll-mt-8 py-12">
            <h2 className="text-center text-2xl font-extrabold text-ink lg:text-3xl">Quy trình 4 bước</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted">
              Từ lúc thấy ngập tới lúc mọi người tránh được — chỉ qua 4 bước đơn giản.
            </p>
            <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {STEPS.map((s) => (
                <div
                  key={s.n}
                  className="card card-accent lift rounded-2xl p-5"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-gradient-to-br from-sky-400 to-sky-600 text-base font-extrabold text-white shadow-[0_0_16px_rgba(14,165,233,0.45)]">
                    {s.n}
                  </span>
                  <h3 className="mt-3 text-base font-extrabold text-ink">{s.t}</h3>
                  <p className="mt-1 text-sm leading-relaxed text-muted">{s.d}</p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12">
            <h2 className="text-center text-2xl font-extrabold text-ink lg:text-3xl">Nhóm thực hiện</h2>
            <p className="mx-auto mt-2 max-w-xl text-center text-sm text-muted">
              5 thành viên — mỗi người một phần việc, cùng làm nên bản đồ này.
            </p>
            <div className="mt-8 flex flex-wrap justify-center gap-4">
              {TEAM.map((m) => (
                <div
                  key={m.name}
                  className="intro-team-card w-48 rounded-2xl border border-line bg-white p-5 pt-6 text-center shadow-sm"
                  style={{ "--accent": m.accent } as CSSProperties}
                >
                  <span
                    className="mx-auto flex h-14 w-14 items-center justify-center rounded-full text-xl font-extrabold text-white"
                    style={{
                      background: `linear-gradient(135deg, ${m.accent}, #0369a1)`,
                      boxShadow: `0 0 0 3px ${m.accent}33, 0 8px 20px ${m.accent}55`,
                    }}
                  >
                    {m.name.charAt(0)}
                  </span>
                  <p className="mt-3 text-base font-extrabold text-ink">{m.name}</p>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{m.role}</p>
                </div>
              ))}
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="py-12">
            <div className="intro-cta-band mx-auto max-w-3xl p-8 text-center sm:p-10">
              <div className="relative">
                <div className="intro-hero-mascot mx-auto w-max">
                  <DropMascot size={72} />
                </div>
                <h2 className="mt-4 text-2xl font-extrabold lg:text-3xl">Đồng hành cùng người dân</h2>
                <p className="mx-auto mt-4 max-w-2xl text-base leading-relaxed text-sky-50">
                  Nhóm APQTN_team làm bản đồ này vì một điều đơn giản: mùa mưa, chỉ cần một
                  đoạn đường ngập là đủ làm bao nhiêu người ướt hết, xe chết máy, về nhà
                  muộn. Chúng mình muốn người đi đường giúp nhau — ai thấy ngập thì báo lên,
                  ai sắp đi thì mở bản đồ xem trước rồi chọn đường khác.
                </p>
                <p className="mx-auto mt-3 max-w-2xl text-base leading-relaxed text-sky-50">
                  Báo một điểm ngập chỉ mất vài giây, nhưng có thể giúp cả chục người khác
                  tránh được đoạn đường đó trong ngày. Bản đồ này là của mọi người, và mọi
                  người cùng giữ cho nó đúng.
                </p>
                <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
                  <span className="intro-cta-chip">Báo nhanh trong vài giây</span>
                  <span className="intro-cta-chip">Cộng đồng cùng xác minh</span>
                  <span className="intro-cta-chip">Miễn phí cho mọi người</span>
                </div>
              </div>
            </div>
          </section>
        </Reveal>

        <Reveal>
          <section className="pb-12 pt-4">
            <div className="card card-accent mx-auto flex max-w-3xl flex-col items-center gap-4 p-8 text-center sm:flex-row sm:text-left">
              <div className="min-w-0 flex-1">
                <h2 className="text-xl font-extrabold text-ink lg:text-2xl">Sẵn sàng tránh đường ngập chưa?</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">
                  Mở bản đồ xem điểm ngập gần bạn, hoặc báo ngay điểm ngập bạn vừa thấy.
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                <button
                  type="button"
                  onClick={goToMap}
                  className="btn-neon btn-sheen rounded-full px-5 py-2.5 text-sm font-bold text-white"
                >
                  Mở bản đồ ngay
                </button>
                <a
                  href="#quy-trinh"
                  className="rounded-full border border-line bg-white px-5 py-2.5 text-center text-sm font-semibold text-ink shadow-sm transition hover:-translate-y-px hover:bg-sky-50 hover:shadow"
                >
                  Xem quy trình 4 bước
                </a>
              </div>
            </div>
          </section>
        </Reveal>

      </main>

      <footer className="border-t border-line py-6 text-center text-xs text-muted">
        Bản đồ điểm ngập — Nhóm APQTN_team.
      </footer>
    </div>
  );
}
