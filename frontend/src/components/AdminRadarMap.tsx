"use client";

/* Ban 4 quan tri: ban do radar toi o trung tam trang /admin.
   Chi trinh bay du lieu bao cao san co (ghim cho duyet nhap nhay cam,
   dang ngap phat sang xanh, da rut ngoc, tu choi do hong mo). Bam ghim
   chi lam noi bat the tuong ung trong danh sach, khong doi logic duyet. */

import L from "leaflet";
import { useEffect, useMemo } from "react";
import { AttributionControl, MapContainer, Marker, TileLayer, Tooltip, useMap } from "react-leaflet";
import { displayAddress } from "@/lib/flood";
import type { StoredReport } from "@/lib/reports";

const STATUS_META: Record<string, { label: string; color: string; cls: string }> = {
  PENDING: { label: "Chờ duyệt", color: "#fb923c", cls: "is-pending" },
  ACTIVE: { label: "Đang ngập", color: "#38bdf8", cls: "is-active" },
  RESOLVED: { label: "Đã rút", color: "#2dd4bf", cls: "is-resolved" },
  REJECTED: { label: "Bị từ chối", color: "#fb7185", cls: "is-rejected" },
};

function FitToReports({ reports, selectedId }: { reports: StoredReport[]; selectedId: string | null }) {
  const map = useMap();
  const points = useMemo(
    () => reports.filter((r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude)),
    [reports],
  );
  useEffect(() => {
    const selected = points.find((r) => r.id === selectedId);
    if (selected) {
      map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 13), { duration: 0.8 });
      return;
    }
    if (points.length === 0) return;
    if (points.length === 1) {
      map.setView([points[0].latitude, points[0].longitude], 13);
      return;
    }
    const bounds = L.latLngBounds(points.map((r) => [r.latitude, r.longitude] as [number, number]));
    map.fitBounds(bounds.pad(0.18), { maxZoom: 14 });
    // Chi can khung khi danh sach doi lon, khong giat khi keo ban do.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points.length, selectedId]);
  useEffect(() => {
    const t = window.setTimeout(() => map.invalidateSize(), 350);
    return () => window.clearTimeout(t);
  }, [map]);
  return null;
}

export default function AdminRadarMap({
  reports,
  selectedId,
  onSelect,
}: {
  reports: StoredReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  const pins = reports.filter(
    (r) => Number.isFinite(r.latitude) && Number.isFinite(r.longitude) && r.status !== "REJECTED",
  );
  const center: [number, number] =
    pins.length > 0 ? [pins[0].latitude, pins[0].longitude] : [10.7769, 106.7009];
  return (
    <div className="ui-v4-radar-wrap">
      <MapContainer
        center={center}
        zoom={12}
        scrollWheelZoom
        zoomControl={false}
        attributionControl={false}
        className="ui-v4-radar-map"
      >
        <TileLayer
          attribution="&copy; Esri &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors"
          url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
        />
        <TileLayer url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}" />
        <AttributionControl position="bottomleft" prefix={false} />
        <FitToReports reports={pins} selectedId={selectedId} />
        {pins.map((r) => {
          const meta = STATUS_META[r.status ?? "ACTIVE"] ?? STATUS_META.ACTIVE;
          const selected = r.id === selectedId;
          return (
            <Marker
              key={r.id}
              position={[r.latitude, r.longitude]}
              eventHandlers={{ click: () => onSelect(r.id) }}
              icon={L.divIcon({
                className: "ui-v4-pin-wrap",
                html: `<span class="ui-v4-pin ${meta.cls}${selected ? " is-selected" : ""}" style="--pin:${meta.color}"><i></i><b>${r.waterLevelCm}</b></span>`,
                iconSize: [46, 46],
                iconAnchor: [23, 23],
              })}
            >
              <Tooltip direction="top" offset={[0, -20]} opacity={0.95}>
                {meta.label} · {r.waterLevelCm} cm — {displayAddress(r)}
              </Tooltip>
            </Marker>
          );
        })}
      </MapContainer>
      <div className="ui-v4-radar-sweep" aria-hidden="true" />
      <div className="ui-v4-radar-legend" aria-hidden="true">
        <span><i className="dot-pending" />Chờ duyệt</span>
        <span><i className="dot-active" />Đang ngập</span>
        <span><i className="dot-resolved" />Đã rút</span>
      </div>
      {pins.length === 0 ? (
        <p className="ui-v4-radar-empty">Chưa có điểm nào để hiện trên bản đồ radar.</p>
      ) : null}
    </div>
  );
}
