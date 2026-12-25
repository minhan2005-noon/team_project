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
import { searchPlaces, normalizeVi, type PlaceSuggestion } from "@/lib/placeSearch";
import { EATERY_LABEL, type Eatery } from "@/lib/eateries";
import { SHOP_PRODUCTS, type PickupPoint } from "@/lib/shop";
import { MAP_CENTER, MAP_ZOOM } from "@/lib/mapConfig";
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
  onZoomChange?: (zoom: number) => void;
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
     tren ban do, chi goi y dia diem that + bay ban do — KHONG loc
     danh sach diem ngap (08/12/2026: go chu vao day tung lam mat
     ghimm vi chung state voi bo loc danh sach). Loc danh sach co o
     rieng trong sidebar (state o FloodApp). */
  query: string;
  onQueryChange: (q: string) => void;
  onToast?: (msg: string) => void;
  /* Chon 1 dia diem tu goi y tim kiem: FloodApp bay ban do toi do. */
  onPickPlace?: (p: PlaceSuggestion) => void;
  /* Dia diem vua chon (08/12/2026): cam ghim rieng tren ban do de
     biet web vua chon cho nao — khac ghimm diem ngap (tron co so cm),
     giu toi khi chon dia diem khac hoac xoa o tim kiem. */
  pickedPlace?: PlaceSuggestion | null;
  onClearPickedPlace?: () => void;
  /* Tam ban do dang xem — gui kem khi go tim kiem de pha the hoa giua
     cac duong trung ten (gan tam hon thi thang). */
  searchCenter?: { lat: number; lng: number } | null;
  /* Dan duong truc tiep (05/12/2026): vi tri GPS that cua nguoi dung +
     mui ten chi huong; ban do tu di theo khi dang dan. */
  navPosition?: { lat: number; lng: number; heading: number | null; accuracy: number } | null;
  navigating?: boolean;
  /* Khung tim duong dang mo tren ban do (08/12/2026): an o tim kiem
     chung tren ban do (tranh 2 o tim kiem chong nhau) va an cum nut
     phai tren dien thoai (tranh khung tim duong che mat). */
  routeOpen?: boolean;
}

/* Bay tới điểm được chọn từ danh sách. */
function MapFocus({ focus }: { focus: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (focus) map.flyTo(focus, 16, { duration: 1 });
  }, [focus, map]);
  return null;
}

/* Khi co tuyen duong moi hien len (bam "Tim duong"), zoom sat vao chinh
   con duong do thay vi nhin toan thanh pho — nhu Google Maps chi duong.
   Khi dang dan duong thi khong zoom lai de khoi giat man hinh (luc do
   ban do di theo mui ten GPS). */
function RouteZoom({ geometry, navigating }: { geometry: [number, number][] | null; navigating: boolean }) {
  const map = useMap();
  const prevKey = useRef("");
  useEffect(() => {
    if (!geometry || geometry.length < 2 || navigating) return;
    const key =
      geometry.length + ":" + geometry[0][0] + "," + geometry[0][1] + ":" +
      geometry[geometry.length - 1][0] + "," + geometry[geometry.length - 1][1];
    if (key === prevKey.current) return;
    prevKey.current = key;
    /* Tren dien thoai, chu them khoang duoi cho tam chan dang thu gon
       (~160px) de tuyen khong bi che mat phan duoi. */
    const bottomPad = typeof window !== "undefined" && window.innerWidth < 1024 ? 180 : 24;
    map.fitBounds(L.latLngBounds(geometry.map(([lat, lng]) => [lat, lng] as [number, number])), {
      padding: [24, 24],
      paddingBottomRight: [24, bottomPad],
      maxZoom: 17,
    });
  }, [geometry, navigating, map]);
  return null;
}

/* Dan duong: ban do luon giu mui ten GPS trong tam nhin. */
function NavFollow({
  position,
  navigating,
}: {
  position: { lat: number; lng: number } | null;
  navigating: boolean;
}) {
  const map = useMap();
  useEffect(() => {
    if (!navigating || !position) return;
    /* Tren dien thoai, dat mui ten len tren tam chan dang thu gon
       (~160px) thay vi chinh giua ban do: doi tam ban do xuong 90px
       (mui ten hien cao hon tam 90px). */
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      const pt = map.latLngToContainerPoint([position.lat, position.lng]);
      map.panTo(map.containerPointToLatLng([pt.x, pt.y + 90]), { animate: true });
      return;
    }
    map.panTo([position.lat, position.lng], { animate: true });
  }, [position, navigating, map]);
  return null;
}

/* Mui ten dan duong (kieu Google Maps): tam giac xanh xoay theo huong
   di chuyen; chua co huong thi hien cham tron xanh. */
