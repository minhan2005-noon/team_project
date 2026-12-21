"use client";

import AuthBackdrop from "@/components/AuthBackdrop";
import { AuthTransitionProvider, useAuthTransition } from "@/components/AuthTransitionContext";

/* Layout dùng chung cho login/forgot-password (route group (auth)
   nên URL vẫn là /login, /forgot-password).
   Backdrop chỉ mount 1 lần ở đây nên khi chuyển trang trong nhóm auth,
   background KHÔNG bị mount lại: mây trôi, giọt nước bay... tiếp tục
   chuyển động từ đúng chỗ đang chạy, không reset về đầu.
   AuthShell bọc children để gắn class is-first-load lên khung (chỉ ở lần mở
   trang đầu) — thẻ auth dùng nó để chạy hiệu ứng mở trang 3D. Đồng thời gắn
   class is-launching / is-impact / is-hitstop theo cờ blast (chuỗi ultimate)
   để camera (toàn khung) giật + rung theo cú phóng và cú va chạm. */
function AuthShell({ children }: { children: React.ReactNode }) {
  const { firstLoad, blast, hitstop, busy, muted, setMuted, exiting, previewMode, replayEffects } = useAuthTransition();
  const blastClass =
    blast === "launch" ? " is-launching" : blast === "impact" ? " is-impact" : "";
  const hitClass = hitstop ? " is-hitstop" : "";
  const exitClass = exiting ? " is-exiting" : "";
  return (
    <div
      className={
        (firstLoad ? "auth-shell auth-bg-cosmic ui-v3-auth ui-fragma-auth is-first-load" : "auth-shell auth-bg-cosmic ui-v3-auth ui-fragma-auth") +
        blastClass +
        hitClass +
        exitClass +
        " flex min-h-screen items-center justify-center px-4 py-8 font-sans"
      }
    >
      <AuthBackdrop />
      <main id="auth-content" className="contents">{children}</main>
      {previewMode && (
        <button
          type="button"
          onClick={() => replayEffects()}
          disabled={busy}
          className="absolute right-16 top-4 z-20 rounded-full border border-line bg-white/85 px-4 py-2.5 text-sm font-semibold text-ink shadow-sm backdrop-blur-md transition hover:bg-white disabled:cursor-wait disabled:opacity-50"
        >
          Xem lại hiệu ứng
        </button>
      )}
      <button
        type="button"
        onClick={() => setMuted(!muted)}
        aria-label={muted ? "Bật tiếng hiệu ứng" : "Tắt tiếng hiệu ứng"}
        title={muted ? "Bật tiếng hiệu ứng" : "Tắt tiếng hiệu ứng"}
        className="absolute right-4 top-4 z-20 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-white/85 text-ink shadow-sm backdrop-blur-md transition hover:bg-white"
      >
        {muted ? (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 5 6 9H2v6h4l5 4V5z" />
            <line x1="23" y1="9" x2="17" y2="15" />
            <line x1="17" y1="9" x2="23" y2="15" />
          </svg>
        ) : (
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M11 5 6 9H2v6h4l5 4V5z" />
            <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
            <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
          </svg>
        )}
      </button>
    </div>
  );
}

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthTransitionProvider>
      <AuthShell>{children}</AuthShell>
    </AuthTransitionProvider>
  );
}
