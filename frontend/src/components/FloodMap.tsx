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
import { SHOP_PRODUCTS, type PickupPoint } from "@/lib/shop";
import { MAP_CENTER, MAP_ZOOM, VIETNAM_BOUNDS } from "@/lib/mapConfig";
import { ageOpacity, displayAddress, drainEstimateLine, formatDateVn, severityOf, timeAgo } from "@/lib/flood";
import type { FloodHotspot, FloodZone, OnsiteVerdict, StoredReport, Verdict } from "@/lib/reports";
import VerifyButtons from "./VerifyButtons";
import OnsiteConfirm, { type OnsiteCoords } from "./OnsiteConfirm";
import CompassControl from "./CompassControl";

interface FloodMapProps {
  reports: StoredReport[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focus: [number, number] | null;
  picking: boolean;
  onPick: (lat: number, lng: number) => void;
  saving: boolean;
  onVote: (report: StoredReport, vote: Verdict | null) => void;
  onOnsiteConfirm: (report: StoredReport, verdict: OnsiteVerdict, coords: OnsiteCoords) => Promise<void>;
  routeGeometry: [number, number][] | null;
  routeCrossed: FloodReport[];
  routeFrom: GeoPoint | null;
  routeTo: GeoPoint | null;
  routePicking: "from" | "to" | null;
  onRoutePick: (lat: number, lng: number) => void;
  eateries: Eatery[];
  onBoundsChange: (bounds: [[number, number], [number, number]]) => void;
  onRouteToEatery: (eatery: Eatery) => void;
  pickupPoints: PickupPoint[];
  showPickupPoints: boolean;
  onRouteToPickup: (point: PickupPoint) => void;
  reportAreas: Record<string, AreaDetail>;
  picked: { lat: number; lng: number } | null;
  hotspots?: FloodHotspot[];
  showHotspots?: boolean;
  /* Vung hay ngap (05/12/2026): vung gom tu bao cao that, mac dinh bat. */
  zones?: FloodZone[];
  showZones?: boolean;
  onToggleZones?: () => void;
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
  useEffect(() => { cbRef.current = onBoundsChange; }, [onBoundsChange]);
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

/* Khi vào trang từ giới thiệu, trang bản đồ phóng to dần (scale 0.92 → 1) trong
   0.6s; Leaflet khởi tạo lúc bản đồ còn đang bị scale nên tile có thể lệch
   hoặc trống. Ép Leaflet tính lại kích thước sau khi hiệu ứng xong. */
function MapSizeFixer() {
  const map = useMap();
  useEffect(() => {
    const t = window.setTimeout(() => {
      map.invalidateSize();
    }, 700);
    return () => window.clearTimeout(t);
  }, [map]);
  return null;
}

export default function FloodMap({
  reports,
  selectedId,
  onSelect,
  focus,
  picking,
  onPick,
  saving,
  onVote,
  onOnsiteConfirm,
  routeGeometry,
  routeCrossed,
  routeFrom,
  routeTo,
  routePicking,
  onRoutePick,
  eateries,
  onBoundsChange,
  onRouteToEatery,
  pickupPoints,
  showPickupPoints,
  onRouteToPickup,
  reportAreas,
  picked,
  hotspots = [],
  showHotspots = false,
  zones = [],
  showZones = true,
  onToggleZones,
}: FloodMapProps) {
  /* Popup nào đang mở thì ẩn tooltip của điểm đó để 2 khung không chồng lên nhau. */
  const [openPopupId, setOpenPopupId] = useState<string | null>(null);
  const [tileMode, setTileMode] = useState<"dark" | "osm">("osm");
  return (
    <div className="relative h-full w-full">
      {/* Vung hay ngap (05/12/2026): nut bat/tat + giai thich ngan ngay
          tren nut doi nen ban do — vung chi tu bao cao that, khong phai
          dang ngap luc nay. */}
      {onToggleZones ? (
        <div className="absolute bottom-20 left-3 z-[450] flex max-w-[240px] flex-col gap-1 rounded-2xl border border-line bg-white/95 px-3 py-2 shadow-lg backdrop-blur">
          <button
            type="button"
            onClick={onToggleZones}
            className="text-left text-xs font-bold text-orange-700 hover:text-orange-800"
          >
            {showZones ? `✓ Vùng hay ngập${zones.length ? ` (${zones.length})` : ""}` : "Vùng hay ngập"}
          </button>
          <p className="text-[11px] leading-snug text-muted">
            Vùng từng ngập nhiều lần, từ báo cáo đã có — không phải ngập lúc này.
          </p>
        </div>
      ) : null}
      <button
        type="button"
        onClick={() => setTileMode((m) => (m === "dark" ? "osm" : "dark"))}
        className="absolute bottom-8 left-3 z-[450] rounded-full border border-line bg-white/95 px-3 py-1.5 text-xs font-bold text-sky-700 shadow-lg backdrop-blur hover:bg-sky-50"
      >
        {tileMode === "dark" ? "Nền tối · Đổi sang nền sáng" : "Nền sáng · Đổi sang nền tối"}
      </button>
      <MapContainer center={MAP_CENTER} zoom={MAP_ZOOM} bounds={VIETNAM_BOUNDS} scrollWheelZoom className="neon-map h-full w-full">
        {tileMode === "dark" ? (
          <>
            <TileLayer
              attribution='&copy; Esri &mdash; Source: Esri, HERE, Garmin, OpenStreetMap contributors, and the GIS user community'
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}"
            />
            <TileLayer
              url="https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}"
            />
          </>
        ) : (
          <TileLayer
            attribution='&copy; OpenStreetMap contributors'
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
        )}
      <CompassControl />
      <MapFocus focus={focus} />
      <MapBoundsReporter onBoundsChange={onBoundsChange} />
      <MapSizeFixer />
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
                  background: "#0ea5e9",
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
      {showPickupPoints
        ? pickupPoints.map((p) => {
            const items = SHOP_PRODUCTS.filter((s) => s.pickupPointId === p.id);
            return (
              <Marker
                key={p.id}
                position={[p.lat, p.lng]}
                icon={L.divIcon({
                  className: "pickup-marker",
                  html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:#10b981;color:#fff;font-weight:800;font-size:13px;border:2px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.35)">M</div>`,
                  iconSize: [28, 28],
                  iconAnchor: [14, 14],
                })}
              >
                <Popup>
                  <div style={{ minWidth: 200 }}>
                    <p style={{ fontWeight: 700 }}>{p.name}</p>
                    <p style={{ margin: "4px 0", color: "#64748b", fontSize: 13 }}>{p.address}</p>
                    <p style={{ margin: "4px 0", color: "#059669", fontSize: 13, fontWeight: 700 }}>
                      Lấy ngay, không cần đợi · Mở cửa {p.hours}
                    </p>
                    <p style={{ margin: "4px 0", fontSize: 13 }}>
                      Có sẵn: {items.map((s) => s.name).join(", ")}
                    </p>
                    <button
                      type="button"
                      onClick={() => onRouteToPickup(p)}
                      style={{
                        marginTop: 6,
                        padding: "6px 12px",
                        borderRadius: 9999,
                        border: "none",
                        background: "#10b981",
                        color: "#fff",
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: "pointer",
                      }}
                    >
                      Chỉ đường tới lấy
                    </button>
                  </div>
                </Popup>
              </Marker>
            );
          })
        : null}
      {showHotspots
        ? hotspots.map((h) => {
            const color = h.severity === "nang" ? "#ef4444" : h.severity === "vua" ? "#f59e0b" : "#0ea5e9";
            return (
              <Circle
                key={h.id}
                center={[h.centerLat, h.centerLng]}
                radius={h.radiusM}
                pathOptions={{
                  color,
                  fillColor: color,
                  fillOpacity: 0.14,
                  weight: 2,
                  dashArray: "8 6",
                }}
              >
                <Tooltip direction="top" opacity={1}>
                  <div style={{ minWidth: 180 }}>
                    <p style={{ fontWeight: 800, color }}>Vùng ngập tập trung ({h.reportCount} điểm)</p>
                    <p>Mực nước tối đa: {h.maxWaterLevelCm} cm · TB: {h.avgWaterLevelCm} cm</p>
                  </div>
                </Tooltip>
              </Circle>
            );
          })
        : null}
      {/* Vung hay ngap (05/12/2026): vong tron cam nhat, khac han ghim
          diem ngap — bam vao thi popup noi ro day la vung TUNG ngap
          nhieu lan, khong phai dang ngap luc nay. */}
      {showZones
        ? zones.map((z) => (
            <Circle
              key={`zone-${z.centerLat}-${z.centerLng}`}
              center={[z.centerLat, z.centerLng]}
              radius={z.radiusM}
              pathOptions={{
                color: "#ea580c",
                fillColor: "#ea580c",
                fillOpacity: 0.12,
                weight: 2,
                dashArray: "8 6",
              }}
            >
              <Popup>
                <div style={{ minWidth: 200 }}>
                  <p style={{ fontWeight: 700 }}>Khu vực từng ngập {z.count} lần</p>
                  <p style={{ margin: "4px 0" }}>Lần gần nhất: {formatDateVn(z.lastAt)}</p>
                  {z.streets.length > 0 ? (
                    <p style={{ margin: "4px 0" }}>Đường: {z.streets.join(", ")}</p>
                  ) : null}
                  <p style={{ margin: "4px 0", color: "#64748b", fontSize: 13 }}>
                    Vùng từng ngập nhiều lần, không phải đang ngập lúc này.
                  </p>
                </div>
              </Popup>
            </Circle>
          ))
        : null}
      {routeGeometry ? (
        <>
          <Polyline positions={routeGeometry} pathOptions={{ color: "#075985", weight: 10, opacity: 0.9 }} />
          <Polyline positions={routeGeometry} pathOptions={{ color: "#0ea5e9", weight: 5, opacity: 0.95 }} />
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
        const isResolved = r.status === "RESOLVED";
        const sev = severityOf(r.waterLevelCm);
        const markerColor = isResolved ? "#10b981" : sev.color;
        const op = isResolved ? 0.55 : ageOpacity(r.createdAt);
        const area = reportAreas[r.latitude + "," + r.longitude];
        const selected = r.id === selectedId;
        const pingDur = sev.key === "nang" ? 1.6 : sev.key === "vua" ? 2.2 : 2.8;
        return (
          <Fragment key={r.id}>
            {!isResolved ? (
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
            ) : null}
            <CircleMarker
              center={[r.latitude, r.longitude]}
              radius={9 + Math.min(r.waterLevelCm, 50) / 5}
              pathOptions={{
                color: selected ? "#0b2447" : markerColor,
                fillColor: markerColor,
                fillOpacity: op,
                weight: selected ? 3 : 2,
                opacity: op,
              }}
              eventHandlers={{ click: () => onSelect(r.id) }}
            >
              {openPopupId === r.id ? null : (
                <Tooltip direction="top" offset={[0, -16]} opacity={1}>
                  <div style={{ minWidth: 240, maxWidth: 280 }}>
                    <p style={{ fontWeight: 700 }}>{displayAddress(r)}</p>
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
                    ) : null}
                    <p style={{ marginTop: 6 }}>
                      Mức nước: <strong>{r.waterLevelCm} cm</strong> · {sev.label} · {timeAgo(r.createdAt)}
                    </p>
                    <p>
                      Báo bởi {r.authorName} · ✓ {r.confirmCount} đúng · ✕ {r.disputeCount} sai
                    </p>
                    {r.photoUrl ? (
                      <img
                        src={r.photoUrl}
                        alt={displayAddress(r)}
                        style={{ width: "100%", height: 80, objectFit: "cover", borderRadius: 8, marginTop: 6 }}
                      />
                    ) : null}
                    <p style={{ marginTop: 6, fontSize: 12, color: "#0284c7", fontWeight: 700 }}>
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
                  <p style={{ fontWeight: 700 }}>{displayAddress(r)}</p>
                  <p style={{ margin: "4px 0" }}>
                    Mức nước: <strong>{r.waterLevelCm} cm</strong> · {sev.label} ·{" "}
                    {timeAgo(r.createdAt)}
                  </p>
                  {drainEstimateLine(r.estimatedClearInHours) ? (
                    <p style={{ margin: "4px 0" }}>{drainEstimateLine(r.estimatedClearInHours)}</p>
                  ) : null}
                  {r.photoUrl ? (
                    <img
                      src={r.photoUrl}
                      alt={displayAddress(r)}
                      style={{ width: "100%", borderRadius: 8 }}
                    />
                  ) : null}
                  {r.description ? <p>{r.description}</p> : null}
                  <div style={{ marginTop: 8 }}>
                    <VerifyButtons
                      report={r}
                      busy={saving}
                      onVote={onVote}
                    />
                    <OnsiteConfirm key={r.id} report={r} onConfirm={onOnsiteConfirm} />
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
    </div>
  );
}