function navArrowHtml(heading: number | null): string {
  if (heading === null || !Number.isFinite(heading)) {
    return `<div style="display:flex;align-items:center;justify-content:center;width:44px;height:44px"><div style="width:18px;height:18px;border-radius:50%;background:#0ea5e9;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,0.4)"></div></div>`;
  }
  return `<div style="display:flex;align-items:center;justify-content:center;width:44px;height:44px"><svg width="34" height="34" viewBox="0 0 34 34" style="transform:rotate(${heading}deg);filter:drop-shadow(0 2px 4px rgba(0,0,0,0.4))"><path d="M17 3 L27 27 L17 21 L7 27 Z" fill="#0ea5e9" stroke="#fff" stroke-width="2" stroke-linejoin="round"/></svg></div>`;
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
  onZoomChange,
}: {
  onBoundsChange: (bounds: [[number, number], [number, number]]) => void;
  onZoomChange?: (zoom: number) => void;
}) {
  const map = useMap();
  const cbRef = useRef(onBoundsChange);
  useEffect(() => { cbRef.current = onBoundsChange; }, [onBoundsChange]);
  const zoomRef = useRef(onZoomChange);
  useEffect(() => { zoomRef.current = onZoomChange; }, [onZoomChange]);
  const report = () => {
    const b = map.getBounds();
    cbRef.current([
      [b.getSouth(), b.getWest()],
      [b.getNorth(), b.getEast()],
    ]);
    zoomRef.current?.(map.getZoom());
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
  /* Ban do mobile doi kich thuoc khi xoay man hinh / thanh trinh duyet
     hien-an (dvh thay doi): tinh lai kich thuoc Leaflet theo khung
     that, tranh tile lech hoac vung xam. */
  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
    });
    observer.observe(map.getContainer());
    return () => observer.disconnect();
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
  onZoomChange,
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
  onPickPlace,
  pickedPlace = null,
  onClearPickedPlace,
  searchCenter = null,
  navPosition = null,
  navigating = false,
  routeOpen = false,
}: FloodMapProps) {
  /* Popup nào đang mở thì ẩn tooltip của điểm đó để 2 khung không chồng lên nhau. */
  const [openPopupId, setOpenPopupId] = useState<string | null>(null);
  const [tileMode, setTileMode] = useState<"dark" | "osm">("osm");
  const mapRef = useRef<L.Map | null>(null);

  /* Go y dia diem that khi go (05/12/2026): o tim kiem truoc day chi loc
     danh sach diem ngap nen go ten duong khac thi khong ra gi. Gio go
     >= 3 ky tu thi goi /api/geocode (debounce 300 ms) va hien goi y duoi
     o nhap — dia diem bat ky, kem dia chi day du. Danh sach diem ngap
     khop ten van hien ben duoi muc dia diem. */
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  const [searching, setSearching] = useState(false);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const pickedNameRef = useRef("");
  const searchVersion = useRef(0);
  /* Tam ban do moi nhat (ref de effect tim kiem khong phai chay lai
     moi lan keo ban do) — cap nhat trong effect, khong doc/ghi ref
     luc render. */
  const searchCenterRef = useRef(searchCenter);
  useEffect(() => {
    searchCenterRef.current = searchCenter;
  });
  useEffect(() => {
    const q = query.trim();
    if (q.length < 3 || q === pickedNameRef.current) {
      setSuggestions([]);
      setSearching(false);
      return;
    }
    setSearching(true);
    const version = ++searchVersion.current;
    const t = window.setTimeout(() => {
      void searchPlaces(q, searchCenterRef.current)
        .then((list) => {
          if (version !== searchVersion.current) return;
          setSuggestions(list);
          setSearching(false);
          setSuggestOpen(true);
        })
        .catch(() => {
          if (version !== searchVersion.current) return;
          setSuggestions([]);
          setSearching(false);
          setSuggestOpen(true);
        });
    }, 300);
    return () => window.clearTimeout(t);
  }, [query]);

  function closeSuggestions() {
    searchVersion.current++;
    setSuggestOpen(false);
  }

  function handlePickPlace(p: PlaceSuggestion) {
    pickedNameRef.current = p.name;
    closeSuggestions();
    onPickPlace?.(p);
  }

  function handleClearQuery() {
    pickedNameRef.current = "";
    closeSuggestions();
    onClearPickedPlace?.();
    onQueryChange("");
  }

  /* Diem ngap khop ten trong o tim kiem — loc TAI DAY theo ten (khong
     dau), vi danh sach truyen vao khong con loc san theo o tim kiem
     nua (08/12/2026). */
  const reportMatches = (() => {
    const qNorm = normalizeVi(query.trim());
    if (!qNorm) return [];
    return reports.filter((r) => normalizeVi(displayAddress(r)).includes(qNorm)).slice(0, 5);
  })();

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
          placeholder "Tim duong, dia diem…" — chi goi y dia diem that
          tu /api/geocode (go >= 3 ky tu, debounce 300 ms) + goi y
          diem ngap khop ten; go chu khong loc ghimm tren ban do
          (08/12/2026). Tren mobile thi rong full chieu. */}
      {suggestOpen && !routeOpen ? (
        <div className="fixed inset-0 z-[440]" aria-hidden="true" onClick={closeSuggestions} />
      ) : null}
      <div className={"ui-v2-search absolute left-3 right-3 top-3 z-[450] lg:left-3 lg:right-auto lg:w-[440px]" + (routeOpen ? " hidden" : "")}>
        <div className="glass flex h-[58px] items-center gap-2.5 rounded-[19px] px-4">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#587286" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="10" cy="10" r="6" />
            <path d="m15 15 6 6" />
          </svg>
          <input
            value={query}
            onChange={(e) => { pickedNameRef.current = ""; onQueryChange(e.target.value); }}
            onFocus={() => { if (query.trim() || suggestions.length > 0) setSuggestOpen(true); }}
            onKeyDown={(e) => { if (e.key === "Escape") closeSuggestions(); }}
            placeholder="Tìm đường, địa điểm…"
            aria-label="Tìm đường, địa điểm"
            autoComplete="off"
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-[#587286]"
          />
          {query ? (
            <button
              type="button"
              onClick={handleClearQuery}
              aria-label="Xóa tìm kiếm"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#EDF5F7] text-sm font-bold text-[#587286] hover:text-ink"
            >
              ×
            </button>
          ) : null}
        </div>
        {suggestOpen && query.trim() ? (
          <div className="mt-2 max-h-[320px] overflow-y-auto rounded-[16px] border border-line bg-white shadow-xl">
            {searching ? (
              <p className="px-4 py-3 text-sm text-muted">Đang tìm địa điểm…</p>
            ) : (
              <>
                {suggestions.length > 0 ? (
                  <>
                    <p className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-muted">Địa điểm</p>
                    <ul>
                      {suggestions.map((s, i) => (
                        <li key={i}>
                          <button
                            type="button"
                            onClick={() => handlePickPlace(s)}
                            className="block w-full px-4 py-2.5 text-left hover:bg-[#F2FAF8]"
                          >
                            <span className="block truncate text-sm font-semibold text-ink">{s.name}</span>
                            <span className="block truncate text-xs text-muted">{s.detail}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : null}
                {reportMatches.length > 0 ? (
                  <>
                    <p className="px-4 pb-1 pt-3 text-[11px] font-bold uppercase tracking-wide text-muted">Điểm ngập</p>
                    <ul>
                      {reportMatches.map((r) => {
                        const sev = severityOf(r.waterLevelCm);
                        return (
                          <li key={r.id}>
                            <button
                              type="button"
                              onClick={() => { closeSuggestions(); onSelect(r.id); }}
                              className="block w-full px-4 py-2.5 text-left hover:bg-[#F2FAF8]"
                            >
                              <span className="block truncate text-sm font-semibold text-ink">{displayAddress(r)}</span>
                              <span className="block truncate text-xs text-muted">
                                Mức nước {r.waterLevelCm} cm · {sev.label}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                ) : null}
                {suggestions.length === 0 && reportMatches.length === 0 ? (
                  <p className="px-4 py-3 text-sm text-muted">
                    Không tìm thấy địa điểm hay điểm ngập nào khớp “{query.trim()}”.
                  </p>
                ) : null}
              </>
            )}
          </div>
        ) : null}
      </div>

      {/* Cum nut phai ban do (05/12/2026, theo mau): doi nen toi/sang
          (bieu tuong trang), phong to/thu nho, vi tri cua toi. */}
      <div className={"ui-v2-controls absolute right-3 top-[76px] z-[450] flex flex-col gap-3 lg:top-3" + (routeOpen ? " max-lg:hidden" : "")}>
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

      {/* Vung hay ngap (11/12/2026): chi con 1 nut bat/tat gon o goc
          duoi trai ban do — icon song cam + ten + cong tac. Tat thi
          the ghi chu bien mat va lop vung tren ban do cung an; bat thi
          lop vung hien lai kem 1 dong ghi chu ngan (tren desktop;
          tren dien thoai ghi chu an di de nut Bao nhanh xep tren nut
          nay khong phai doi cho theo chieu cao the). Vung chi tu bao
          cao that, khong phai dang ngap luc nay. Tren dien thoai nut
          nang len 216px (tam chan duoi thu gon cao ~204px, so 168px
          cu bi tam chan che mat nut — xem probe 11/12/2026). */}
      {onToggleZones ? (
        <div className="glass ui-v2-zone absolute bottom-10 left-3 z-[450] max-w-[calc(100%-24px)] rounded-full px-3 py-2 max-lg:bottom-[216px]">
          <button
            type="button"
            role="switch"
            aria-checked={showZones}
            aria-label="Bật hoặc tắt lớp vùng hay ngập"
            onClick={onToggleZones}
            className="flex items-center gap-2"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#EA580C" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M2 7q3-4 6 0t6 0 8 0M2 13q3-4 6 0t6 0 8 0M2 19q3-4 6 0t6 0 8 0" />
            </svg>
            <span className="whitespace-nowrap text-sm font-semibold text-ink">
              Vùng hay ngập{zones.length ? ` (${zones.length})` : ""}
            </span>
            <span className="zone-switch" data-on={showZones} aria-hidden="true">
              <span className="zone-switch-knob" />
            </span>
          </button>
          {showZones ? (
            <p className="mt-1.5 px-1 text-[11px] leading-relaxed text-[#587286] max-lg:hidden">
              Vùng từng ngập nhiều lần — không phải ngập lúc này.
            </p>
          ) : null}
        </div>
      ) : null}
      <MapContainer
        ref={mapRef}
        center={MAP_CENTER}
        zoom={MAP_ZOOM}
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
      <RouteZoom geometry={routeGeometry} navigating={navigating} />
      <NavFollow position={navPosition} navigating={navigating} />
      <MapBoundsReporter onBoundsChange={onBoundsChange} onZoomChange={onZoomChange} />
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
      {/* Mui ten dan duong (05/12/2026): vi tri GPS that cua nguoi dung,
          xoay theo huong di chuyen; vong mo quanh mui ten la do chinh xac
          GPS. Khong phai mo phong — chi hien khi dang dan duong. */}
      {navigating && navPosition ? (
        <>
          {navPosition.accuracy > 0 ? (
            <Circle
              center={[navPosition.lat, navPosition.lng]}
              radius={navPosition.accuracy}
              pathOptions={{ color: "#0ea5e9", fillColor: "#0ea5e9", fillOpacity: 0.12, weight: 1 }}
            />
          ) : null}
          <Marker
            position={[navPosition.lat, navPosition.lng]}
            icon={L.divIcon({
              className: "nav-arrow",
              html: navArrowHtml(navPosition.heading),
              iconSize: [44, 44],
              iconAnchor: [22, 22],
            })}
            interactive={false}
            zIndexOffset={1000}
          />
        </>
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
      {/* Ghim dia diem vua chon tu tim kiem (08/12/2026): ghim gioi
          nuoc xanh duong, khac ghimm diem ngap (tron co so cm) va
          diem A/B cua tuyen duong — de biet web vua chon cho nao khi
          2 hem sat nhau. Bam vao thi popup ten + dia chi + nut xoa
          ghimm; chon dia diem khac thi ghim doi theo, xoa o tim kiem
          thi ghim bien mat. */}
      {pickedPlace ? (
        <Marker
          position={[pickedPlace.lat, pickedPlace.lng]}
          icon={L.divIcon({
            className: "picked-place-marker",
            html: `<svg width="34" height="44" viewBox="0 0 24 32" xmlns="http://www.w3.org/2000/svg"><path d="M12 0C5.4 0 0 5.4 0 12c0 9 12 20 12 20s12-11 12-20C24 5.4 18.6 0 12 0z" fill="#0284c7" stroke="#ffffff" stroke-width="1.5"/><circle cx="12" cy="12" r="4.5" fill="#ffffff"/></svg>`,
            iconSize: [34, 44],
            iconAnchor: [17, 44],
          })}
          zIndexOffset={900}
        >
          <Tooltip direction="top" offset={[0, -44]} opacity={1}>
            <div style={{ fontWeight: 700 }}>{pickedPlace.name}</div>
          </Tooltip>
          <Popup>
            <div style={{ minWidth: 200 }}>
              <p style={{ fontWeight: 700 }}>{pickedPlace.name}</p>
              <p style={{ margin: "4px 0", color: "#64748b", fontSize: 13 }}>{pickedPlace.detail}</p>
              <button
                type="button"
                onClick={() => onClearPickedPlace?.()}
                style={{
                  marginTop: 6,
                  padding: "6px 12px",
                  borderRadius: 9999,
                  border: "1px solid #e2e8f0",
                  background: "#fff",
                  color: "#0f172a",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                }}
              >
                Xóa ghim
              </button>
            </div>
          </Popup>
        </Marker>
      ) : null}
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
