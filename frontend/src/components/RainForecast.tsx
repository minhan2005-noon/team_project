"use client";

import { useEffect, useRef, useState } from "react";
import { fetchRainForecast, fetchRainForecastAt, type RainForecast } from "@/lib/rainForecast";

/* Du bao mua 6 gio toi, nguon Open-Meteo (mien phi, khong key).
   Chi la du bao mua, khong phai du bao ngap: mua to chua chac ngap, phai
   doi chieu voi bao cao that tren ban do.
   Mac dinh (khong truyen center — trang quan tri) thi lay TP.HCM nhu cu.
   The "Quanh ban luc nay" truyen tam ban do + ten khu vuc dang xem de du
   bao theo dung noi dang xem (loi 08/12/2026: xem Da Nang van hien du
   bao mua TP.HCM). Chi goi lai khi tam dich hon ~10 km, doi 800 ms sau
   khi dung keo de khong goi don. */
export default function RainForecast({
  center,
  label,
}: {
  center?: { lat: number; lng: number };
  label?: string;
}) {
  const [forecast, setForecast] = useState<RainForecast | null>(null);
  const [error, setError] = useState(false);
  const lastFetchedRef = useRef<{ lat: number; lng: number } | null>(null);
  const placeLabel = label ?? "TP.HCM";
  const lat = center?.lat;
  const lng = center?.lng;

  useEffect(() => {
    const prev = lastFetchedRef.current;
    if (lat !== undefined && lng !== undefined && prev) {
      const movedKm = Math.sqrt((lat - prev.lat) ** 2 + (lng - prev.lng) ** 2) * 111;
      if (movedKm < 10) return;
    }
    let active = true;
    const t = window.setTimeout(() => {
      setError(false);
      void (lat !== undefined && lng !== undefined
        ? fetchRainForecastAt(lat, lng, 6)
        : fetchRainForecast(6)
      )
        .then((f) => {
          if (active) {
            setForecast(f);
            lastFetchedRef.current = lat !== undefined && lng !== undefined ? { lat, lng } : null;
          }
        })
        .catch(() => {
          if (active) setError(true);
        });
    }, 800);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [lat, lng]);

  if (error) {
    return (
      <div className="border-b border-line px-4 py-3">
        <p className="text-xs font-bold">Dự báo mưa ({placeLabel})</p>
        <p className="mt-1 text-xs text-muted">Chưa tải được dự báo mưa.</p>
      </div>
    );
  }
  if (!forecast) {
    return (
      <div className="border-b border-line px-4 py-3">
        <p className="text-xs font-bold">Dự báo mưa ({placeLabel})</p>
        <p className="mt-1 text-xs text-muted">Đang tải dự báo mưa…</p>
      </div>
    );
  }
  const maxProb = forecast.hours.reduce((m, h) => Math.max(m, h.probability ?? 0), 0);
  return (
    <div className="border-b border-line px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold">Dự báo mưa ({placeLabel})</p>
        <p className="text-[11px] text-muted">
          Cao nhất 6 giờ tới: {maxProb}%{forecast.hours.some((h) => (h.precipitationMm ?? 0) > 0) ? " · có mưa" : ""}
        </p>
      </div>
      <div className="mt-2 flex gap-1.5 overflow-x-auto">
        {forecast.hours.map((h) => {
          const hour = new Date(h.time).getHours();
          return (
            <div
              key={h.time}
              className="shrink-0 rounded-lg border border-line bg-bg px-2 py-1.5 text-center"
            >
              <p className="text-[11px] font-bold">{hour}:00</p>
              <p className="text-[11px] text-sky-700">{h.probability ?? "—"}%</p>
              <p className="text-[10px] text-muted">{h.precipitationMm ?? "—"} mm</p>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px] text-muted">
        Dự báo theo giờ, cập nhật lúc{" "}
        {new Date(forecast.fetchedAt).toLocaleTimeString("vi-VN")} · Mưa to chưa chắc ngập, xem thêm báo cáo thật
        trên bản đồ.
      </p>
    </div>
  );
}
