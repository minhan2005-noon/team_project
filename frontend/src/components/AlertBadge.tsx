"use client";

import { useCallback, useEffect, useState } from "react";
import {
  createSubscription,
  deleteSubscription,
  fetchAlerts,
  fetchSubscriptions,
  markAlertRead,
  type AlertSubscription,
  type FloodAlert,
} from "@/lib/alerts";

interface AlertBadgeProps {
  /* Tam ban do dang hien: nut "Theo doi khu vuc nay" dang ky dung tam nay. */
  center: { lat: number; lng: number };
  loggedIn: boolean;
  onToast: (message: string) => void;
}

/* Chuong canh bao: so thong bao chua doc + danh sach, bam vao thi danh dau
   da doc (POST /api/alerts/:id/read). Nut "Theo doi khu vuc nay" dang ky
   vi tri tam ban do hien tai (POST /api/alert-subscriptions).
   API do W2 lam phia backend; neu API chua co (404/503) thi hien ro
   "dang cho backend" thay vi bao loi chung chung. */
export default function AlertBadge({ center, loggedIn, onToast }: AlertBadgeProps) {
  const [open, setOpen] = useState(false);
  const [alerts, setAlerts] = useState<FloodAlert[]>([]);
  const [subscriptions, setSubscriptions] = useState<AlertSubscription[]>([]);
  const [unavailable, setUnavailable] = useState(false);
  const [loading, setLoading] = useState(false);
  const [subBusy, setSubBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, s] = await Promise.all([fetchAlerts(), fetchSubscriptions()]);
      setAlerts(a);
      setSubscriptions(s);
      setUnavailable(false);
    } catch {
      setUnavailable(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (loggedIn) void load();
  }, [load, loggedIn]);

  /* Chưa đăng nhập thì không hiện chuông cảnh báo. */
  if (!loggedIn) return null;

  const unread = alerts.filter((a) => !a.read).length;

  async function handleOpen() {
    setOpen((v) => !v);
    if (!open) void load();
  }

  async function handleRead(alert: FloodAlert) {
    if (alert.read) return;
    setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, read: true } : a)));
    try {
      await markAlertRead(alert.id);
    } catch {
      setAlerts((prev) => prev.map((a) => (a.id === alert.id ? { ...a, read: false } : a)));
      onToast("Chưa đánh dấu đã đọc được, thử lại sau.");
    }
  }

  async function handleSubscribe() {
    setSubBusy(true);
    try {
      const sub = await createSubscription(center.lat, center.lng);
      setSubscriptions((prev) => [sub, ...prev]);
      onToast("Đã theo dõi khu vực này, có điểm ngập mới sẽ báo cho bạn.");
    } catch {
      onToast("Chưa đăng ký theo dõi được, thử lại sau.");
    } finally {
      setSubBusy(false);
    }
  }

  async function handleUnsubscribe(id: string) {
    try {
      await deleteSubscription(id);
      setSubscriptions((prev) => prev.filter((s) => s.id !== id));
      onToast("Đã hủy theo dõi khu vực.");
    } catch {
      onToast("Chưa hủy theo dõi được, thử lại sau.");
    }
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => void handleOpen()}
        aria-label={unread > 0 ? `Cảnh báo mới: ${unread} chưa đọc` : "Cảnh báo"}
        className="relative rounded-full border border-line bg-white px-3 py-1.5 text-xs font-bold text-ink shadow-sm transition hover:-translate-y-px hover:bg-bg hover:shadow"
      >
        Cảnh báo
        {unread > 0 ? (
          <span className="absolute -right-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-extrabold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div className="modal-pop absolute right-0 z-30 mt-2 w-80 max-w-[90vw] rounded-2xl border border-line bg-white p-3 shadow-pop">
          <div className="flex items-center justify-between">
            <p className="text-sm font-bold">Cảnh báo mới</p>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="text-xs font-bold text-brand underline disabled:opacity-50"
            >
              Làm mới
            </button>
          </div>
          {unavailable ? (
            <p className="mt-2 text-xs text-muted">
              Tính năng cảnh báo tạm thời chưa dùng được, thử lại sau.
            </p>
          ) : loading && alerts.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Đang tải cảnh báo…</p>
          ) : alerts.length === 0 ? (
            <p className="mt-2 text-xs text-muted">Chưa có cảnh báo nào.</p>
          ) : (
            <ul className="mt-2 max-h-56 space-y-1.5 overflow-y-auto">
              {alerts.map((a) => (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => void handleRead(a)}
                    className={
                      "block w-full rounded-lg border px-2.5 py-2 text-left text-xs " +
                      (a.read ? "border-line bg-bg text-muted" : "border-sky-300 bg-sky-50 font-semibold")
                    }
                  >
                    <span className="block">{a.title}</span>
                    {a.message ? <span className="mt-0.5 block font-normal text-muted">{a.message}</span> : null}
                    {a.read ? null : <span className="mt-0.5 block text-[10px] font-bold text-sky-700">Chưa đọc · bấm để đánh dấu đã đọc</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-3 border-t border-line pt-3">
            <p className="text-xs font-bold">Theo dõi khu vực</p>
            <p className="mt-0.5 text-[11px] text-muted">
              Tâm bản đồ hiện tại: {center.lat.toFixed(4)}, {center.lng.toFixed(4)}
            </p>
            <button
              type="button"
              onClick={() => void handleSubscribe()}
              disabled={subBusy || unavailable}
              className="mt-2 w-full rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white disabled:opacity-50"
            >
              {subBusy ? "Đang đăng ký…" : "Theo dõi khu vực này"}
            </button>
            {subscriptions.length > 0 ? (
              <ul className="mt-2 space-y-1">
                {subscriptions.map((s) => (
                  <li key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">
                    <span>
                      {s.latitude.toFixed(4)}, {s.longitude.toFixed(4)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleUnsubscribe(s.id)}
                      className="font-bold text-red-500 underline"
                    >
                      Hủy
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
