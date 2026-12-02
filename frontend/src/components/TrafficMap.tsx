"use client";

import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { useEffect, useRef, useState } from "react";
import { fetchTrafficStyle, TrafficError, type TrafficStyle } from "@/lib/traffic";

/* Bản đồ kẹt xe cho trang quản trị: nền tối Esri (giống bản đồ chính) +
   lớp vector Vietmap phủ lên trên. Màu trên đường thể hiện mức kẹt xe
   theo dữ liệu Vietmap. Chỉ admin thấy trang này. */

const HCMC_CENTER: [number, number] = [106.7009, 10.7769]; // [kinh độ, vĩ độ]
const ESRI_DARK_BASE =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}";
const ESRI_DARK_REF =
  "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}";

type TrafficMapState = "loading" | "ready" | "no-key" | "disabled" | "error";

function buildStyle(traffic: TrafficStyle): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {
      "esri-dark": {
        type: "raster",
        tiles: [ESRI_DARK_BASE],
        tileSize: 256,
        attribution: "Esri",
      },
      "esri-dark-ref": { type: "raster", tiles: [ESRI_DARK_REF], tileSize: 256 },
      traffic: traffic.sources.traffic,
    },
    layers: [
      { id: "esri-dark", type: "raster", source: "esri-dark" },
      ...(traffic.layers as maplibregl.LayerSpecification[]),
      { id: "esri-dark-ref", type: "raster", source: "esri-dark-ref" },
    ],
  };
}

export default function TrafficMap() {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<TrafficMapState>("loading");
  const [tileWarn, setTileWarn] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let map: maplibregl.Map | null = null;
    let trafficErrors = 0;
    void (async () => {
      let traffic: TrafficStyle;
      try {
        traffic = await fetchTrafficStyle();
      } catch (e) {
        if (cancelled) return;
        const code = e instanceof TrafficError ? e.code : "FAILED";
        setState(code === "NO_KEY" ? "no-key" : code === "DISABLED" ? "disabled" : "error");
        return;
      }
      if (cancelled || !containerRef.current) return;
      map = new maplibregl.Map({
        container: containerRef.current,
        style: buildStyle(traffic),
        center: HCMC_CENTER,
        zoom: 12,
        attributionControl: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
      map.on("load", () => {
        if (!cancelled) setState("ready");
      });
      map.on("error", (e) => {
        // Lớp kẹt xe chưa bật trên khóa thì tile cũng lỗi theo — báo nhẹ,
        // giữ nguyên bản đồ nền để admin vẫn xem được đường.
        const sourceId = (e as { sourceId?: string }).sourceId;
        if (sourceId === "traffic") {
          trafficErrors += 1;
          if (trafficErrors >= 3 && !cancelled) setTileWarn(true);
        }
      });
    })();
    return () => {
      cancelled = true;
      map?.remove();
      map = null;
    };
  }, []);

  if (state === "no-key") {
    return (
      <div className="p-4">
        <p className="text-sm font-bold">Chưa có khóa Vietmap.</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Để hiện bản đồ kẹt xe, thêm khóa Vietmap vào biến môi trường{" "}
          <code className="rounded bg-bg px-1 py-0.5 text-xs">VIETMAP_API_KEY</code> rồi chạy lại
          máy chủ. Đăng ký khóa miễn phí ở Vietmap (không cần thẻ).
        </p>
      </div>
    );
  }

  if (state === "disabled") {
    return (
      <div className="p-4">
        <p className="text-sm font-bold">Lớp kẹt xe chưa được bật trên khóa này.</p>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Trên khóa trial, Vietmap tắt lớp kẹt xe mặc định. Liên hệ Vietmap qua Zalo OA hoặc
          email maps.info@vietmap.vn để nhờ bật lớp kẹt xe, rồi mở lại trang này. Tính phí:
          25 tile = 1 giao dịch.
        </p>
      </div>
    );
  }

  if (state === "error") {
    return (
      <div className="p-4">
        <p className="text-sm font-bold">Chưa tải được bản đồ kẹt xe.</p>
        <p className="mt-1 text-sm text-muted">Kiểm tra mạng rồi tải lại trang.</p>
      </div>
    );
  }

  return (
    <div className="relative">
      <div ref={containerRef} className="h-80 w-full" aria-label="Bản đồ kẹt xe TP.HCM" />
      {state === "loading" ? (
        <div className="absolute inset-0 flex items-center justify-center bg-white/60">
          <p className="text-sm text-muted">Đang tải bản đồ kẹt xe…</p>
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-line px-4 py-2 text-xs text-muted">
        <span>Màu trên đường thể hiện mức kẹt xe theo dữ liệu Vietmap.</span>
        <span className="font-semibold text-emerald-400">Xanh: thoáng</span>
        <span className="font-semibold text-amber-400">Vàng: chậm</span>
        <span className="font-semibold text-red-400">Đỏ: kẹt</span>
      </div>
      {tileWarn ? (
        <p className="border-t border-line px-4 py-2 text-xs text-amber-400">
          Một số đoạn đường chưa tải được lớp kẹt xe — có thể lớp này chưa được bật trên khóa
          Vietmap.
        </p>
      ) : null}
    </div>
  );
}
