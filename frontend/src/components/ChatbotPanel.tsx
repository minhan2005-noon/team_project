"use client";

import { useEffect, useRef, useState } from "react";
import { answerChat, SUGGESTIONS, type ChatMemory, type ChatReply } from "@/lib/chatbot";
import type { StoredReport } from "@/lib/reports";
import type { GeoPoint } from "@/lib/routing";

interface ChatbotPanelProps {
  reports: StoredReport[];
  visibleReports: StoredReport[];
  loggedIn: boolean;
  onFocusReport: (id: string, lat: number, lng: number) => void;
  onLoadRoute: (from: GeoPoint, to: GeoPoint) => void;
}

interface Msg {
  role: "user" | "bot";
  text: string;
  reply?: ChatReply;
}

const WELCOME =
  "Chào bạn! Mình là trợ lý bản đồ ngập. Hỏi mình chỗ nào ngập nặng nhất, hôm nay có điểm ngập mới nào, đi từ A đến B có ngập không, đi qua chỗ ngập có an toàn không, hay báo cáo của tôi thế nào nhé.";

/* Log chat: luu cau hoi that + y dinh bot doan vao localStorage de train
   lai bot sau nay (toi da 200 cau moi nhat). Tai log bang nut "Tai log"
   o goc tren khung chat. */
const CHAT_LOG_KEY = "flood-chat-log";
const CHAT_LOG_MAX = 200;

function logChat(question: string, intent: string, source: string) {
  try {
    const raw = window.localStorage.getItem(CHAT_LOG_KEY);
    const log = raw ? (JSON.parse(raw) as { q: string; intent: string; source?: string; time: string }[]) : [];
    log.push({ q: question, intent, source, time: new Date().toISOString() });
    window.localStorage.setItem(CHAT_LOG_KEY, JSON.stringify(log.slice(-CHAT_LOG_MAX)));
  } catch {
    /* localStorage day hoac het dung luong: bo qua, khong lam hong chat. */
  }
}

