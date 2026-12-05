"use client";

import L from "leaflet";
import { Fragment, useEffect, useRef, useState } from "react";
import {
  AttributionControl,
  Circle,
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
import { ageOpacity, displayAddress, drainEstimateLine, floodAdvice, formatDateVn, pinSeverityColor, severityOf, timeAgo } from "@/lib/flood";
import type { FloodHotspot, FloodZone, OnsiteVerdict, StoredReport, Verdict } from "@/lib/reports";
import VerifyButtons from "./VerifyButtons";
import OnsiteConfirm, { type OnsiteCoords } from "./OnsiteConfirm";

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
  /* Tim kiem tren ban do (05/12/2026, giao dien moi): o tim kiem noi
     tren ban do, loc danh sach theo ten duong (state nam o FloodApp). */
  query: string;
  onQueryChange: (q: string) => void;
  onToast?: (msg: string) => void;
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

/* The chi tiet dang popup tren ban do (05/12/2026, theo mau): huy hieu
   trang thai + ten duong to + "cm · loi khuyen ngan" + so nguoi xac
   nhan + thoi gian bao + uoc luong rut nuoc + anh/mo ta + nut xac
   minh tai cho. */
function MapPopupCard({
  report,
  saving,
  onVote,
  onOnsiteConfirm,
}: {
  report: StoredReport;
  saving: boolean;
  onVote: (report: StoredReport, vote: Verdict | null) => void;
  onOnsiteConfirm: (report: StoredReport, verdict: OnsiteVerdict, coords: OnsiteCoords) => Promise<void>;
}) {
  const isResolved = report.status === "RESOLVED";
  return (
    <div style={{ minWidth: 240, maxWidth: 280 }}>
      <span
        style={{
          display: "inline-flex",
          borderRadius: 15,
          padding: "5px 12px",
          fontSize: 13,
          fontWeight: 600,
          background: isResolved ? "#E6F4F1" : "#FFF0E4",
          color: isResolved ? "#328A7B" : "#EA580C",
        }}
      >
        {isResolved ? "Đã rút" : "Đang ngập"}
      </span>
      <p style={{ margin: "10px 0 0", fontSize: 21, fontWeight: 700, lineHeight: 1.25, color: "#0B2447" }}>
        {displayAddress(report)}
      </p>
      <p style={{ margin: "6px 0 0", fontSize: 14, color: "#587286" }}>
        {report.waterLevelCm} cm · {floodAdvice(report.waterLevelCm, isResolved)}
      </p>
      <p style={{ margin: "10px 0 0", fontSize: 13, fontWeight: 600, color: "#328A7B" }}>
        ✓ {report.confirmCount} người xác nhận
      </p>
      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#587286" }}>
        Báo {timeAgo(report.createdAt)}
      </p>
      {drainEstimateLine(report.estimatedClearInHours) ? (
        <p style={{ margin: "4px 0 0", fontSize: 12, color: "#587286" }}>
          {drainEstimateLine(report.estimatedClearInHours)}
        </p>
      ) : null}
      {report.photoUrl ? (
        <img
          src={report.photoUrl}
          alt={displayAddress(report)}
          style={{ width: "100%", borderRadius: 8, marginTop: 8 }}
        />
      ) : null}
      {report.description ? <p style={{ margin: "8px 0 0" }}>{report.description}</p> : null}
      <div style={{ marginTop: 10 }}>
        <VerifyButtons
          report={report}
          busy={saving}
          onVote={onVote}
        />
        <OnsiteConfirm key={report.id} report={report} onConfirm={onOnsiteConfirm} />
      </div>
    </div>
  );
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
  query,
  onQueryChange,
  onToast,
}: FloodMapProps) {
  /* Popup nào đang mở thì ẩn tooltip của điểm đó để 2 khung không chồng lên nhau. */
  const [openPopupId, setOpenPopupId] = useState<string | null>(null);
  const [tileMode, setTileMode] = useState<"dark" | "osm">("osm");
  const mapRef = useRef<L.Map | null>(null);

  /* Nut "vi tri cua toi" tren ban do: bay toi cho nguoi dung dang dung.
     Loi (tu choi quyen / khong lay duoc) thi bao bang toast chu khong
     hien khung loi rieng. */
  function handleLocate() {
    if (!("geolocation" in navigator)) {
      onToast?.("Trình duyệt không hỗ trợ lấy vị trí.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        mapRef.current?.flyTo([pos.coords.latitude, pos.coords.longitude], 16, { duration: 1 });
      },
      () => onToast?.("Không lấy được vị trí của bạn, kiểm tra quyền vị trí."),
      { timeout: 10000, enableHighAccuracy: false },
    );
  }

  return (
    <div className="relative h-full w-full">
      {/* Tim kiem noi tren ban do (05/12/2026, theo mau): vien kinh,
          placeholder "Tim duong, dia diem…" — loc danh sach theo ten
          duong (state o FloodApp). Tren mobile thi rong full chieu. */}
      <div className="absolute left-3 right-3 top-3 z-[450] lg:left-3 lg:right-auto lg:w-[440px]">
        <div className="glass flex h-[58px] items-center gap-2.5 rounded-[19px] px-4">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#587286" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10" cy="10" r="6" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            value={query}
            onChange={(e) => onQueryChange(e.target.value)}
            placeholder="Tìm đường, địa điểm…"
            aria-label="Tìm đường, địa điểm"
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-[#587286]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQueryChange("")}
              aria-label="Xóa tìm kiếm"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EDF5F7] text-sm font-bold text-[#587286] hover:text-ink"
            >
              ×
            </button>
          ) : null}
        </div>
      </div>

      {/* Cum nut phai ban do (05/12/2026, theo mau): doi nen toi/sang
          (bieu tuong trang), phong to/thu nho, vi tri cua toi. */}
      <div className="absolute right-3 top-[76px] z-[450] flex flex-col gap-3 lg:top-3">
        <button
          type="button"
          onClick={() => setTileMode((m) => (m === "dark" ? "osm" : "dark"))}
          title={tileMode === "dark" ? "Đổi sang nền sáng" : "Đổi sang nền tối"}
          aria-label={tileMode === "dark" ? "Đổi sang nền sáng" : "Đổi sang nền tối"}
          className="glass flex h-14 w-14 items-center justify-center rounded-[19px] text-ink transition hover:brightness-95"
        >
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M20 16A9 9 0 0 1 8 4a9 9 0 1 0 12 12Z" />
          </svg>
        </button>
        <div className="glass flex h-[126px] w-14 flex-col items-center rounded-[20px] py-1">
          <button
            type="button"
            onClick={() => mapRef.current?.zoomIn()}
            aria-label="Phóng to bản đồ"
            className="flex h-12 w-12 items-center justify-center rounded-full text-ink transition hover:bg-[#EDF5F7]"
          >
            <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 4v16M4 12h16" />
            </svg>
          </button>
          <span className="h-px w-8 bg-[#E7EFF2]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => mapRef.current?.zoomOut()}
            aria-label="Thu nhỏ bản đồ"
            className="flex h-12 w-12 items-center justify-center rounded-full text-[30px] leading-none text-ink transition hover:bg-[#EDF5F7]"
          >
            −
          </button>
        </div>
        <button
          type="button"
          onClick={handleLocate}
          title="Về vị trí của tôi"
          aria-label="Về vị trí của tôi"
          className="glass flex h-14 w-14 items-center justify-center rounded-[19px] text-ink transition hover:brightness-95"
        >
          <svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="7" />
            <circle cx="12" cy="12" r="2" />
            <path d="M12 1v4m0 14v4M1 12h4m14 0h4" />
          </svg>
        </button>
      </div>

      {/* Vung hay ngap (05/12/2026): the kinh goc duoi trai ban do — icon
          song cam + ten + cong tac bat/tat (gradient ngoc luc bat) +
          2 dong giai thich. Vung chi tu bao cao that, khong phai dang
          ngap luc nay. */}
      {onToggleZones ? (
        <div className="glass absolute bottom-10 left-3 z-[450] w-[380px] max-w-[calc(100%-24px)] rounded-[22px] px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#EA580C" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 7q3-4 6 0t6 0 8 0M2 13q3-4 6 0t6 0 8 0M2 19q3-4 6 0t6 0 8 0" />
            </svg>
            <span className="text-base font-semibold text-ink">
              Vùng hay ngập{zones.length ? ` (${zones.length})` : ""}
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={showZones}
              aria-label="Bật hoặc tắt lớp vùng hay ngập"
              onClick={onToggleZones}
              className="zone-switch ml-auto"
            >
              <span className="zone-switch-knob" />
            </button>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-[#587286]">
            Vùng từng ngập nhiều lần, từ báo cáo đã có.
          </p>
          <p className="text-xs leading-relaxed text-[#587286]">Không phải ngập lúc này.</p>
        </div>
      ) : null}
      <MapContainer
        ref={mapRef}
        center={MAP_CENTER}
        zoom={MAP_ZOOM}
        bounds={VIETNAM_BOUNDS}
        scrollWheelZoom
        zoomControl={false}
        attributionControl={false}
        className="neon-map h-full w-full"
      >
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
      <AttributionControl position="bottomleft" prefix={false} />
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
      {/* Vung hay ngap (05/12/2026): vong tron theo mau — vien net dut
          #DCA473, to #F3AD68 12%. Bam vao thi popup noi ro day la vung
          TUNG ngap nhieu lan, khong phai dang ngap luc nay. */}
      {showZones
        ? zones.map((z) => (
            <Circle
              key={`zone-${z.centerLat}-${z.centerLng}`}
              center={[z.centerLat, z.centerLng]}
              radius={z.radiusM}
              pathOptions={{
                color: "#DCA473",
                fillColor: "#F3AD68",
                fillOpacity: 0.12,
                weight: 2,
                dashArray: "7 7",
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
      {/* Ghim diem ngap (05/12/2026, theo mau): hinh tron co so cm ben
          trong (✓ neu da rut), vien trang 4px, vong hao quang mo cung
          mau; mau theo muc ngap (nhe #0EA5E9, vua #EA580C, nang
          #C45151, da rut #328A7B). Diem cu mo dan theo thoi gian nhu
          cu (ageOpacity); diem dang chon co vong dam quanh. */}
      {reports.map((r) => {
        const isResolved = r.status === "RESOLVED";
        const sev = severityOf(r.waterLevelCm);
        const pinColor = pinSeverityColor(r.waterLevelCm, isResolved);
        const op = isResolved ? 0.55 : ageOpacity(r.createdAt);
        const area = reportAreas[r.latitude + "," + r.longitude];
        const selected = r.id === selectedId;
        const label = isResolved ? "✓" : String(r.waterLevelCm);
        return (
          <Marker
            key={r.id}
            position={[r.latitude, r.longitude]}
            icon={L.divIcon({
              className: "flood-pin-wrap",
              html: `<div class="flood-pin${selected ? " flood-pin-sel" : ""}" style="--pin:${pinColor};opacity:${op}"><span class="flood-pin-halo"></span><span class="flood-pin-dot">${label}</span></div>`,
              iconSize: [52, 52],
              iconAnchor: [26, 26],
            })}
            eventHandlers={{ click: () => onSelect(r.id) }}
          >
            {openPopupId === r.id ? null : (
              <Tooltip direction="top" offset={[0, -30]} opacity={1}>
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
              <MapPopupCard report={r} saving={saving} onVote={onVote} onOnsiteConfirm={onOnsiteConfirm} />
            </Popup>
          </Marker>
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
