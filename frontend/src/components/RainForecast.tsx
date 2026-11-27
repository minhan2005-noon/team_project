"use client";

import { useEffect, useState } from "react";
import { fetchRainForecast, type RainForecast } from "@/lib/rainForecast";

/* Du bao mua 6 gio toi cho TP.HCM, nguon Open-Meteo (mien phi, khong key).
   Chi la du bao mua, khong phai du bao ngap: mua to chua chac ngap, phai
   doi chieu voi bao cao that tren ban do. */
export default function RainForecast() {
  const [forecast, setForecast] = useState<RainForecast | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void fetchRainForecast(6)
      .then((f) => {
        if (active) setForecast(f);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="border-b border-line px-4 py-3">
        <p className="text-xs font-bold">Dự báo mưa (TP.HCM)</p>
        <p className="mt-1 text-xs text-muted">Chưa tải được dự báo mưa từ Open-Meteo.</p>
      </div>
    );
  }
  if (!forecast) {
    return (
      <div className="border-b border-line px-4 py-3">
        <p className="text-xs font-bold">Dự báo mưa (TP.HCM)</p>
        <p className="mt-1 text-xs text-muted">Đang tải dự báo mưa…</p>
      </div>
    );
  }
  const maxProb = forecast.hours.reduce((m, h) => Math.max(m, h.probability ?? 0), 0);
  return (
    <div className="border-b border-line px-4 py-3">
      <div className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-bold">Dự báo mưa (TP.HCM)</p>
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
              <p className="text-[11px] text-cyan-700">{h.probability ?? "—"}%</p>
              <p className="text-[10px] text-muted">{h.precipitationMm ?? "—"} mm</p>
            </div>
          );
        })}
      </div>
      <p className="mt-1.5 text-[10px] text-muted">
        Nguồn: Open-Meteo · Dự báo theo giờ, cập nhật lúc{" "}
        {new Date(forecast.fetchedAt).toLocaleTimeString("vi-VN")} · Mưa to chưa chắc ngập, xem thêm báo cáo thật
        trên bản đồ.
      </p>
    </div>
  );
}