function downloadChatLog() {
  try {
    const raw = window.localStorage.getItem(CHAT_LOG_KEY) ?? "[]";
    const blob = new Blob([raw], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "chat-log.json";
    a.click();
    URL.revokeObjectURL(url);
  } catch {
    /* Khong tai duoc log: bo qua. */
  }
}

export default function ChatbotPanel({ reports, visibleReports, loggedIn, onFocusReport, onLoadRoute }: ChatbotPanelProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Msg[]>([{ role: "bot", text: WELCOME }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);
  const memoryRef = useRef<ChatMemory>({});

  useEffect(() => {
    const el = listRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, busy, open]);

  async function send(text: string) {
    const q = text.trim();
    if (!q || busy) return;
    setMessages((prev) => [...prev, { role: "user", text: q }]);
    setInput("");
    setBusy(true);
    try {
      const reply = await answerChat(q, { reports, visibleReports }, memoryRef.current);
      if (reply.memory) memoryRef.current = reply.memory;
      logChat(q, reply.memory?.lastIntent ?? "unknown", reply.source ?? "local");
      setMessages((prev) => [...prev, { role: "bot", text: reply.text, reply }]);
    } catch {
      setMessages((prev) => [...prev, { role: "bot", text: "Có lỗi khi trả lời, bạn thử lại nhé." }]);
    } finally {
      setBusy(false);
    }
  }

  function handleAction(reply: ChatReply) {
    const a = reply.action;
    if (!a) return;
    if (a.focusId && a.focusLatLng) {
      onFocusReport(a.focusId, a.focusLatLng[0], a.focusLatLng[1]);
    }
    if (a.routeFrom && a.routeTo) {
      onLoadRoute(a.routeFrom, a.routeTo);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Mở trợ lý chat"
        className="fixed bottom-24 right-6 z-50 flex h-14 w-14 items-center justify-center rounded-full bg-cyan-500 text-slate-950 shadow-xl shadow-cyan-500/30 transition hover:bg-cyan-400"
      >
        <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
        </svg>
      </button>
    );
  }

  return (
    <div className="fixed bottom-6 right-6 z-50 flex h-[min(70vh,540px)] w-[min(92vw,380px)] flex-col overflow-hidden rounded-2xl border border-cyan-500/30 bg-slate-900/95 text-slate-100 shadow-2xl shadow-black/50 backdrop-blur">
      <div className="flex shrink-0 items-center justify-between border-b border-white/10 px-4 py-3">
        <div>
          <p className="text-sm font-bold text-cyan-300">Trợ lý bản đồ ngập</p>
          <p className="text-xs text-slate-400">Trả lời bằng dữ liệu ngập thật trên bản đồ</p>
        </div>
        <div className="flex items-center gap-1">
          {loggedIn ? (
          <button
            type="button"
            onClick={downloadChatLog}
            aria-label="Tải log chat để train bot"
            title="Tải log chat (câu hỏi thật để train bot)"
            className="rounded-lg px-2 py-1 text-xs font-bold text-slate-400 hover:bg-white/10 hover:text-white"
          >
            Tải log
          </button>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Đóng chat"
          className="rounded-lg px-2 py-1 text-lg leading-none text-slate-400 hover:bg-white/10 hover:text-white"
        >
          ×
        </button>
        </div>
      </div>

      {!loggedIn ? (
        <p className="shrink-0 border-b border-white/10 bg-cyan-500/10 px-4 py-2 text-xs leading-relaxed text-cyan-200">
          Bạn đang xem bản rút gọn. <a className="font-bold underline" href="/login">Đăng nhập</a> để hỏi trợ lý mọi câu hỏi.
        </p>
      ) : null}

      <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3">
        {messages.map((m, i) => (
          <div key={i} className={m.role === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={
                "max-w-[85%] whitespace-pre-wrap rounded-2xl px-3 py-2 text-sm leading-relaxed " +
                (m.role === "user" ? "bg-cyan-500 text-slate-950" : "bg-white/10 text-slate-100")
              }
            >
              {m.text}
              {m.role === "bot" && m.reply?.action ? (
                <div className="mt-2 flex flex-wrap gap-2">
                  {m.reply.action.focusId && m.reply.action.focusLatLng ? (
                    <button
                      type="button"
                      onClick={() => handleAction(m.reply as ChatReply)}
                      className="rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-300 hover:bg-cyan-500/30"
                    >
                      Xem trên bản đồ
                    </button>
                  ) : null}
                  {m.reply.action.routeFrom && m.reply.action.routeTo ? (
                    <button
                      type="button"
                      onClick={() => handleAction(m.reply as ChatReply)}
                      className="rounded-full bg-cyan-500/20 px-3 py-1 text-xs font-bold text-cyan-300 hover:bg-cyan-500/30"
                    >
                      Hiện đường đi
                    </button>
                  ) : null}
                </div>
              ) : null}
            </div>
          </div>
        ))}
        {busy ? (
          <div className="flex justify-start">
            <div className="rounded-2xl bg-white/10 px-3 py-2 text-sm text-slate-400">Đang trả lời...</div>
          </div>
        ) : null}
      </div>

      <div className="shrink-0 space-y-2 border-t border-white/10 px-3 py-3">
        <div className="flex flex-wrap gap-2">
          {SUGGESTIONS.slice(0, 3).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => void send(s)}
              className="rounded-full border border-cyan-500/40 px-2.5 py-1 text-xs text-cyan-200 hover:bg-cyan-500/10"
            >
              {s}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void send(input);
          }}
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Hỏi về điểm ngập, đường đi..."
            aria-label="Nhập câu hỏi"
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm text-slate-100 outline-none placeholder:text-slate-500 focus:border-cyan-400"
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className="shrink-0 rounded-xl bg-cyan-500 px-4 py-2 text-sm font-bold text-slate-950 disabled:opacity-40"
          >
            Gửi
          </button>
        </form>
      </div>
    </div>
  );
}
