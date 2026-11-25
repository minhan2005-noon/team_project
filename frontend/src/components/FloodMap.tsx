"use client";

import L from "leaflet";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  Circle,
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import type { FloodReport } from "@/lib/types";
import { floodBufferM, type AreaDetail, type GeoPoint } from "@/lib/routing";
import { EATERY_LABEL, type Eatery } from "@/lib/eateries";
import { MAP_CENTER, MAP_ZOOM, VIETNAM_BOUNDS } from "@/lib/mockData";
import { ageOpacity, severityOf, timeAgo } from "@/lib/flood";
import VerifyButtons from "./VerifyButtons";
import CompassControl from "./CompassControl";

interface FloodMapProps {
  reports: FloodReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: [number, number] | null;
  picking: boolean;
  onPick: (lat: number, lng: number) => void;
  votes: Record<string, "confirm" | "dispute">;
  onVote: (reportId: string, vote: "confirm" | "dispute") => void;
  routeGeometry: [number, number][] | null;
  routeCrossed: FloodReport[];
  routeFrom: GeoPoint | null;
  routeTo: GeoPoint | null;
  routePicking: "from" | "to" | null;
  onRoutePick: (lat: number, lng: number) => void;
  eateries: Eatery[];
  onBoundsChange: (bounds: [[number, number], [number, number]]) => void;
  onRouteToEatery: (eatery: Eatery) => void;
  reportAreas: Record<string, AreaDetail>;
  picked: { lat: number; lng: number } | null;
}

/* Bay tới điểm được chọn từ danh sách. */
function MapFocus({ focus }: { focus: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo(focus, 16, { duration: 1 });
  }, [focus, map]);
  return null;
}

/* Khi đang chọn vị trí báo ngập, bấm vào bản đồ sẽ chốt tọa độ đó.
   Khi đang chọn điểm đi/điểm đến cho tìm đường, bấm vào bản đồ sẽ chốt điểm đó. */
