"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoPoint, RouteResult } from "@/lib/routing";
import { bestRouteTag, DEEP_FLOOD_CM, formatDistance, formatDuration, geocode, haversineM, isSamePlace, routeMaxDepthCm } from "@/lib/routing";
import type { GpsState } from "@/lib/gps";

export type RouteMode = "driving" | "foot";

const MODE_LABEL: Record<RouteMode, string> = {
  driving: "Ô tô",
  foot: "Đi bộ",
};

interface RoutePanelProps {
  from: GeoPoint | null;
  to: GeoPoint | null;
  onFromChange: (p: GeoPoint | null) => void;
  onToChange: (p: GeoPoint | null) => void;
  picking: "from" | "to" | null;
  onPickRequest: (which: "from" | "to") => void;
  onMyLocation: () => void;
  routeModes: Record<RouteMode, RouteResult[] | null>;
  activeMode: RouteMode;
  onSelectMode: (m: RouteMode) => void;
  selectedIdxByMode: Record<RouteMode, number>;
  onSelectRoute: (mode: RouteMode, i: number) => void;
  loading: boolean;
  error: string;
  onFindRoute: () => void;
  onClear: () => void;
  /* Dan duong truc tiep: dang dan thi hien nut dung, co tuyen ma chua
     dan thi hien nut bat dau. */
  navigating: boolean;
  onStartNav: () => void;
  onStopNav: () => void;
  /* Trang thai quyen vi tri tren web (FloodApp giu): chua ro thi nut dan
     duong xin quyen truoc, bi tu choi thi hien huong dan bat quyen thay
     vi chi bao loi. */
  gpsState?: GpsState;
  /* Xin lai quyen vi tri (chi hoi trinh duyet, khong bat dau dan duong)
     — dung cho nut "Thu lai" trong khung huong dan bat quyen. */
  onEnableGps?: () => void;
  /* Tam ban do dang xem — gui kem khi go tim kiem de pha the hoa giua
     cac duong trung ten (gan tam hon thi thang). */
  searchCenter?: { lat: number; lng: number } | null;
  /* Ghi chu khi vua den noi bang diem cuoi that cua tuyen (khong phai
     ghim dich) — FloodApp giu, hien cho den khi tim tuyen moi/xoa tuyen. */
  arrivalNote?: string;
}

/* Khung tim duong trong tab "Tim duong" cua sidebar, kieu Google Maps nhung
   giao dien cua app: nhap diem di / diem den (go dia chi co goi y, hoac bam
   chon tren ban do, hoac lay vi tri cua toi), roi hien ca 2 che do di xe va
   di bo de so sanh (quang duong + thoi gian + co di qua ngap khong). Bam vao
   che do nao thi ve duong cua che do do len ban do. */
