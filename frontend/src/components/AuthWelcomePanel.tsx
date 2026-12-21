"use client";

import DropMascot from "./DropMascot";

/* Panel thương hiệu bên trái thẻ đăng nhập / quên mật khẩu (04/12/2026):
   gradient trời sâu + linh vật giọt nước lớn + 3 điểm chính của app.
   Chỉ là giao diện chào mừng — không chứa form, không đổi luồng đăng nhập.
   Chữ tiếng Việt thường, không thuật ngữ kỹ thuật. */

const FEATURES = [
  {
    icon: "map",
    title: "Xem bản đồ ngay",
    desc: "",
  },
  {
    icon: "shield",
    title: "Báo ẩn danh",
    desc: "Báo cáo chờ quản trị viên duyệt.",
  },
  {
    icon: "check",
    title: "Cộng đồng xác minh",
    desc: "Người đi đường bấm Đúng / Sai.",
  },
];

function FeatureIcon({ kind }: { kind: string }) {
  const common = {
    width: 18,
    height: 18,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 2,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
  };
  if (kind === "map")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 21s-7-5.5-7-11a7 7 0 0 1 14 0c0 5.5-7 11-7 11z" />
        <circle cx="12" cy="10" r="2.5" />
      </svg>
    );
  if (kind === "shield")
    return (
      <svg {...common} aria-hidden="true">
        <path d="M12 2l8 3v6c0 5-3.5 9-8 11-4.5-2-8-6-8-11V5l8-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    );
  return (
    <svg {...common} aria-hidden="true">
      <circle cx="12" cy="12" r="9" />
      <path d="M8.5 12.5l2.5 2.5 4.5-5" />
    </svg>
  );
}

export default function AuthWelcomePanel({ showIntro = true }: { showIntro?: boolean }) {
  return (
    <div className="auth-welcome ui-v3-welcome flex flex-col justify-center gap-5 rounded-t-[22px] p-6 sm:rounded-l-[22px] sm:rounded-tr-none sm:p-8">
      <div className="intro-hero-mascot relative w-max">
        <DropMascot size={88} />
      </div>
      <div className="relative">
        <p className="text-xs font-extrabold uppercase tracking-[0.25em] text-sky-100">
          Bản đồ điểm ngập
        </p>
        <h2 className="mt-2 text-2xl font-extrabold leading-tight">Cùng nhau tránh đường ngập</h2>
        {showIntro ? (
          <p className="mt-2 text-sm leading-relaxed text-sky-50">
            Thấy đường ngập, báo lên bản đồ để người khác biết mà tránh. Bản đồ mở cho mọi người xem.
          </p>
        ) : null}
      </div>
      <ul className="ui-v3-welcome-bento relative hidden space-y-2.5 sm:block">
        {FEATURES.map((f) => (
          <li key={f.title} className="auth-welcome-feature">
            <span className="auth-welcome-feature-icon">
              <FeatureIcon kind={f.icon} />
            </span>
            <span>
              <span className="block text-sm font-bold">{f.title}</span>
              {f.desc ? <span className="mt-0.5 block text-xs text-sky-100">{f.desc}</span> : null}
            </span>
          </li>
        ))}
      </ul>
      <p className="relative mt-auto hidden text-xs text-sky-100/90 sm:block">
        Nhóm APQTN_team — đồng hành cùng người dân.
      </p>
    </div>
  );
}

