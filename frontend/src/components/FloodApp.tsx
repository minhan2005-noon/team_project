"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Header from "./Header";
import FloodList from "./FloodList";
import ReportForm from "./ReportForm";
import RoutePanel, { type RouteMode } from "./RoutePanel";
import VerifyButtons from "./VerifyButtons";
import TimeAgo from "./TimeAgo";
import { MAP_CENTER, MOCK_REPORTS } from "@/lib/mockData";
import { getRoutes, rankRoutes, reverseGeocode, reverseGeocodeDetail, type AreaDetail, type GeoPoint, type RouteResult } from "@/lib/routing";
import { fetchEateries, type Eatery } from "@/lib/eateries";
import { applyLiveEvent, randomLiveEvent } from "@/lib/liveFeed";
import type { FloodReport, Severity } from "@/lib/types";
import { severityOf } from "@/lib/flood";
import { signOut, useSession } from "@/lib/auth-client";

/* Bản đồ chỉ render ở client (Leaflet cần window). */
const FloodMap = dynamic(() => import("./FloodMap"), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center bg-brand-light text-sm font-medium text-brand-dark">
      Đang tải bản đồ…
    </div>
  ),
});

const FILTERS: { key: "all" | Severity; label: string }[] = [
  { key: "all", label: "Tất cả" },
  { key: "nhe", label: "Nhẹ" },
  { key: "vua", label: "Vừa" },
  { key: "nang", label: "Nặng" },
];