export default function RoutePanel(props: RoutePanelProps) {
  const {
    from,
    to,
    onFromChange,
    onToChange,
    picking,
    onPickRequest,
    onMyLocation,
    routeModes,
    activeMode,
    onSelectMode,
    selectedIdxByMode,
    onSelectRoute,
    loading,
    error,
    onFindRoute,
    onClear,
    navigating,
    onStartNav,
    onStopNav,
    gpsState = "unknown",
    onEnableGps = () => {},
    searchCenter = null,
    arrivalNote = "",
  } = props;
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [fromSug, setFromSug] = useState<GeoPoint[]>([]);
  const [toSug, setToSug] = useState<GeoPoint[]>([]);
  const [openSug, setOpenSug] = useState<"from" | "to" | null>(null);
  const requestVersion = useRef(0);
  const [searchStatus, setSearchStatus] = useState("");
  /* Goi y hien ngay khi go (debounce 300 ms), nhu Google Maps — truoc
     day chi tim khi bam nut "Tim" hoac Enter nen go xong khong thay gi. */
  const searchTimer = useRef<number | null>(null);

  useEffect(() => {
    if (from) setFromQuery(from.label);
  }, [from]);
  useEffect(() => {
    if (to) setToQuery(to.label);
  }, [to]);
  useEffect(() => () => {
    requestVersion.current++;
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
  }, []);

  function resetSearch() {
    requestVersion.current++;
    if (searchTimer.current) window.clearTimeout(searchTimer.current);
    setOpenSug(null);
    setSearchStatus("");
    setFromSug([]);
    setToSug([]);
  }

  function handleQuery(which: "from" | "to", value: string) {
    resetSearch();
    if (which === "from") {
      setFromQuery(value);
      if (from) onFromChange(null);
    } else {
      setToQuery(value);
      if (to) onToChange(null);
    }
    if (value.trim().length >= 3) {
      /* Truyen thang gia tri vua go vao timer: ham search doc state
         qua closure nen neu khong truyen thi no doc gia tri cu (go
         1 lan bang fill/paste thi khong tim gi ca, go tung phim thi
         luon cham 1 ky tu). */
      searchTimer.current = window.setTimeout(() => void search(which, value), 300);
    }
  }

  async function search(which: "from" | "to", value?: string) {
    const query = (value ?? (which === "from" ? fromQuery : toQuery)).trim();
    if (query.length < 3) return;
    resetSearch();
    const version = requestVersion.current;
    setSearchStatus("Đang tìm địa chỉ…");
    try {
      const matches = await geocode(query, searchCenter);
      if (version !== requestVersion.current) return;
      if (which === "from") setFromSug(matches);
      else setToSug(matches);
      setOpenSug(which);
      setSearchStatus(matches.length ? "" : "Chưa tìm thấy địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
    } catch {
      if (version === requestVersion.current) setSearchStatus("Chưa tra được địa chỉ. Bạn có thể chọn điểm trên bản đồ.");
    }
  }

  function pickSuggestion(which: "from" | "to", p: GeoPoint) {
    if (which === "from") {
      onFromChange(p);
      setFromQuery(p.label);
      setFromSug([]);
    } else {
      onToChange(p);
      setToQuery(p.label);
      setToSug([]);
    }
    resetSearch();
  }

  function swap() {
    resetSearch();
    const f = from;
    const t = to;
    onFromChange(t);
    onToChange(f);
    setFromQuery(t ? t.label : "");
    setToQuery(f ? f.label : "");
  }

  const activeRoutes = routeModes[activeMode];
  const selected = activeRoutes ? activeRoutes[selectedIdxByMode[activeMode]] ?? null : null;
  const hasAnyRoute = routeModes.driving !== null || routeModes.foot !== null;
  /* Diem di trung diem den (09/12/2026): khong cho tim duong hay dan
     duong tuyen 0 m · 0 phut — nut Tim duong mo, chi hien cau nhac. */
  const samePlace = !!from && !!to && isSamePlace(from, to);
  /* Muc nuoc sau nhat cua tuyen dang chon — neu ≥ 50 cm thi tuyen nay
     qua nuoc sau, can canh bao ro thay vi chi ghi "qua N diem ngap". */
  const selectedMaxDepth = selected ? routeMaxDepthCm(selected.crossed) : 0;
  /* Khoang cach tu diem cuoi that cua tuyen den ghim dich (09/12/2026):
     tuyen xe thuong dung o duong gan nhat, khong dung ngay tai ghim — vd
     tuyen ket thuc o Le Thai To, ghim Ho Hoan Kiem giua ho con cach
     118 m. Hien ngay trong khung tim duong truoc khi dan, khong doi den
     luc GPS bao da den noi moi giai thich. */
  const routeEndGapM = (() => {
    if (!selected || !to || selected.geometry.length === 0) return 0;
    const end = selected.geometry[selected.geometry.length - 1];
    return haversineM(end[0], end[1], to.lat, to.lng);
  })();

  return (
    <div>
      <div className="relative">
        <label className="text-xs font-semibold text-muted">Điểm đi</label>
        <div className="mt-1 flex gap-1">
          <input
            value={fromQuery}
            onChange={(e) => handleQuery("from", e.target.value)}
            aria-label="Địa chỉ điểm đi"
            maxLength={240}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search("from"); } }}
            placeholder="Gõ địa chỉ, VD: chợ Bình Tây"
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
          />
          <button
            type="button" aria-label="Tìm địa chỉ điểm đi"
            onClick={() => void search("from")} disabled={fromQuery.trim().length < 3}
            className="shrink-0 rounded-lg border border-line bg-white px-2 text-xs font-bold disabled:opacity-50"
          >Tìm</button>
          <button
            type="button"
            onClick={() => { resetSearch(); onMyLocation(); }}
            title="Vị trí của tôi"
            aria-label="Vị trí của tôi"
            className="shrink-0 rounded-lg border border-line bg-white px-2 text-xs font-bold hover:bg-bg"
          >
            Vị trí
          </button>
          <button
            type="button"
            onClick={() => { resetSearch(); onPickRequest("from"); }}
            title="Chọn trên bản đồ"
            aria-label="Chọn điểm đi trên bản đồ"
            className={
              "shrink-0 rounded-lg border px-2 text-xs font-bold " +
              (picking === "from"
                ? "border-brand bg-brand text-white"
                : "border-line bg-white hover:bg-bg")
            }
          >
            Bản đồ
          </button>
        </div>
        {openSug === "from" && fromSug.length > 0 ? (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-white shadow-lg">
            {fromSug.map((s, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => pickSuggestion("from", s)}
                  className="block w-full px-3 py-2 text-left hover:bg-bg"
                >
                  <span className="block truncate text-xs font-bold text-ink">{s.name ?? s.label}</span>
                  {s.detail ? <span className="block truncate text-[11px] text-muted">{s.detail}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <div className="mt-1 flex justify-center">
        <button
          type="button"
          onClick={swap}
          title="Đổi chiều"
          aria-label="Đổi chiều điểm đi và điểm đến"
          className="rounded-full border border-line bg-white px-3 py-0.5 text-xs font-bold text-muted hover:bg-bg"
        >
          Đổi chiều
        </button>
      </div>

      <div className="relative">
        <label className="text-xs font-semibold text-muted">Điểm đến</label>
        <div className="mt-1 flex gap-1">
          <input
            value={toQuery}
            onChange={(e) => handleQuery("to", e.target.value)}
            aria-label="Địa chỉ điểm đến"
            maxLength={240}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); void search("to"); } }}
            placeholder="Gõ địa chỉ, VD: chợ Bến Thành"
            className="min-w-0 flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
          />
          <button
            type="button" aria-label="Tìm địa chỉ điểm đến"
            onClick={() => void search("to")} disabled={toQuery.trim().length < 3}
            className="shrink-0 rounded-lg border border-line bg-white px-2 text-xs font-bold disabled:opacity-50"
          >Tìm</button>
          <button
            type="button"
            onClick={() => { resetSearch(); onPickRequest("to"); }}
            title="Chọn trên bản đồ"
            aria-label="Chọn điểm đến trên bản đồ"
            className={
              "shrink-0 rounded-lg border px-2 text-xs font-bold " +
              (picking === "to"
                ? "border-brand bg-brand text-white"
                : "border-line bg-white hover:bg-bg")
            }
          >
            Bản đồ
          </button>
        </div>
        {openSug === "to" && toSug.length > 0 ? (
          <ul className="absolute left-0 right-0 top-full z-20 mt-1 max-h-48 overflow-y-auto rounded-lg border border-line bg-white shadow-lg">
            {toSug.map((s, i) => (
              <li key={i}>
                <button
                  type="button"
                  onClick={() => pickSuggestion("to", s)}
                  className="block w-full px-3 py-2 text-left hover:bg-bg"
                >
                  <span className="block truncate text-xs font-bold text-ink">{s.name ?? s.label}</span>
                  {s.detail ? <span className="block truncate text-[11px] text-muted">{s.detail}</span> : null}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {searchStatus && <p role="status" className="mt-2 text-xs text-muted">{searchStatus}</p>}
      {picking ? (
        <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
          Bấm vào bản đồ để chọn {picking === "from" ? "điểm đi" : "điểm đến"}.
        </p>
      ) : null}

      <button
        type="button"
        onClick={onFindRoute}
        disabled={!from || !to || loading || samePlace}
        className="btn-neon mt-3 w-full rounded-xl py-2.5 text-sm font-bold disabled:opacity-60"
      >
        {loading ? "Đang tìm đường..." : "Tìm đường tránh ngập"}
      </button>
      {samePlace ? (
        <p className="mt-2 text-xs font-medium text-danger">Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau.</p>
      ) : null}
      {hasAnyRoute && !samePlace && !navigating ? (
        gpsState === "denied" ? null : (
          <>
            {/* Xin quyen truoc khi dan duong: nut noi ro se hoi quyen vi
                tri, cho phep 1 lan la Safari nho cho lan sau — khong bao
                gio noi web tu lay duoc GPS khi chua cap quyen. */}
            <p className="mt-2 text-xs text-muted">
              Cho phép vị trí 1 lần — Safari sẽ nhớ cho lần sau.
            </p>
            <button
              type="button"
              onClick={onStartNav}
              className="mt-2 w-full rounded-xl border-2 border-brand bg-white py-2.5 text-sm font-bold text-brand hover:bg-sky-50"
            >
              {gpsState === "granted" ? "Bắt đầu dẫn đường" : "Cho phép vị trí & bắt đầu dẫn đường"}
            </button>
          </>
        )
      ) : null}
      {navigating ? (
        <>
          <p className="mt-2 rounded-lg bg-sky-50 px-3 py-2 text-xs font-medium text-sky-800">
            Đang dẫn đường theo vị trí GPS thật của bạn — đi lệch đường sẽ tự tính lại tuyến mới.
          </p>
          <button
            type="button"
            onClick={onStopNav}
            className="mt-2 w-full rounded-xl border-2 border-red-300 bg-white py-2.5 text-sm font-bold text-red-600 hover:bg-red-50"
          >
            Kết thúc dẫn đường
          </button>
        </>
      ) : null}
      {arrivalNote ? (
        <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs font-medium text-emerald-800">
          {arrivalNote}
        </p>
      ) : null}
      {error ? <p className="mt-2 text-xs font-medium text-danger">{error}</p> : null}
      {/* Bi tu choi quyen vi tri: hien huong dan bat quyen thay vi chi
          bao loi, tuyen duong tinh van hien tren ban do. */}
      {gpsState === "denied" ? (
        <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
          <p className="text-xs font-bold text-amber-800">Chưa bật quyền vị trí.</p>
          <p className="mt-1 text-xs leading-relaxed text-amber-700">
            Trên iPhone: Cài đặt → Quyền riêng tư → Dịch vụ vị trí → Safari → Khi dùng ứng dụng. Cho phép 1 lần là Safari nhớ luôn.
          </p>
          <button
            type="button"
            onClick={onEnableGps}
            className="mt-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-800 hover:bg-amber-100"
          >
            Thử lại
          </button>
        </div>
      ) : null}

      <p className="mt-2 text-xs text-muted">
        © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
        {" · "}<a href="https://routing.openstreetmap.de/about.html">Định tuyến FOSSGIS</a>
        {" · "}<a href="https://www.openstreetmap.org/fixthemap">Sửa bản đồ</a>
      </p>

      {hasAnyRoute ? (
        <div className="mt-3 space-y-2">
          {(Object.keys(MODE_LABEL) as RouteMode[]).map((mode) => {
            const list = routeModes[mode];
            if (!list || list.length === 0) return null;
            /* The hien luon tuyen dang chon cua che do (mac dinh la
               tuyen dau = tot nhat) — truoc day the luon hien tuyen dau
               nen chon "Duong 2" van thay so cua "Duong 1". */
            const shown = list[selectedIdxByMode[mode]] ?? list[0];
            const active = mode === activeMode;
            return (
              <button
                key={mode}
                type="button"
                onClick={() => onSelectMode(mode)}
                className={
                  "block w-full rounded-xl border p-3 text-left " +
                  (active ? "border-transparent bg-white shadow-lift ring-2 ring-sky-400" : "border-line bg-bg hover:-translate-y-px hover:bg-white hover:shadow-sm")
                }
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold">
                    {MODE_LABEL[mode]}
                    {bestRouteTag(shown) ? ` (${bestRouteTag(shown)})` : ""}
                  </span>
                  {shown.crossed.length === 0 ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                      Chưa ghi nhận điểm ngập trên tuyến
                    </span>
                  ) : (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                      Qua {shown.crossed.length} điểm ngập
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm">
                  {formatDistance(shown.distanceM)} · {formatDuration(shown.durationS)}
                </p>
                {active && shown.crossed.length > 0 ? (
                  <ul className="mt-1 space-y-0.5">
                    {shown.crossed.map((r) => (
                      <li key={r.id} className="text-xs text-muted">
                        - {r.address} — {r.waterLevelCm} cm
                      </li>
                    ))}
                  </ul>
                ) : null}
              </button>
            );
          })}
          {selected && activeRoutes && activeRoutes.length > 1 ? (
            <div className="space-y-1">
              {activeRoutes.map((r, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => onSelectRoute(activeMode, i)}
                  className={
                    "block w-full rounded-lg border px-3 py-2 text-left text-xs " +
                    (i === selectedIdxByMode[activeMode]
                      ? "border-brand bg-white font-bold"
                      : "border-line bg-white hover:bg-bg")
                  }
                >
                  Đường {i + 1}: {formatDistance(r.distanceM)} · {formatDuration(r.durationS)} ·{" "}
                  {r.crossed.length === 0
                    ? "chưa ghi nhận điểm ngập"
                    : "qua " + r.crossed.length + " điểm ngập, sâu nhất " + routeMaxDepthCm(r.crossed) + " cm"}
                  {bestRouteTag(r) ? ` (${bestRouteTag(r)})` : ""}
                </button>
              ))}
            </div>
          ) : null}
          {/* Tuyen dang chon van qua nuoc sau (≥ 50 cm): noi thang de
              nguoi di duong khong tuong tuyen duoc goi y la di qua duoc.
              Neu tuyen nay la tuyen dau thi moi tuyen deu qua nuoc sau
              (xep hang day tuyen sau xuong sau cung). */}
          {selected && selectedMaxDepth >= DEEP_FLOOD_CM ? (
            <p className="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium leading-relaxed text-red-700">
              Tuyến này vẫn qua nước sâu (sâu nhất {selectedMaxDepth} cm).
              {selected.isBest
                ? " Mọi tuyến đều qua nước sâu — cân nhắc đi đường khác hoặc chờ nước rút."
                : " Cân nhắc chọn tuyến khác."}
            </p>
          ) : null}
          {routeEndGapM >= 10 ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium leading-relaxed text-amber-800">
              Tuyến kết thúc cách điểm đã chọn khoảng {formatDistance(routeEndGapM)} — đi bộ thêm một đoạn ngắn là tới.
            </p>
          ) : null}
          {/* Chi dan re tung buoc cua tuyen dang chon (09/12/2026):
              buoc OSRM qua proxy steps=1, dich sang tieng Viet o
              lib/routing — truoc day web khong hien buoc re nao. */}
          {selected && selected.steps && selected.steps.length > 0 ? (
            <div className="rounded-xl border border-line bg-white p-3">
              <p className="text-xs font-bold">Chỉ dẫn từng bước</p>
              <ol className="mt-1 list-decimal space-y-1 pl-5">
                {selected.steps.map((s, i) => (
                  <li key={i} className="text-xs leading-relaxed text-ink">
                    {s.instruction}
                    {s.distanceM > 0 ? ` (${formatDistance(s.distanceM)})` : ""}
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          <button
            type="button"
            onClick={onClear}
            className="w-full rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-bold text-muted hover:bg-bg"
          >
            Xóa đường đi
          </button>
        </div>
      ) : null}
    </div>
  );
}
