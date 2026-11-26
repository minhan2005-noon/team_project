"use client";

import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { ensureAudio, isSoundMuted, playCharge, playImpact, playLaunch, setSoundMuted } from "@/lib/sound";

/* Trạng thái chuyển trang auth + chuỗi "ultimate" (tích năng lượng → phóng → va chạm).
   - leaving: thẻ đang bị thu vào lồng đèn (nửa đầu chuyển trang, 0.7s).
   - blast: "launch" (lồng đèn phóng thẻ) rồi "impact" (thẻ va vào trung tâm, nổ lần 2).
   - hitstop: khựng toàn cảnh trong ~80ms đúng lúc thẻ chạm trung tâm.
   - busy: đang chạy bất kỳ phần nào của chuỗi — trang dùng nó để chặn bấm liên tiếp
     (mỗi lần chuyển trang chỉ chạy một chuỗi hoàn chỉnh, không chồng hiệu ứng).
   - firstLoad: true cho tới khi người dùng bấm chuyển trang lần đầu — dùng để
     cho thẻ auth hiệu ứng mở trang 3D thay vì hiệu ứng nhả ra từ lồng đèn.
   - muted: tắt tiếng hiệu ứng (lưu localStorage) — nút loa ở góc layout.
   Đồng bộ: leaving true→false (route vừa đổi) = cú phóng. launch 0ms →
   impact + hitstop 400ms → hết hitstop 480ms → hết blast 1600ms.
   Âm thanh: hút năng lượng lúc thu thẻ, phóng lúc launch, va chạm trầm lúc impact. */

type Blast = null | "launch" | "impact";

type AuthTransition = {
  leaving: boolean;
  setLeaving: (v: boolean) => void;
  blast: Blast;
  hitstop: boolean;
  busy: boolean;
  firstLoad: boolean;
  muted: boolean;
  setMuted: (v: boolean) => void;
  exiting: boolean;
  setExiting: (v: boolean) => void;
  previewMode: boolean;
  replayEffects: () => void;
};
const Ctx = createContext<AuthTransition | null>(null);

export function AuthTransitionProvider({ children }: { children: ReactNode }) {
  const [leaving, setLeavingState] = useState(false);
  const [firstLoad, setFirstLoad] = useState(true);
  const [blast, setBlast] = useState<Blast>(null);
  const [hitstop, setHitstop] = useState(false);
  const [muted, setMutedState] = useState(() => isSoundMuted());
  const [exiting, setExiting] = useState(false);
  const [previewMode, setPreviewMode] = useState(false);
  const prevLeaving = useRef(false);
  const silentPreview = useRef(false);
  const previewSequenceTimer = useRef<number | null>(null);
  const pathname = usePathname();

  function replayEffects(silent = false) {
    if (leaving || blast !== null || exiting) return;
    silentPreview.current = silent;
    setFirstLoad(false);
    setLeavingState(true);
    if (previewSequenceTimer.current !== null) window.clearTimeout(previewSequenceTimer.current);
    previewSequenceTimer.current = window.setTimeout(() => {
      previewSequenceTimer.current = null;
      setLeavingState(false);
    }, 700);
  }

  /* Link ?preview=effects phát lại chuỗi lồng đèn sau khi trang đã hiện.
     Chỉ bắt đầu khi tab đang hiển thị; thao tác của người dùng hủy lượt tự chạy. */
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("preview") !== "effects") return;
    setPreviewMode(true);
    let introTimer: number | null = null;
    let started = false;
    let cancelled = false;
    const cancelOnInteraction = () => {
      if (started) return;
      cancelled = true;
      if (introTimer !== null) window.clearTimeout(introTimer);
      introTimer = null;
    };
    const scheduleWhenVisible = () => {
      if (started || cancelled) return;
      if (document.visibilityState !== "visible") {
        if (introTimer !== null) window.clearTimeout(introTimer);
        introTimer = null;
        return;
      }
      if (introTimer !== null) return;
      introTimer = window.setTimeout(() => {
        introTimer = null;
        if (document.visibilityState !== "visible" || cancelled) return;
        started = true;
        replayEffects(true);
      }, 1000);
    };
    document.addEventListener("visibilitychange", scheduleWhenVisible);
    window.addEventListener("pointerdown", cancelOnInteraction);
    scheduleWhenVisible();
    return () => {
      document.removeEventListener("visibilitychange", scheduleWhenVisible);
      window.removeEventListener("pointerdown", cancelOnInteraction);
      if (introTimer !== null) window.clearTimeout(introTimer);
      if (previewSequenceTimer.current !== null) window.clearTimeout(previewSequenceTimer.current);
    };
  }, []);

  /* Mở AudioContext trong cử chỉ người dùng đầu tiên để trình duyệt cho phát. */
  useEffect(() => {
    const resume = () => ensureAudio();
    window.addEventListener("pointerdown", resume);
    return () => window.removeEventListener("pointerdown", resume);
  }, []);

  /* Khi route đổi trong nhóm auth, reset leaving trước khi vẽ (không nháy). */
  useLayoutEffect(() => {
    setLeavingState(false);
  }, [pathname]);

  /* Chuỗi ultimate: chỉ chạy khi leaving đi từ true → false (chuyển trang thật),
     không chạy ở lần mở trang đầu (leaving vốn đã false). */
  useEffect(() => {
    const wasLeaving = prevLeaving.current;
    prevLeaving.current = leaving;
    if (leaving) {
      setBlast(null);
      setHitstop(false);
      if (!silentPreview.current) playCharge();
      return;
    }
    if (!wasLeaving) return;
    setBlast("launch");
    if (!silentPreview.current) playLaunch();
    const t1 = window.setTimeout(() => {
      setBlast("impact");
      setHitstop(true);
      if (!silentPreview.current) playImpact();
    }, 400);
    const t2 = window.setTimeout(() => setHitstop(false), 480);
    const t3 = window.setTimeout(() => {
      setBlast(null);
      silentPreview.current = false;
    }, 1600);
    return () => {
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.clearTimeout(t3);
    };
  }, [leaving]);

  function setLeavingWrapped(v: boolean) {
    // Mở AudioContext ngay trong cử chỉ bấm (click) để trình duyệt cho phát tiếng.
    // Chỉ dựa vào listener pointerdown thì có lúc trình duyệt chưa kịp mở.
    ensureAudio();
    if (v) setFirstLoad(false);
    setLeavingState(v);
  }

  function setMutedWrapped(v: boolean) {
    setMutedState(v);
    setSoundMuted(v);
  }

  const busy = leaving || blast !== null;

  return (
    <Ctx.Provider value={{ leaving, setLeaving: setLeavingWrapped, blast, hitstop, busy, firstLoad, muted, setMuted: setMutedWrapped, exiting, setExiting, previewMode, replayEffects }}>
      {children}
    </Ctx.Provider>
  );
}

export function useAuthTransition() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useAuthTransition phải dùng trong AuthTransitionProvider");
  return v;
}