export default function FloodApp() {
  const router = useRouter();
  const { data: session } = useSession();
  const [reports, setReports] = useState<FloodReport[]>(MOCK_REPORTS);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [focus, setFocus] = useState<[number, number] | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"all" | Severity>("all");
  const [query, setQuery] = useState("");
  const [votes, setVotes] = useState<Record<string, "confirm" | "dispute">>({});
  const [routeFrom, setRouteFrom] = useState<GeoPoint | null>(null);
  const [routeTo, setRouteTo] = useState<GeoPoint | null>(null);
  const [routePicking, setRoutePicking] = useState<"from" | "to" | null>(null);
  const [routeModes, setRouteModes] = useState<Record<RouteMode, RouteResult[] | null>>({
    driving: null,
    foot: null,
  });
  const [routeModeIdx, setRouteModeIdx] = useState<Record<RouteMode, number>>({
    driving: 0,
    foot: 0,
  });
  const [activeRouteMode, setActiveRouteMode] = useState<RouteMode>("driving");
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [sidebarTab, setSidebarTab] = useState<"list" | "route">("list");
  const [showEateries, setShowEateries] = useState(false);
  const [eateries, setEateries] = useState<Eatery[]>([]);
  const [mapBounds, setMapBounds] = useState<[[number, number], [number, number]] | null>(null);
  const [reportAreas, setReportAreas] = useState<Record<string, AreaDetail>>({});
  const fetchedAreasRef = useRef<Set<string>>(new Set());
  const [pickedAddress, setPickedAddress] = useState<string | null>(null);
  /* Luong truc tiep (giong Google Maps): ban do tu cap nhat lien tuc. */
  const [liveOn, setLiveOn] = useState(true);
  const [lastLiveAt, setLastLiveAt] = useState<number | null>(null);
  const [liveToast, setLiveToast] = useState("");
  const reportsRef = useRef(reports);

  /* Vừa đăng nhập xong: lớp phủ vũ trụ mờ dần để bản đồ mở ra từ thế giới auth. */
  const [showCosmic, setShowCosmic] = useState(false);
  useEffect(() => {
    let flag = false;
    try {
      flag = window.sessionStorage.getItem("justLoggedIn") === "1";
      window.sessionStorage.removeItem("justLoggedIn");
    } catch {
      flag = false;
    }
    if (!flag) return;
    setShowCosmic(true);
    const t = window.setTimeout(() => setShowCosmic(false), 950);
    return () => window.clearTimeout(t);
  }, []);

  /* Quán ăn: bật thì tải quán trong khung bản đồ đang hiện; kéo/zoom bản đồ
     thì tải lại sau 600ms (chống gọi dồn). Tắt thì xóa hết. */
  useEffect(() => {
    if (!showEateries || !mapBounds) return;
    const t = window.setTimeout(() => {
      void fetchEateries(mapBounds)
        .then(setEateries)
        .catch(() => setEateries([]));
    }, 600);
    return () => window.clearTimeout(t);
  }, [showEateries, mapBounds]);

  /* Thông tin khu vực (đường, hẻm/khu phố, phường, quận, thành phố) cho từng
     điểm ngập, lấy bằng reverse geocode để tooltip khi rê chuột hiện đầy
     đủ về vùng đó. Gọi cách nhau 1,1s theo đúng giới hạn 1 req/giây của
     Nominatim; điểm nào chưa tải xong thì tooltip dùng tạm địa chỉ báo cáo. */
  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      const pending = reports.filter((r) => !fetchedAreasRef.current.has(r.id));
      for (let i = 0; i < pending.length; i++) {
        const r = pending[i];
        fetchedAreasRef.current.add(r.id);
        try {
          const detail = await reverseGeocodeDetail(r.latitude, r.longitude);
          if (cancelled) return;
          if (detail) setReportAreas((prev) => ({ ...prev, [r.id]: detail }));
        } catch {
          /* Nominatim lỗi thì tooltip dùng địa chỉ báo cáo, không chặn app. */
        }
        if (i < pending.length - 1) await new Promise((res) => setTimeout(res, 1100));
      }
    };
    void load();
    return () => {
      cancelled = true;
    };
  }, [reports]);

  /* Luong truc tiep: cu 8-16 giay lai co 1 su kien moi (bao cao moi / muc
     nuoc doi / them luot xac minh) — ban do tu cap nhat ma khong can tai
     lai trang, giong Google Maps. reportsRef giu danh sach moi nhat de
     ham tick doc duoc ma khong bi closure cu. */
  useEffect(() => {
    reportsRef.current = reports;
  }, [reports]);

  useEffect(() => {
    if (!liveOn) return;
    let stopped = false;
    let timer = 0;
    const tick = () => {
      if (stopped) return;
      const ev = randomLiveEvent(reportsRef.current);
      setReports((prev) => applyLiveEvent(prev, ev));
      setLastLiveAt(Date.now());
      if (ev.type === "new") {
        setLiveToast("Báo cáo mới: " + ev.report.address + " — " + ev.report.waterLevelCm + " cm");
      }
      timer = window.setTimeout(tick, 8000 + Math.random() * 8000);
    };
    timer = window.setTimeout(tick, 6000);
    return () => {
      stopped = true;
      window.clearTimeout(timer);
    };
  }, [liveOn]);

  /* Toast bao cao moi tu bien mat sau 5 giay. */
  useEffect(() => {
    if (!liveToast) return;
    const t = window.setTimeout(() => setLiveToast(""), 5000);
    return () => window.clearTimeout(t);
  }, [liveToast]);

  function handleBoundsChange(bounds: [[number, number], [number, number]]) {
    setMapBounds(bounds);
  }

  function handleToggleEateries() {
    setShowEateries((v) => {
      if (v) setEateries([]);
      return !v;
    });
  }

  /* Bấm "Chỉ đường tới đây" ở popup quán ăn: đặt quán làm điểm đến, chuyển
     sang tab Tìm đường; nếu đã có điểm đi thì tìm đường luôn. */
  function handleRouteToEatery(eatery: Eatery) {
    const point: GeoPoint = { lat: eatery.lat, lng: eatery.lng, label: eatery.name };
    setRouteTo(point);
    setSidebarTab("route");
    if (routeFrom) void findRoute(routeFrom, point);
  }

  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const selectedSev = selected ? severityOf(selected.waterLevelCm) : null;
  const activeRouteList = routeModes[activeRouteMode];
  const activeRoute = activeRouteList ? activeRouteList[routeModeIdx[activeRouteMode]] ?? null : null;
  const hasRoute = routeModes.driving !== null || routeModes.foot !== null;

  const filtered = useMemo(() => {
    return reports
      .filter((r) =>
        severityFilter === "all" ? true : severityOf(r.waterLevelCm).key === severityFilter,
      )
      .filter((r) =>
        query.trim() === ""
          ? true
          : r.address.toLowerCase().includes(query.trim().toLowerCase()),
      )
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [reports, severityFilter, query]);

  function handleSelect(id: string) {
    const r = reports.find((x) => x.id === id);
    setSelectedId(id);
    if (r) setFocus([r.latitude, r.longitude]);
  }

  function handleVote(reportId: string, vote: "confirm" | "dispute") {
    setVotes((prev) => ({ ...prev, [reportId]: vote }));
  }

  function handleSubmit(data: {
    address: string;
    waterLevelCm: number;
    photoUrl: string;
    description: string;
    latitude: number;
    longitude: number;
  }) {
    const report: FloodReport = {
      id: `local-${Date.now()}`,
      ...data,
      createdAt: new Date().toISOString(),
      authorName: "Bạn",
      confirmCount: 0,
      disputeCount: 0,
    };
    setReports((prev) => [report, ...prev]);
    setSelectedId(report.id);
    setFocus([report.latitude, report.longitude]);
    setPicked(null);
    setPickedAddress(null);
    setFormOpen(false);
  }

  /* Bam 1 diem tren ban do khi dang chon vi tri bao ngap: ghim dung diem do,
     mo form, dong thoi lay ten duong/khu vuc that tu toa do de tu dien vao
     o dia chi (giong Google Maps hien ten cho khi tha ghim). */
  function handlePick(lat: number, lng: number) {
    setPicked({ lat, lng });
    setPicking(false);
    setFormOpen(true);
    setPickedAddress(null);
    void reverseGeocode(lat, lng).then((label) => setPickedAddress(label));
  }

  /* Tìm đường: bấm chọn điểm đi/điểm đến trên bản đồ. */
  async function handleRoutePick(lat: number, lng: number) {
    const which = routePicking;
    if (!which) return;
    setRoutePicking(null);
    const label = await reverseGeocode(lat, lng);
    const point: GeoPoint = { lat, lng, label };
    if (which === "from") setRouteFrom(point);
    else setRouteTo(point);
  }

  /* Vị trí của tôi làm điểm đi (cần cho phép trình duyệt dùng vị trí). */
  function handleMyLocation() {
    if (!navigator.geolocation) {
      setRouteError("Trình duyệt không hỗ trợ lấy vị trí.");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        void reverseGeocode(lat, lng).then((label) => setRouteFrom({ lat, lng, label }));
      },
      () => setRouteError("Không lấy được vị trí của bạn, kiểm tra quyền vị trí."),
    );
  }

  /* Tìm đường cả 2 chế độ cùng lúc (đi xe + đi bộ) để so sánh quãng đường.
     Lấy song song, chế độ nào lỗi thì chế độ kia vẫn hiện. */
  async function findRoute(from: GeoPoint, to: GeoPoint) {
    setRouteLoading(true);
    setRouteError("");
    const [drivingRes, footRes] = await Promise.allSettled([
      getRoutes(from, to, "driving"),
      getRoutes(from, to, "foot"),
    ]);
    const next: Record<RouteMode, RouteResult[] | null> = { driving: null, foot: null };
    if (drivingRes.status === "fulfilled") next.driving = rankRoutes(drivingRes.value, reports);
    if (footRes.status === "fulfilled") next.foot = rankRoutes(footRes.value, reports);
    if (!next.driving && !next.foot) {
      setRouteError(
        drivingRes.status === "rejected" && drivingRes.reason instanceof Error
          ? drivingRes.reason.message
          : "Không tìm được đường đi.",
      );
    }
    setRouteModes(next);
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteLoading(false);
  }

  async function handleFindRoute() {
    if (!routeFrom || !routeTo) return;
    await findRoute(routeFrom, routeTo);
  }

  function handleClearRoute() {
    setRouteModes({ driving: null, foot: null });
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteError("");
  }

  async function handleLogout() {
    await signOut();
    router.refresh();
  }

  return (
    <div className="neon-bg flex h-screen flex-col bg-bg font-sans text-ink">
      <Header
        user={session?.user ? { name: session.user.name, email: session.user.email } : null}
        onReport={() => {
          setPicked(null);
          setPickedAddress(null);
          setPicking(true);
        }}
        onLogout={handleLogout}
      />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="order-2 flex min-h-0 w-full flex-col border-t border-line bg-white lg:order-1 lg:w-[380px] lg:shrink-0 lg:border-r lg:border-t-0">
          <div className="flex shrink-0 border-b border-line">
            <button
              type="button"
              onClick={() => setSidebarTab("list")}
              className={
                "flex-1 px-4 py-3 text-sm font-bold " +
                (sidebarTab === "list"
                  ? "-mb-px border-b-2 border-brand text-brand"
                  : "text-muted hover:text-ink")
              }
            >
              Điểm ngập ({filtered.length})
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("route")}
              className={
                "flex-1 px-4 py-3 text-sm font-bold " +
                (sidebarTab === "route"
                  ? "-mb-px border-b-2 border-brand text-brand"
                  : "text-muted hover:text-ink")
              }
            >
              Tìm đường
              {hasRoute ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-brand" /> : null}
            </button>
          </div>
          {sidebarTab === "list" ? (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2">
                <span className="relative flex h-2.5 w-2.5">
                  {liveOn ? (
                    <>
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                      <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    </>
                  ) : (
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-300" />
                  )}
                </span>
                <span className={"text-xs font-bold " + (liveOn ? "text-emerald-700" : "text-muted")}>
                  {liveOn ? "Trực tiếp" : "Đã tạm dừng"}
                </span>
                <span className="text-xs text-muted">
                  {lastLiveAt
                    ? "Cập nhật lúc " + new Date(lastLiveAt).toLocaleTimeString("vi-VN")
                    : "Đang theo dõi bản đồ…"}
                </span>
                <button
                  type="button"
                  onClick={() => setLiveOn((v) => !v)}
                  className="ml-auto rounded-full border border-line px-2 py-0.5 text-xs font-bold text-ink hover:bg-bg"
                >
                  {liveOn ? "Tạm dừng" : "Bật lại"}
                </button>
              </div>
              <div className="border-b border-line p-4">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm đường, khu vực…"
              className="w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
                  onClick={() => setSeverityFilter(f.key)}
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    severityFilter === f.key
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-ink hover:bg-bg"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              {filtered.length} điểm ngập · điểm càng cũ càng mờ
            </p>
            <button
              type="button"
              onClick={handleToggleEateries}
              className={
                "mt-2 rounded-full border px-3 py-1 text-xs font-bold " +
                (showEateries
                  ? "border-amber-500 bg-amber-100 text-amber-800"
                  : "border-line bg-white text-ink hover:bg-bg")
              }
            >
              Quán ăn {showEateries ? "(" + eateries.length + ")" : ""}
            </button>
          </div>

          {selected && selectedSev ? (
            <div className="animate-fade-up border-b border-line p-4">
              {selected.photoUrl ? (
                <img
                  src={selected.photoUrl}
                  alt={selected.address}
                  className="mb-3 h-36 w-full rounded-xl object-cover"
                />
              ) : null}
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-bold leading-snug">{selected.address}</h2>
                <span
                  className="shrink-0 rounded-full px-2 py-0.5 text-xs font-bold"
                  style={{ color: selectedSev.color, background: selectedSev.bg }}
                >
                  {selectedSev.label} · {selected.waterLevelCm} cm
                </span>
              </div>
              <p className="mt-1 text-xs text-muted">
                <TimeAgo date={selected.createdAt} suffix=" · " />
                báo bởi {selected.authorName}
              </p>
              {selected.description ? (
                <p className="mt-2 text-sm">{selected.description}</p>
              ) : null}
              <div className="mt-3">
                <VerifyButtons
                  reportId={selected.id}
                  confirmCount={selected.confirmCount}
                  disputeCount={selected.disputeCount}
                  vote={votes[selected.id] ?? null}
                  onVote={handleVote}
                />
              </div>
            </div>
          ) : null}

              <FloodList reports={filtered} selectedId={selectedId} onSelect={handleSelect} />
            </>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              <RoutePanel
                from={routeFrom}
                to={routeTo}
                onFromChange={setRouteFrom}
                onToChange={setRouteTo}
                picking={routePicking}
                onPickRequest={(which) => setRoutePicking(which)}
                onMyLocation={handleMyLocation}
                routeModes={routeModes}
                activeMode={activeRouteMode}
                onSelectMode={setActiveRouteMode}
                selectedIdxByMode={routeModeIdx}
                onSelectRoute={(mode, i) => setRouteModeIdx((prev) => ({ ...prev, [mode]: i }))}
                loading={routeLoading}
                error={routeError}
                onFindRoute={handleFindRoute}
                onClear={handleClearRoute}
              />
            </div>
          )}
        </aside>

        <main className="relative order-1 h-[55vh] min-w-0 flex-1 lg:order-2 lg:h-auto">
          <FloodMap
            reports={filtered}
            selectedId={selectedId}
            onSelect={handleSelect}
            focus={focus}
            picking={picking}
            onPick={handlePick}
            votes={votes}
            onVote={handleVote}
            routeGeometry={activeRoute ? activeRoute.geometry : null}
            routeCrossed={activeRoute ? activeRoute.crossed : []}
            routeFrom={routeFrom}
            routeTo={routeTo}
            routePicking={routePicking}
            onRoutePick={handleRoutePick}
            eateries={eateries}
            onBoundsChange={handleBoundsChange}
            onRouteToEatery={handleRouteToEatery}
            reportAreas={reportAreas}
            picked={picked}
          />
          {picking ? (
            <div className="absolute left-1/2 top-4 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-ink px-4 py-2 text-sm font-medium text-white shadow-lg">
              Bấm vào bản đồ để chọn vị trí ngập
            </div>
          ) : null}
          {routePicking ? (
            <div className="absolute left-1/2 top-4 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-brand px-4 py-2 text-sm font-medium text-white shadow-lg">
              Bấm vào bản đồ để chọn {routePicking === "from" ? "điểm đi" : "điểm đến"}
            </div>
          ) : null}
          <button
            onClick={() => {
              setPicked(null);
              setPickedAddress(null);
              setPicking(true);
            }}
            className="btn-neon absolute bottom-6 right-6 z-10 rounded-full px-5 py-3 text-sm font-bold shadow-lg"
          >
            + Báo điểm ngập
          </button>
        </main>
      </div>

      {formOpen ? (
        <ReportForm
          picked={picked}
          initialAddress={pickedAddress}
          defaultCenter={MAP_CENTER}
          onPickRequest={() => {
            setFormOpen(false);
            setPicking(true);
          }}
          onClose={() => {
            setFormOpen(false);
            setPicking(false);
            setPicked(null);
            setPickedAddress(null);
          }}
          onSubmit={handleSubmit}
        />
      ) : null}
      {liveToast ? (
        <div className="fixed bottom-4 left-4 z-[60] max-w-sm animate-fade-up rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl">
          {liveToast}
        </div>
      ) : null}
      {showCosmic ? <div className="map-cosmic-entrance" /> : null}
    </div>
  );
}
