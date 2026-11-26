"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface AccountSession {
  id: string;
  deviceLabel: string;
  createdAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

const dateFormat = new Intl.DateTimeFormat("vi-VN", { dateStyle: "medium", timeStyle: "short" });
const endpoint = "/api/account/sessions";

export default function AccountSessions() {
  const router = useRouter();
  const [sessions, setSessions] = useState<AccountSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");
    try {
      const response = await fetch(endpoint, { cache: "no-store", signal });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setSessions(data.sessions);
    } catch (error) {
      if (!signal?.aborted) {
        setError(error instanceof Error ? error.message : "Chưa tải được danh sách phiên.");
      }
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function revoke(sessionId?: string) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sessionId ? { action: "revoke", sessionId } : { action: "revoke-others" }),
      });
      if (response.status === 401) {
        router.replace("/login");
        return;
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      setNotice(sessionId ? "Đã đăng xuất thiết bị này." : "Đã đăng xuất các phiên khác.");
      await load();
    } catch (error) {
      setError(error instanceof Error ? error.message : "Chưa đăng xuất được phiên.");
    } finally {
      setBusy(false);
    }
  }

  const actionClass = "rounded-full border border-line px-3 py-2 text-sm font-semibold text-ink hover:bg-bg disabled:opacity-50";

  return (
    <section className="mt-5 rounded-2xl border border-line bg-white p-4 sm:p-6" aria-label="Thiết bị đang đăng nhập">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base font-bold">Thiết bị đang đăng nhập</h2>
        {sessions.some(session => !session.isCurrent) ? (
          <button type="button" className={actionClass} disabled={busy || loading} onClick={() => void revoke()}>
            Đăng xuất các phiên khác
          </button>
        ) : null}
      </div>
      {error ? (
        <p role="alert" className="mb-4 rounded-lg bg-red-100 p-3 text-sm text-red-700">
          {error} <button type="button" disabled={busy || loading} className="font-semibold underline" onClick={() => void load()}>Thử lại</button>
        </p>
      ) : null}
      {notice ? <p role="status" className="mb-4 text-sm text-emerald-300">{notice}</p> : null}
      {loading ? <p role="status" className="text-sm text-muted">Đang tải danh sách phiên…</p> : null}
      <ul className="divide-y divide-line">
        {sessions.map(session => (
          <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div>
              <p className="font-semibold">{session.deviceLabel}</p>
              <p className="mt-1 text-xs text-muted">
                Đăng nhập <time dateTime={session.createdAt}>{dateFormat.format(new Date(session.createdAt))}</time>
              </p>
              <p className="mt-1 text-xs text-muted">
                Hết hạn <time dateTime={session.expiresAt}>{dateFormat.format(new Date(session.expiresAt))}</time>
              </p>
            </div>
            {session.isCurrent ? (
              <span className="rounded-full bg-cyan-50 px-3 py-1 text-xs font-semibold text-cyan-800">Phiên hiện tại</span>
            ) : (
              <button type="button" className={actionClass} disabled={busy || loading} onClick={() => void revoke(session.id)}>
                Đăng xuất thiết bị
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