function MapClickHandler({
  picking,
  onPick,
  routePicking,
  onRoutePick,
}: {
  picking: boolean;
  onPick: (lat: number, lng: number) => void;
  routePicking: "from" | "to" | null;
  onRoutePick: (lat: number, lng: number) => void;
}) {
  useMapEvents({
    click(e) {
      if (picking) onPick(e.latlng.lat, e.latlng.lng);
      else if (routePicking) onRoutePick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

/* Báo khung bản đồ đang hiện cho component cha (để tải quán ăn trong khung
   đó) — lúc mở bản đồ và mỗi lần kéo/zoom xong. */
function MapBoundsReporter({
  onBoundsChange,
}: {
  onBoundsChange: (bounds: [[number, number], [number, number]]) => void;
}) {
  const map = useMap();
  const cbRef = useRef(onBoundsChange);
  cbRef.current = onBoundsChange;
  const report = () => {
    const b = map.getBounds();
    cbRef.current([
      [b.getSouth(), b.getWest()],
      [b.getNorth(), b.getEast()],
    ]);
  };
  useEffect(() => {
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map]);
  useMapEvents({
    moveend() {
      report();
    },
  });
  return null;
}

export default function FloodMap({
  reports,
  selectedId,
  onSelect,
  focus,
  picking,
  onPick,
  votes,
  onVote,
  routeGeometry,
  routeCrossed,
  routeFrom,
  routeTo,
  routePicking,
  onRoutePick,
  eateries,
  onBoundsChange,
  onRouteToEatery,
  reportAreas,
  picked,
}: FloodMapProps) {
  /* Popup nào đang mở thì ẩn tooltip của điểm đó để 2 khung không chồng lên nhau. */
  const [openPopupId, setOpenPopupId] = useState<string | null>(null);
  return (
    <MapContainer center={MAP_CENTER} zoom={MAP_ZOOM} bounds={VIETNAM_BOUNDS} scrollWheelZoom className="neon-map h-full w-full">
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      <CompassControl />
      <MapFocus focus={focus} />
      <MapBoundsReporter onBoundsChange={onBoundsChange} />
      <MapClickHandler picking={picking} onPick={onPick} routePicking={routePicking} onRoutePick={onRoutePick} />
      {eateries.map((e) => (
        <Marker
          key={e.id}
          position={[e.lat, e.lng]}
          icon={L.divIcon({
            className: "eatery-marker",
            html: `<div style="display:flex;align-items:center;justify-content:center;width:24px;height:24px;border-radius:50%;background:#f59e0b;color:#fff;font-weight:800;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3)">Ă</div>`,
            iconSize: [24, 24],
            iconAnchor: [12, 12],
          })}
        >
          <Popup>
            <div style={{ minWidth: 180 }}>
              <p style={{ fontWeight: 700 }}>{e.name}</p>
              <p style={{ margin: "4px 0", color: "#64748b", fontSize: 13 }}>{EATERY_LABEL[e.kind]}</p>
              <button
                type="button"
                onClick={() => onRouteToEatery(e)}
                style={{
                  marginTop: 6,
                  padding: "6px 12px",
                  borderRadius: 9999,
                  border: "none",
                  background: "#0891b2",
                  color: "#fff",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Chỉ đường tới đây
              </button>
            </div>
          </Popup>
        </Marker>
      ))}
      {routeGeometry ? (
        <>
          <Polyline positions={routeGeometry} pathOptions={{ color: "#e0f2fe", weight: 10, opacity: 0.7 }} />
          <Polyline positions={routeGeometry} pathOptions={{ color: "#0891b2", weight: 5, opacity: 0.95 }} />
        </>
      ) : null}
      {routeCrossed.map((r) => (
        <Circle
          key={"crossed-" + r.id}
          center={[r.latitude, r.longitude]}
          radius={floodBufferM(r)}
          pathOptions={{ color: "#ef4444", fillColor: "#ef4444", fillOpacity: 0.12, weight: 1, dashArray: "6 6" }}
        />
      ))}
      {routeFrom ? (
        <Marker
          position={[routeFrom.lat, routeFrom.lng]}
          icon={L.divIcon({
            className: "route-endpoint",
            html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#059669;color:#fff;font-weight:800;font-size:14px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3)">A</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          })}
          interactive={false}
        />
      ) : null}
      {routeTo ? (
        <Marker
          position={[routeTo.lat, routeTo.lng]}
          icon={L.divIcon({
            className: "route-endpoint",
            html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#e11d48;color:#fff;font-weight:800;font-size:14px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.3)">B</div>`,
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          })}
          interactive={false}
        />
      ) : null}
      {reports.map((r) => {
        const sev = severityOf(r.waterLevelCm);
        const op = ageOpacity(r.createdAt);
        const area = reportAreas[r.id];
        const selected = r.id === selectedId;
        const pingDur = sev.key === "nang" ? 1.6 : sev.key === "vua" ? 2.2 : 2.8;
        return (
          <Fragment key={r.id}>
            <Marker
              position={[r.latitude, r.longitude]}
              icon={L.divIcon({
                className: "flood-ping-wrap",
                html: `<div class="flood-ping" style="--ping:${sev.color};--ping-dur:${pingDur}s"></div>`,
                iconSize: [36, 36],
                iconAnchor: [18, 18],
              })}
              interactive={false}
            />
            <CircleMarker
              center={[r.latitude, r.longitude]}
              radius={9 + Math.min(r.waterLevelCm, 50) / 5}
              pathOptions={{
                color: selected ? "#0f172a" : sev.color,
                fillColor: sev.color,
                fillOpacity: op,
                weight: selected ? 3 : 2,
                opacity: op,
              }}
              eventHandlers={{ click: () => onSelect(r.id) }}
            >
              {openPopupId === r.id ? null : (
                <Tooltip direction="top" offset={[0, -16]} opacity={1}>
                  <div style={{ minWidth: 240, maxWidth: 280 }}>
                    <p style={{ fontWeight: 700 }}>{r.address}</p>
                    {area ? (
                      <div style={{ marginTop: 4, fontSize: 12, color: "#475569" }}>
                        {area.place ? <p>Địa điểm: {area.place}</p> : null}
                        {area.road ? <p>Đường: {area.road}</p> : null}
                        {area.neighbourhood ? <p>Hẻm/Khu phố: {area.neighbourhood}</p> : null}
                        {area.suburb ? <p>Phường: {area.suburb}</p> : null}
                        {area.cityDistrict ? <p>Quận: {area.cityDistrict}</p> : null}
                        {area.city ? <p>Thành phố: {area.city}</p> : null}
                        {area.state ? <p>Tỉnh: {area.state}</p> : null}
                      </div>
                    ) : (
                      <p style={{ marginTop: 4, fontSize: 12, color: "#94a3b8" }}>
                        Đang tải thông tin khu vực…
                      </p>
                    )}
                    <p style={{ marginTop: 6 }}>
                      Mức nước: <strong>{r.waterLevelCm} cm</strong> · {sev.label} · {timeAgo(r.createdAt)}
                    </p>
                    <p>
                      Báo bởi {r.authorName} · ✓ {r.confirmCount} đúng · ✕ {r.disputeCount} sai
                    </p>
                    {r.photoUrl ? (
                      <img
                        src={r.photoUrl}
                        alt={r.address}
                        style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 8, marginTop: 6 }}
                      />
                    ) : null}
                    <p style={{ marginTop: 6, fontSize: 12, color: "#0891b2", fontWeight: 700 }}>
                      Bấm để xem chi tiết
                    </p>
                  </div>
                </Tooltip>
              )}
              <Popup
                eventHandlers={{
                  add: () => setOpenPopupId(r.id),
                  remove: () => setOpenPopupId((cur) => (cur === r.id ? null : cur)),
                }}
              >
                <div style={{ minWidth: 220 }}>
                  <p style={{ fontWeight: 700 }}>{r.address}</p>
                  <p style={{ margin: "4px 0" }}>
                    Mức nước: <strong>{r.waterLevelCm} cm</strong> · {sev.label} ·{" "}
                    {timeAgo(r.createdAt)}
                  </p>
                  {r.photoUrl ? (
                    <img
                      src={r.photoUrl}
                      alt={r.address}
                      style={{ width: "100%", borderRadius: 8 }}
                    />
                  ) : null}
                  {r.description ? <p>{r.description}</p> : null}
                  <div style={{ marginTop: 8 }}>
                    <VerifyButtons
                      reportId={r.id}
                      confirmCount={r.confirmCount}
                      disputeCount={r.disputeCount}
                      vote={votes[r.id] ?? null}
                      onVote={onVote}
                    />
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          </Fragment>
        );
      })}
      {picked ? (
        <Marker
          position={[picked.lat, picked.lng]}
          icon={L.divIcon({
            className: "picked-pin-wrap",
            html: '<div class="picked-pin"></div>',
            iconSize: [28, 28],
            iconAnchor: [14, 14],
          })}
          interactive={false}
          zIndexOffset={1000}
        />
      ) : null}
    </MapContainer>
  );
}
