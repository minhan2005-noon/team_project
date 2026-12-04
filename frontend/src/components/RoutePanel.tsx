"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoPoint, RouteResult } from "@/lib/routing";
import { formatDistance, formatDuration, geocode } from "@/lib/routing";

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
  } = props;
  const [fromQuery, setFromQuery] = useState("");
  const [toQuery, setToQuery] = useState("");
  const [fromSug, setFromSug] = useState<GeoPoint[]>([]);
  const [toSug, setToSug] = useState<GeoPoint[]>([]);
  const [openSug, setOpenSug] = useState<"from" | "to" | null>(null);
  const requestVersion = useRef(0);
  const [searchStatus, setSearchStatus] = useState("");

  useEffect(() => {
    if (from) setFromQuery(from.label);
  }, [from]);
  useEffect(() => {
    if (to) setToQuery(to.label);
  }, [to]);
  useEffect(() => () => { requestVersion.current++; }, []);

  function resetSearch() {
    requestVersion.current++;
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
  }

  async function search(which: "from" | "to") {
    const query = (which === "from" ? fromQuery : toQuery).trim();
    if (query.length < 3) return;
    resetSearch();
    const version = requestVersion.current;
    setSearchStatus("Đang tìm địa chỉ…");
    try {
      const matches = await geocode(query);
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
                  className="block w-full px-3 py-2 text-left text-xs hover:bg-bg"
                >
                  {s.label}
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
                  className="block w-full px-3 py-2 text-left text-xs hover:bg-bg"
                >
                  {s.label}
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
        disabled={!from || !to || loading}
        className="btn-neon mt-3 w-full rounded-xl py-2.5 text-sm font-bold disabled:opacity-60"
      >
        {loading ? "Đang tìm đường..." : "Tìm đường tránh ngập"}
      </button>
      {error ? <p className="mt-2 text-xs font-medium text-danger">{error}</p> : null}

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
            const best = list[0];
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
                  <span className="text-sm font-bold">{MODE_LABEL[mode]}</span>
                  {best.crossed.length === 0 ? (
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-700">
                      Chưa ghi nhận điểm ngập trên tuyến
                    </span>
                  ) : (
                    <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-bold text-red-700">
                      Qua {best.crossed.length} điểm ngập
                    </span>
                  )}
                </div>
                <p className="mt-1 text-sm">
                  {formatDistance(best.distanceM)} · {formatDuration(best.durationS)}
                </p>
                {active && best.crossed.length > 0 ? (
                  <ul className="mt-1 space-y-0.5">
                    {best.crossed.map((r) => (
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
                  {r.crossed.length === 0 ? "chưa ghi nhận điểm ngập" : "qua " + r.crossed.length + " điểm ngập"}
                  {r.isBest ? " (tốt nhất)" : ""}
                </button>
              ))}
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
