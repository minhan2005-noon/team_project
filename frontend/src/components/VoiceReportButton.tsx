"use client";

import { useEffect, useRef, useState } from "react";
import {
  getSpeechRecognitionConstructor,
  type SpeechRecognitionEventLike,
  type SpeechRecognitionLike,
} from "@/lib/voice";

interface VoiceReportButtonProps {
  disabled?: boolean;
  onTranscript: (text: string) => void;
}

/* Lời nhắn khi ghi âm lỗi, theo mã lỗi của Web Speech API. */
function errorMessage(code: string): string | null {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Chưa bật quyền micro — bật quyền micro trong trình duyệt rồi thử lại.";
    case "no-speech":
      return "Chưa nghe rõ, thử nói lại nhé.";
    case "audio-capture":
      return "Không tìm thấy micro trên thiết bị.";
    case "aborted":
      return null;
    default:
      return "Chưa ghi được giọng nói, thử lại nhé.";
  }
}

/* Nút giữ để nói: bấm giữ, nói tên đường và mức nước, thả tay ra để xong.
   Trình duyệt không hỗ trợ ghi âm thì ẩn hẳn nút, form vẫn dùng như cũ. */
export default function VoiceReportButton({ disabled, onTranscript }: VoiceReportButtonProps) {
  const [supported, setSupported] = useState(false);
  const [recording, setRecording] = useState(false);
  const [heard, setHeard] = useState(""); // câu đang nghe được, chưa chốt
  const [error, setError] = useState("");
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const deliveredRef = useRef(false);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    onTranscriptRef.current = onTranscript;
  });

  useEffect(() => {
    setSupported(getSpeechRecognitionConstructor() !== null);
  }, []);

  useEffect(
    () => () => {
      // Dọn dẹp khi form đóng: dừng ghi âm đang chạy (nếu có).
      try {
        recRef.current?.abort();
      } catch {
        /* bỏ qua */
      }
      recRef.current = null;
    },
    [],
  );

  function start() {
    if (disabled || recording) return;
    const Ctor = getSpeechRecognitionConstructor();
    if (!Ctor) return;
    let rec: SpeechRecognitionLike;
    try {
      rec = new Ctor();
    } catch {
      setError("Chưa ghi được giọng nói, thử lại nhé.");
      return;
    }
    rec.lang = "vi-VN";
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;
    deliveredRef.current = false;
    setError("");
    setHeard("");
    rec.onresult = (e: SpeechRecognitionEventLike) => {
      let interim = "";
      let finalText = "";
      for (let i = e.resultIndex; i < e.results.length; i += 1) {
        const r = e.results[i];
        if (r.isFinal) finalText += r[0]?.transcript ?? "";
        else interim += r[0]?.transcript ?? "";
      }
      if (interim) setHeard(interim);
      if (finalText.trim() && !deliveredRef.current) {
        deliveredRef.current = true;
        onTranscriptRef.current(finalText.trim());
      }
    };
    rec.onerror = (e) => {
      const msg = errorMessage(e.error);
      if (msg) setError(msg);
    };
    rec.onend = () => {
      setRecording(false);
      recRef.current = null;
    };
    try {
      rec.start();
    } catch {
      setError("Chưa ghi được giọng nói, thử lại nhé.");
      return;
    }
    recRef.current = rec;
    setRecording(true);
  }

  function stop() {
    const rec = recRef.current;
    if (!rec) return;
    try {
      rec.stop();
    } catch {
      /* onend dọn dẹp */
    }
  }

  if (!supported) return null;

  return (
    <div className="mt-4">
      <button
        type="button"
        disabled={disabled}
        aria-label={recording ? "Đang nghe, thả tay ra để xong" : "Giữ để nói, báo điểm ngập bằng giọng nói"}
        aria-pressed={recording}
        onPointerDown={(e) => {
          e.preventDefault();
          start();
        }}
        onPointerUp={stop}
        onPointerLeave={stop}
        onPointerCancel={stop}
        onKeyDown={(e) => {
          if ((e.key === " " || e.key === "Enter") && !e.repeat) {
            e.preventDefault();
            start();
          }
        }}
        onKeyUp={(e) => {
          if (e.key === " " || e.key === "Enter") stop();
        }}
        onContextMenu={(e) => e.preventDefault()}
        className={`flex w-full select-none items-center justify-center gap-2 rounded-xl border px-4 py-3 text-sm font-bold transition ${
          recording
            ? "animate-pulse border-red-300 bg-red-50 text-red-700"
            : "border-sky-300 bg-sky-50 text-sky-700 hover:-translate-y-px hover:shadow-md"
        }`}
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <rect x="9" y="2" width="6" height="12" rx="3" />
          <path d="M5 10a7 7 0 0 0 14 0" />
          <path d="M12 19v3" />
        </svg>
        {recording ? "Đang nghe… thả tay ra để xong" : "Giữ để nói — báo bằng giọng nói"}
      </button>
      {recording && heard ? (
        <p className="mt-1 text-xs italic text-muted" role="status">
          Nghe được: “{heard}”
        </p>
      ) : null}
      {recording && !heard ? (
        <p className="mt-1 text-xs text-muted" role="status">
          Nói rõ tên đường và mức nước, vd: “Hậu Giang ngập 30 cm”.
        </p>
      ) : null}
      {error ? (
        <p className="mt-1 text-xs font-medium text-danger" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
