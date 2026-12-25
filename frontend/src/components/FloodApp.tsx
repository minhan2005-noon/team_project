"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useRef, useState } from "react";
import Header from "./Header";
import FloodList from "./FloodList";
import DropMascot from "./DropMascot";
import ThanksCard from "./ThanksCard";
import ReportForm from "./ReportForm";
import QuickReport from "./QuickReport";
import RoutePanel, { type RouteMode } from "./RoutePanel";
import ShopPanel from "./ShopPanel";
import VerifyButtons from "./VerifyButtons";
import OnsiteConfirm, { type OnsiteCoords } from "./OnsiteConfirm";
import TimeAgo from "./TimeAgo";
import ChatbotPanel from "./ChatbotPanel";
import AlertBadge from "./AlertBadge";
import DigestCard from "./DigestCard";
import RainForecast from "./RainForecast";
import { enqueueReport } from "@/lib/offlineOutbox";
import { MAP_CENTER } from "@/lib/mapConfig";
import { PICKUP_POINTS, type PickupPoint } from "@/lib/shop";
import { arrivalInfo, distanceToRouteM, formatDistance, getRoutes, isSamePlace, rankRoutes, reverseGeocode, reverseGeocodeDetail, SAME_PLACE_M, type AreaDetail, type GeoPoint, type RouteResult } from "@/lib/routing";
import { gpsErrorKind, shouldRetryGpsWatch, type GpsState } from "@/lib/gps";
import type { PlaceSuggestion } from "@/lib/placeSearch";
import { fetchEateries, type Eatery } from "@/lib/eateries";
import { useReports } from "@/lib/useReports";
import { useFloodZones } from "@/lib/useFloodZones";
import {
  fetchComments,
  postComment,
  postOnsiteConfirm,
  removeComment,
  type ConfidenceLevel,
  type OnsiteVerdict,
  type ReportComment,
  type ReportInput,
  type StoredReport,
  type Verdict,
} from "@/lib/reports";
import type { Severity } from "@/lib/types";
import { displayAddress, drainEstimateLine, filterReportForList, floodAdvice, inMapBounds, type ReportStatusFilter } from "@/lib/flood";
import { useSession } from "@/lib/auth-client";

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

const CONFIDENCE_BADGE: Record<ConfidenceLevel, { label: string; cls: string }> = {
  HIGH: { label: "Tin cậy cao", cls: "bg-emerald-100 text-emerald-800 border-emerald-300" },
  MEDIUM: { label: "Trung bình", cls: "bg-sky-100 text-sky-800 border-sky-300" },
  LOW: { label: "Cần thêm xác minh", cls: "bg-slate-100 text-slate-600 border-slate-300" },
  SUSPICIOUS: { label: "Cảnh báo bất thường", cls: "bg-amber-100 text-amber-800 border-amber-300" },
};

const RISK_FLAG_LABEL: Record<string, string> = {
  DUPLICATE_PHOTO: "Ảnh trùng với báo cáo khác",
  EXTREME_WATER_LEVEL: "Mức nước cao bất thường",
  HIGH_DISPUTE_RATIO: "Nhiều phản đối",
  RESOLVED: "Đã rút nước",
  ONSITE_CONFIRMED: "Có người xác nhận tại chỗ",
};

export default function FloodApp() {
  const { data: session } = useSession();
  /* Quyen admin chi de an/hien giao dien: Better Auth dua role vao phien
     (additionalFields role, input: false); server kiem tra lai truoc moi
     thao tac ghi nen khong the tu nang quyen tu client. */
  const isAdmin = (session?.user as { role?: unknown } | undefined)?.role === "ADMIN";
  const [liveOn, setLiveOn] = useState(true);
  const [statusFilter, setStatusFilter] = useState<ReportStatusFilter>("ALL");
  const { reports, lastSync, loadError, saving, refresh, change, outboxCount, flushOutbox, refreshOutbox } = useReports(liveOn, statusFilter === "DISPUTED");
  /* Vung hay ngap (05/12/2026): lop vinh vien tu bao cao that, mac dinh bat. */
  const { zones } = useFloodZones(liveOn);
  const [showZones, setShowZones] = useState(true);
  const visibleReports = useMemo(() => reports.filter((r) => !r.hidden && (r.status ?? "ACTIVE") === "ACTIVE"), [reports]);
  const [editing, setEditing] = useState<StoredReport | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [focus, setFocus] = useState<[number, number] | null>(null);
  /* Dia diem vua chon tu goi y tim kiem (08/12/2026): giu de cam ghim
     rieng tren ban do cho toi khi chon dia diem khac hoac xoa o tim
     kiem — truoc day chi bay ban do toi do ma khong cam ghim nen 2
     hem sat nhau khong biet web vua chon hem nao. */
  const [pickedPlace, setPickedPlace] = useState<PlaceSuggestion | null>(null);
  const [severityFilter, setSeverityFilter] = useState<"all" | Severity>("all");
  const [query, setQuery] = useState("");
  /* Loc danh sach diem ngap theo ten duong (08/12/2026): TACH RIENG
     khoi o tim dia diem tren ban do — truoc day chung 1 state `query`
     nen go "Da Nang" vao o tim dia diem cung loc luon danh sach +
     ghimm tren ban do (khong co dia chi nao chua "Da Nang" thi ca 2
     ghimm bien mat). O tim dia diem chi goi y + bay ban do, khong loc
     gi ca; muon loc danh sach thi go o duoi day. */
  const [listQuery, setListQuery] = useState("");
  const [routeFrom, setRouteFrom] = useState<GeoPoint | null>(null);
  const [routeTo, setRouteTo] = useState<GeoPoint | null>(null);
  /* Doi diem di/diem den thi tuyen cu het hieu luc (08/12/2026): xoa
     tuyen da tinh + dung dan duong (neu dang dan) de man hinh khong
     hien sai quang duong/thoi gian cua tuyen cu cho diem moi — nguoi
     dung bam "Tim duong tranh ngap" de tinh tuyen moi. Cung toa do
     (chi doi nhan, vd lay lai vi tri hien tai) thi giu tuyen. */
  function handleRouteEndpointChange(which: "from" | "to", p: GeoPoint | null) {
    const cur = which === "from" ? routeFrom : routeTo;
    if (which === "from") setRouteFrom(p);
    else setRouteTo(p);
    const same = !!p && !!cur && p.lat === cur.lat && p.lng === cur.lng;
    if (same) return;
    /* Doi diem thi yeu cau tinh duong dang bay (neu co) het hieu luc:
       ket qua cu ve tre se bi bo o findRoute, khong hien lai tuyen cu.
       Luc nay khong con yeu cau nao dang cho cho diem hien tai nen
       tat luon trang thai "Dang tim duong". */
    routeRequestRef.current++;
    setRouteLoading(false);
    stopNavigation();
    setRouteOptions({ driving: null, foot: null });
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteError("");
    setArrivalNote("");
  }
  const [routePicking, setRoutePicking] = useState<"from" | "to" | null>(null);
  const [routeOptions, setRouteOptions] = useState<Record<RouteMode, Omit<RouteResult, "crossed" | "isBest">[] | null>>({
    driving: null,
    foot: null,
  });
  const routeModes = useMemo(() => ({
    driving: routeOptions.driving && rankRoutes(routeOptions.driving, visibleReports),
    foot: routeOptions.foot && rankRoutes(routeOptions.foot, visibleReports),
  }), [routeOptions, visibleReports]);
  const [routeModeIdx, setRouteModeIdx] = useState<Record<RouteMode, number>>({
    driving: 0,
    foot: 0,
  });
  /* Tuyen duoc chon phai luon la tuyen tot nhat sau moi lan xep lai hang
     (09/12/2026): bao cao dong bo moi 15 giay co the doi thu tu xep hang,
     nhung chi so da chon (routeModeIdx) thi dung yen — the va nhan co the
     roi vao 2 tuyen khac nhau. Khi tuyen tot nhat doi sang tuyen khac thi
     dua lua chon ve tuyen tot nhat (nguoi dung co the chon lai tuyen khac
     sau do); neu tuyen tot nhat khong doi thi giu nguyen lua chon hien
     tai, ke ca khi nguoi dung da chon mot tuyen khac. */
  const prevBestRouteSigRef = useRef<Record<RouteMode, string>>({ driving: "", foot: "" });
  useEffect(() => {
    const nextSig: Record<RouteMode, string> = { driving: "", foot: "" };
    const resetModes: RouteMode[] = [];
    (["driving", "foot"] as RouteMode[]).forEach((mode) => {
      const best = routeModes[mode]?.[0];
      const first = best?.geometry[0];
      const last = best?.geometry[best.geometry.length - 1];
      nextSig[mode] = best ? `${best.distanceM}:${best.durationS}:${first?.join(",") ?? ""}:${last?.join(",") ?? ""}` : "";
      if (prevBestRouteSigRef.current[mode] && prevBestRouteSigRef.current[mode] !== nextSig[mode]) {
        resetModes.push(mode);
      }
    });
    prevBestRouteSigRef.current = nextSig;
    if (resetModes.length > 0) {
      setRouteModeIdx((prev) => {
        const next = { ...prev };
        resetModes.forEach((mode) => { next[mode] = 0; });
        return next;
      });
    }
  }, [routeModes]);
  const [activeRouteMode, setActiveRouteMode] = useState<RouteMode>("driving");
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  /* Ghi chu khi vua den noi bang diem cuoi that cua tuyen (09/12/2026):
     toast bao "Da den noi" chi hien 5 giay nen ghi chu nay giu lai trong
     khung tim duong — vd den cuoi tuyen Le Thai To nhung ghim Ho Hoan
     Kiem giua ho con cach 118 m. Xoa khi tim tuyen moi/xoa tuyen. */
  const [arrivalNote, setArrivalNote] = useState("");
  /* So hieu yeu cau tim duong (09/12/2026): moi lan bam "Tim duong"
     tang 1; doi diem di/diem den hoac xoa tuyen cung tang 1 de yeu cau
     dang bay (neu co) het hieu luc — ket qua ve tre cua tuyen cu se bi
     bo, khong hien lai tuyen cu cho diem moi. */
  const routeRequestRef = useRef(0);
  /* Dan duong truc tiep kieu Google Maps (05/12/2026): sau khi bam
     "Tim duong", ban do zoom sat vao tuyen va mui ten GPS that chay
     theo nguoi dung; lech tuyen > 50 m (2 lan lien tiep) thi tu tinh
     lai tuyen tu vi tri hien tai; toi dich thi dung. GPS that — khong
     mo phong, khong doan vi tri. */
  const [navActive, setNavActive] = useState(false);
  const [navPos, setNavPos] = useState<{ lat: number; lng: number; heading: number | null; accuracy: number } | null>(null);
  const navWatchId = useRef<number | null>(null);
  /* Hen gio dung dan khi GPS mat tin hieu (xem startNavigation). */
  const navErrorTimer = useRef<number | null>(null);
  /* So lan da thu lai watchPosition khi het thoi gian (xem startWatch). */
  const navRetryCount = useRef(0);
  /* Trang thai quyen vi tri tren web (08/12/2026): "unknown" la chua hoi,
     "granted" la da cap, "denied" la bi tu choi (hien huong dan bat
     quyen trong khung tim duong), "unsupported" la trinh duyet khong co
     GPS. Web khong tu vuot duoc quyen — cap 1 lan thi Safari nho. */
  const [gpsState, setGpsState] = useState<GpsState>("unknown");
  /* Tam chan duoi tren dien thoai (08/12/2026): mac dinh thu gon, chi
     hien tay cam + tab + nut bao; keo tay cam len/xuong hoac bam vao
     tay cam de mo/thu. Chi ap dung duoi lg (class max-lg:*); tren
     desktop sidebar giu nguyen nhu cu. */
  const [sheetExpanded, setSheetExpanded] = useState(false);
  const sheetDragRef = useRef<{ startY: number; moved: boolean } | null>(null);
  const sheetTabEffectFirstRun = useRef(true);
  const navOffRoute = useRef(0);
  const navRouteTo = useRef<GeoPoint | null>(null);
  const navRouteMode = useRef<RouteMode>("driving");
  const navReports = useRef<StoredReport[]>([]);
  const navActiveRoute = useRef<RouteResult | null>(null);
  useEffect(() => {
    navRouteTo.current = routeTo;
  }, [routeTo]);
  useEffect(() => {
    navRouteMode.current = activeRouteMode;
  }, [activeRouteMode]);
  useEffect(() => {
    navReports.current = visibleReports;
  }, [visibleReports]);
  useEffect(() => {
    return () => {
      if (navWatchId.current !== null) navigator.geolocation.clearWatch(navWatchId.current);
    };
  }, []);
  const [sidebarTab, setSidebarTab] = useState<"list" | "route" | "shop">("list");
  /* Doi tab bang nut bam hay bang code (chi duong tu quan an / chat)
     deu dong bo trang thai tam chan: tab Tim duong thi thu gon de thay
     ban do + khung tim duong tren ban do, 2 tab kia thi mo tam chan.
     Bo qua lan chay dau (mount) de tam chan mac dinh thu gon. */
  useEffect(() => {
    if (sheetTabEffectFirstRun.current) {
      sheetTabEffectFirstRun.current = false;
      return;
    }
    setSheetExpanded(true);
  }, [sidebarTab]);
  function selectTab(tab: "list" | "route" | "shop") {
    setSidebarTab(tab);
    setSheetExpanded(true);
  }

  /* Keo tay cam cua tam chan duoi (mobile): keo len hon 60px thi mo,
     keo xuong hon 60px thi thu; bam nhe (khong keo) thi doi trang thai.
     touch-none tren tay cam de trinh duyet khong cuon trang khi keo. */
  function onSheetHandlePointerDown(e: React.PointerEvent<HTMLButtonElement>) {
    sheetDragRef.current = { startY: e.clientY, moved: false };
    e.currentTarget.setPointerCapture(e.pointerId);
  }
  function onSheetHandlePointerMove(e: React.PointerEvent<HTMLButtonElement>) {
    const drag = sheetDragRef.current;
    if (!drag) return;
    const dy = e.clientY - drag.startY;
    if (Math.abs(dy) > 12) drag.moved = true;
    if (dy < -60) {
      setSheetExpanded(true);
      sheetDragRef.current = null;
    } else if (dy > 60) {
      setSheetExpanded(false);
      sheetDragRef.current = null;
    }
  }
  function onSheetHandlePointerUp() {
    const drag = sheetDragRef.current;
    sheetDragRef.current = null;
    if (drag && !drag.moved) setSheetExpanded((v) => !v);
  }
  const [showEateries, setShowEateries] = useState(false);
  const [eateries, setEateries] = useState<Eatery[]>([]);
  const [mapBounds, setMapBounds] = useState<[[number, number], [number, number]] | null>(null);
  const [mapZoom, setMapZoom] = useState(13);
  const [reportAreas, setReportAreas] = useState<Record<string, AreaDetail>>({});
  const [pickedAddress, setPickedAddress] = useState<string | null>(null);
  const [liveToast, setLiveToast] = useState("");
  const [toastMascot, setToastMascot] = useState(false);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>(PICKUP_POINTS);
  const [comments, setComments] = useState<ReportComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const pickRequest = useRef(0);

  /* Vừa đăng nhập xong: lớp phủ sáng mờ dần để bản đồ mở ra từ trang đăng nhập. */
  const [showCosmic, setShowCosmic] = useState(false);
  /* Quay lại từ trang giới thiệu: bản đồ phóng to dần hiện ra. */
  const [pageEntering, setPageEntering] = useState(false);
  /* Khung chat "Hoi Giot Nho": mo tu muc o day sidebar (05/12/2026). */
  const [chatOpen, setChatOpen] = useState(false);
  /* Mo modal/drawer nay thi dong panel chong truoc do (25/12/2026):
     chatbot drawer, bao nhanh va form bao ngap khong xep chong nhau. */
  function openChat() { setQuickOpen(false); setFormOpen(false); setChatOpen(true); }
  function openQuick() { setChatOpen(false); setFormOpen(false); setQuickOpen(true); }
  /* Ten khu vuc dang xem (05/12/2026, theo mau): lay tu tam ban do hien
     tai qua reverse-geocode; chua biet thi "TP. Ho Chi Minh". */
  const [locationLabel, setLocationLabel] = useState("TP. Hồ Chí Minh");
  const locationCenterRef = useRef<{ lat: number; lng: number } | null>(null);
  /* Tam ban do moi nhat — de ket qua reverse-geocode ve cham khong ghi
     de ten khu vuc moi (loi 08/12/2026: mo trang roi chon Da Nang ngay
     thi ket qua reverse cua tam cu ve sau, ghi de nhan "Da Nang" thanh
     ten tam cu). */
  const mapCenterRef = useRef<{ lat: number; lng: number }>({ lat: MAP_CENTER[0], lng: MAP_CENTER[1] });
  /* Ref chống StrictMode gọi effect 2 lần lúc mount: lần 1 đã đọc + xóa cờ
     và đặt timeout, lần 2 chạy lại thì không còn cờ nên state kẹt true mãi. */
  const enteringHandledRef = useRef(false);
  useEffect(() => {
    if (enteringHandledRef.current) return;
    enteringHandledRef.current = true;
    let flag = false;
    try {
      flag = window.sessionStorage.getItem("pageEnter") === "zoom-in";
      window.sessionStorage.removeItem("pageEnter");
    } catch {
      flag = false;
    }
    if (!flag) return;
    setPageEntering(true);
    window.setTimeout(() => setPageEntering(false), 600);
  }, []);
  /* Chống StrictMode gọi effect 2 lần: lần 1 đã đọc + xóa cờ và đặt timeout,
     lần 2 chạy lại thì không còn cờ nên state kẹt true mãi. */
  const cosmicHandledRef = useRef(false);
  useEffect(() => {
    if (cosmicHandledRef.current) return;
    cosmicHandledRef.current = true;
    let flag = false;
    try {
      flag = window.sessionStorage.getItem("justLoggedIn") === "1";
      window.sessionStorage.removeItem("justLoggedIn");
    } catch {
      flag = false;
    }
    if (!flag) return;
    setShowCosmic(true);
    window.setTimeout(() => setShowCosmic(false), 950);
  }, []);

  /* Quán ăn: bật thì tải quán trong khung bản đồ đang hiện; kéo/zoom bản đồ
     thì tải lại sau 600ms (chống gọi dồn). Tắt thì xóa hết. */
  useEffect(() => {
    /* Chi goi quan an khi zoom >= 13: zoom toan quoc khung qua rong,
       server tra 400. Zoom nho thi xoa ghim va hien goi y phong to. */
    if (!showEateries || !mapBounds) return;
    if (mapZoom < 13) {
      setEateries([]);
      return;
    }
    const t = window.setTimeout(() => {
      void fetchEateries(mapBounds)
        .then(setEateries)
        .catch(() => setEateries([]));
    }, 600);
    return () => window.clearTimeout(t);
  }, [showEateries, mapBounds, mapZoom]);

  /* Toast bao cao moi tu bien mat sau 5 giay. */
  useEffect(() => {
    if (!liveToast) return;
    const t = window.setTimeout(() => {
      setLiveToast("");
      setToastMascot(false);
    }, 5000);
    return () => window.clearTimeout(t);
  }, [liveToast]);

  /* Dong bo hang doi offline: mo app thi gui lai bao cao da doi, co mang
     lai (su kien "online") thi gui tiep. */
  useEffect(() => {
    void flushOutbox().then((sent) => {
      if (sent > 0) setLiveToast(`Đã gửi ${sent} báo cáo đang đợi trong hàng đợi offline.`);
    });
    const onOnline = () => {
      void flushOutbox().then((sent) => {
        if (sent > 0) setLiveToast(`Đã có mạng lại, đã gửi ${sent} báo cáo đang đợi.`);
      });
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushOutbox]);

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
    handleRouteEndpointChange("to", point);
    setSidebarTab("route");
    if (routeFrom) void findRoute(routeFrom, point);
  }

  /* Bấm "Chỉ đường tới lấy" ở tab Mua nhanh: đặt điểm lấy đồ làm điểm đến,
     chuyển sang tab Tìm đường; nếu đã có điểm đi thì tìm đường luôn. */
  function handleRouteToPickup(point_: PickupPoint) {
    const point: GeoPoint = { lat: point_.lat, lng: point_.lng, label: point_.name };
    handleRouteEndpointChange("to", point);
    setSidebarTab("route");
    if (routeFrom) void findRoute(routeFrom, point);
  }

  function handleChatFocus(id: string) {
    handleSelect(id);
  }

  function handleChatRoute(from: GeoPoint, to: GeoPoint) {
    handleRouteEndpointChange("from", from);
    handleRouteEndpointChange("to", to);
    setSidebarTab("route");
    void findRoute(from, to);
  }

  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const activeRouteList = routeModes[activeRouteMode];
  const activeRoute = activeRouteList ? activeRouteList[routeModeIdx[activeRouteMode]] ?? null : null;
  useEffect(() => {
    navActiveRoute.current = activeRoute;
  }, [activeRoute]);
  const hasRoute = routeModes.driving !== null || routeModes.foot !== null;
  /* Tam ban do dang hien: nut "Theo doi khu vuc nay" dang ky dung tam nay. */
  const mapCenter = useMemo(
    () =>
      mapBounds
        ? { lat: (mapBounds[0][0] + mapBounds[1][0]) / 2, lng: (mapBounds[0][1] + mapBounds[1][1]) / 2 }
        : { lat: MAP_CENTER[0], lng: MAP_CENTER[1] },
    [mapBounds],
  );

  /* Ten khu vuc dang xem (05/12/2026): lay ten phuong/quan/thanh pho
     that tu tam ban do (reverse-geocode, cho 1,5 giay sau khi dung keo
     va chi goi lai khi tam dich hon 500 m) — khong doan mo ten. */
  useEffect(() => {
    mapCenterRef.current = mapCenter;
    const prev = locationCenterRef.current;
    if (prev) {
      const movedKm =
        Math.sqrt((mapCenter.lat - prev.lat) ** 2 + (mapCenter.lng - prev.lng) ** 2) * 111;
      if (movedKm < 0.5) return;
    }
    const requested = mapCenter;
    const t = window.setTimeout(() => {
      void reverseGeocodeDetail(requested.lat, requested.lng).then((detail) => {
        if (!detail) return;
        /* Chi nhan ket qua neu tam ban do van o cho da hoi — ket qua
           cua tam cu ve cham thi bo, khong ghi de ten khu vuc moi. */
        const cur = mapCenterRef.current;
        const movedKm =
          Math.sqrt((cur.lat - requested.lat) ** 2 + (cur.lng - requested.lng) ** 2) * 111;
        if (movedKm >= 0.5) return;
        const parts = [detail.suburb, detail.cityDistrict, detail.city].filter(Boolean);
        if (parts.length > 0) {
          setLocationLabel(parts.join(", "));
          locationCenterRef.current = requested;
        }
      });
    }, 1500);
    return () => window.clearTimeout(t);
  }, [mapCenter]);

  /* Loc danh sach theo chip trang thai + muc ngap + o tim kiem RIENG
     cua danh sach (listQuery) — logic nam trong ham thuan
     filterReportForList (src/lib/flood.ts, co test). O tim dia diem
     tren ban do (query) khong loc danh sach nua. */
  const filtered = useMemo(() => {
    return reports
      .filter((r) => filterReportForList(r, { statusFilter, severityFilter, query: listQuery, isAdmin }))
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [reports, statusFilter, severityFilter, listQuery, isAdmin]);

  /* Danh sach "Quanh ban luc nay" chi hien bao cao trong khung ban do
     dang xem (loi 08/12/2026: xem Da Nang van hien bao cao o phia
     Nam). Loc rieng o day, khong loc `filtered` goc, vi ghim tren ban
     do + goi y bao cao trong o tim kiem ban do van can du lieu toan bo. */
  /* Doi bo loc trang thai: bao cao dang chon khong con trong danh sach
     loc thi xoa chon, tranh the chi tiet treo cua muc da bi loc ra. */
  useEffect(() => {
    if (!selectedId || reports.length === 0) return;
    if (!filtered.some((r) => r.id === selectedId)) setSelectedId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statusFilter]);

  const areaFiltered = useMemo(
    () => filtered.filter((r) => inMapBounds(r, mapBounds, mapCenter)),
    [filtered, mapBounds, mapCenter],
  );

  /* Co bao cao nao trong khung dang xem khong (bo qua bo loc trang
     thai/muc/tim kiem) — de dong trong cua danh sach noi dung ly do:
     khu vuc nay that su chua co bao cao, hay chi la khong khop bo loc. */
  const anyInView = useMemo(
    () => reports.some((r) => inMapBounds(r, mapBounds, mapCenter)),
    [reports, mapBounds, mapCenter],
  );
  const listEmptyTitle = listQuery.trim() !== ""
    ? "Không có điểm ngập nào khớp với tìm kiếm."
    : !anyInView
      ? "Khu vực đang xem chưa có điểm ngập nào."
      : "Chưa có điểm ngập nào khớp bộ lọc.";

  useEffect(() => {
    if (!selectedId) {
      setComments([]);
      return;
    }
    let active = true;
    setCommentsLoading(true);
    void fetchComments(selectedId)
      .then((res) => {
        if (active) setComments(res.comments);
      })
      .catch(() => {
        if (active) setComments([]);
      })
      .finally(() => {
        if (active) setCommentsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedId]);

  async function handleToggleResolve(report: StoredReport) {
    const nextStatus = report.status === "RESOLVED" ? "ACTIVE" : "RESOLVED";
    try {
      await change(`/${report.id}/resolve`, "PATCH", { status: nextStatus });
      setLiveToast(nextStatus === "RESOLVED" ? "Đã đánh dấu điểm ngập đã rút nước." : "Đã mở lại cảnh báo điểm ngập.");
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa cập nhật được trạng thái.");
    }
  }

  async function handlePostComment(reportId: string) {
    const trimmed = commentText.trim();
    if (!trimmed || commentBusy) return;
    setCommentBusy(true);
    try {
      const { comment } = await postComment(reportId, trimmed);
      setComments((prev) => [comment, ...prev]);
      setCommentText("");
      setLiveToast("Đã gửi cập nhật hiện trường.");
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa gửi được bình luận.");
    } finally {
      setCommentBusy(false);
    }
  }

  async function handleDeleteComment(reportId: string, commentId: string) {
    if (commentBusy) return;
    setCommentBusy(true);
    try {
      await removeComment(reportId, commentId);
      setComments((prev) => prev.filter((c) => c.id !== commentId));
      setLiveToast("Đã xóa bình luận.");
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa xóa được bình luận.");
    } finally {
      setCommentBusy(false);
    }
  }

  function handleSelect(id: string) {
    const r = reports.find((x) => x.id === id);
    setSelectedId(id);
    if (!r) return;
    setFocus([r.latitude, r.longitude]);
    const key = r.latitude + "," + r.longitude;
    if (!reportAreas[key]) {
      void reverseGeocodeDetail(r.latitude, r.longitude).then(detail => {
        if (detail) setReportAreas(previous => ({ ...previous, [key]: detail }));
      });
    }
  }

  async function handleVote(report: StoredReport, verdict: Verdict | null) {
    if (!session) {
      setLiveToast("Đăng nhập để xác minh báo cáo này.");
      return;
    }
    try {
      const path = "/" + report.id + "/verification";
      await change(path, verdict ? (report.myVerdict ? "PATCH" : "POST") : "DELETE", verdict ? { verdict } : undefined);
      setLiveToast(verdict ? "Đã lưu xác minh." : "Đã rút xác minh.");
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa lưu được xác minh.");
      void refresh();
    }
  }

  /* Xac nhan tai cho (05/12/2026): an danh, khong can dang nhap. Toa do
     da duoc kiem tra o client (<= 200 m) truoc khi goi; server kiem tra
     lai truoc khi ghi nhan. */
  async function handleOnsiteConfirm(report: StoredReport, verdict: OnsiteVerdict, coords: OnsiteCoords) {
    try {
      await postOnsiteConfirm(report.id, verdict, coords.lat, coords.lng);
      setLiveToast("Cảm ơn, đã ghi nhận xác nhận của bạn.");
      void refresh();
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa ghi nhận được xác nhận.");
    }
  }

  function startReport() {
    setChatOpen(false);
    setQuickOpen(false);
    ++pickRequest.current;
    setEditing(null);
    setFormOpen(false);
    setPicked(null);
    setPickedAddress(null);
    setRoutePicking(null);
    setPicking(true);
  }

  function editReport(report: StoredReport) {
    ++pickRequest.current;
    setEditing(report);
    setPicked({ lat: report.latitude, lng: report.longitude });
    setPickedAddress(null);
    setChatOpen(false);
    setQuickOpen(false);
    setFormOpen(true);
  }

  async function deleteReport(report: StoredReport) {
    if (!window.confirm("Xóa báo cáo tại " + displayAddress(report) + " và các xác minh liên quan?")) return;
    try {
      await change("/" + report.id, "DELETE");
      setSelectedId(null);
      setLiveToast("Đã xóa báo cáo.");
    } catch (error) {
      setLiveToast(error instanceof Error ? error.message : "Chưa xóa được báo cáo.");
    }
  }

  async function handleSubmit(data: ReportInput) {
    let report: StoredReport | undefined;
    try {
      report = await change(editing ? "/" + editing.id : "", editing ? "PATCH" : "POST", data);
    } catch (error) {
      /* Mat mang khi gui bao cao moi: dua vao hang doi offline de tu gui
         lai khi co mang, thay vi lam mat bao cao. Sua bao cao cu thi khong
         dua vao doi (can id tren server de PATCH) nen bao loi nhu cu. */
      const offline =
        !editing &&
        (typeof navigator !== "undefined" && !navigator.onLine || error instanceof TypeError);
      if (offline) {
        const res = enqueueReport(data);
        refreshOutbox();
        if (res.queued) {
          setFormOpen(false);
          setEditing(null);
          setPicked(null);
          setPickedAddress(null);
          setLiveToast("Mất mạng: báo cáo đã lưu vào hàng đợi offline, sẽ tự gửi khi có mạng lại.");
          return;
        }
        setLiveToast("Mất mạng và hàng đợi offline đã đầy (tối đa 20), thử gửi lại sau.");
        return;
      }
      throw error;
    }
    if (!report) return;
    setPicked(null);
    setPickedAddress(null);
    setFormOpen(false);
    setEditing(null);
    setSidebarTab("list");
    // Bao cao moi dang cho duyet: chua hien tren ban do nen khong chon
    // diem; bao ro cho nguoi gui biet la bao cao dang doi quan tri vien duyet.
    if (!editing && report.status === "PENDING") {
      setLiveToast("Báo cáo của bạn đang chờ duyệt. Sau khi quản trị viên duyệt, điểm ngập sẽ hiện trên bản đồ.");
      setToastMascot(true);
      return;
    }
    if (!editing && report.status === "REJECTED") {
      setLiveToast(`Báo cáo của bạn đã bị từ chối: ${report.rejectReason ?? "Số điện thoại không hợp lệ."}`);
      setToastMascot(true);
      return;
    }
    setSelectedId(report.id);
    setFocus([report.latitude, report.longitude]);
    setLiveToast("Đã lưu báo cáo.");
    setToastMascot(true);
  }

  /* Bam 1 diem tren ban do khi dang chon vi tri bao ngap: ghim dung diem do,
     mo form, dong thoi lay ten duong/khu vuc that tu toa do de tu dien vao
     o dia chi (giong Google Maps hien ten cho khi tha ghim). */
  function handlePick(lat: number, lng: number) {
    setPicked({ lat, lng });
    setPicking(false);
    setChatOpen(false);
    setQuickOpen(false);
    setFormOpen(true);
    setPickedAddress(null);
    const request = ++pickRequest.current;
    void reverseGeocode(lat, lng).then((label) => {
      if (request === pickRequest.current) setPickedAddress(label);
    });
  }

  /* Tìm đường: bấm chọn điểm đi/điểm đến trên bản đồ. */
  async function handleRoutePick(lat: number, lng: number) {
    const which = routePicking;
    if (!which) return;
    setRoutePicking(null);
    const label = await reverseGeocode(lat, lng);
    const point: GeoPoint = { lat, lng, label };
    if (which === "from") handleRouteEndpointChange("from", point);
    else handleRouteEndpointChange("to", point);
  }

  /* Xin quyen vi tri 1 lan (08/12/2026): goi ham nay tu nut co giai
     thich ro rang (nut "Cho phep vi tri & bat dau dan duong", nut
     "Vi tri") chu khong goi len luc mo trang — trinh duyet chi hien
     bang hoi quyen khi nguoi dung hieu vi sao can vi tri. Tra ve vi
     tri lay duoc neu cap quyen, kem ma loi de phan biet tu choi quyen
     (1), khong lay duoc (2), het thoi gian (3). */
  type GpsPermissionResult = { ok: true; pos: GeolocationPosition } | { ok: false; code?: number };
  async function requestGpsPermission(): Promise<GpsPermissionResult> {
    if (!("geolocation" in navigator)) {
      setGpsState("unsupported");
      return { ok: false, code: 0 };
    }
    return new Promise((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setGpsState("granted");
          resolve({ ok: true, pos });
        },
        (err) => {
          if (gpsErrorKind(err.code) === "denied") setGpsState("denied");
          resolve({ ok: false, code: err.code });
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
      );
    });
  }

  /* Nut "Thu lai" trong khung huong dan bat quyen: chi hoi lai quyen,
     khong bat dau dan duong ngay (de nguoi dung tu bam "Bat dau dan
     duong" sau khi cap quyen). */
  async function handleEnableGps() {
    await requestGpsPermission();
  }

  /* Vị trí của tôi làm điểm đi (cần cho phép trình duyệt dùng vị trí).
     Bi tu choi thi khong bao loi do nua — khung huong dan bat quyen
     hien trong khung tim duong, tuyen tinh van giu nguyen. */
  async function handleMyLocation() {
    const res = await requestGpsPermission();
    if (!res.ok) {
      if (res.code === 0) setRouteError("Trình duyệt không hỗ trợ lấy vị trí.");
      else if (res.code === 1) setRouteError("");
      else if (res.code === 3) setRouteError("Lấy vị trí hơi lâu, bấm Vị trí để thử lại.");
      else setRouteError("Chưa lấy được vị trí của bạn, thử lại sau.");
      return;
    }
    const lat = res.pos.coords.latitude;
    const lng = res.pos.coords.longitude;
    void reverseGeocode(lat, lng).then((label) => handleRouteEndpointChange("from", { lat, lng, label }));
  }

  /* Tìm đường cả 2 chế độ cùng lúc (đi xe + đi bộ) để so sánh quãng đường.
     Lấy song song, chế độ nào lỗi thì chế độ kia vẫn hiện. */
  async function findRoute(from: GeoPoint, to: GeoPoint) {
    /* Diem di trung diem den (09/12/2026): khong goi OSRM lay tuyen
       0 m · 0 phut roi hien nut dan duong — bao thang, khong tinh tuyen. */
    if (isSamePlace(from, to)) {
      setRouteError("Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau.");
      setRouteOptions({ driving: null, foot: null });
      setRouteLoading(false);
      return;
    }
    const req = ++routeRequestRef.current;
    setRouteLoading(true);
    setRouteError("");
    setArrivalNote("");
    const [drivingRes, footRes] = await Promise.allSettled([
      getRoutes(from, to, "driving"),
      getRoutes(from, to, "foot"),
    ]);
    /* Diem di/diem den da doi trong luc cho (vd go diem den moi khi
       dang tinh duong) thi bo ket qua cu — tuyen cu khong duoc hien
       lai cho diem moi, ke ca trang thai dang tai. */
    if (req !== routeRequestRef.current) return;
    const next: typeof routeOptions = { driving: null, foot: null };
    if (drivingRes.status === "fulfilled") next.driving = drivingRes.value;
    if (footRes.status === "fulfilled") next.foot = footRes.value;
    if (!next.driving && !next.foot) {
      setRouteError(
        drivingRes.status === "rejected" && drivingRes.reason instanceof Error
          ? drivingRes.reason.message
          : "Không tìm được đường đi.",
      );
    }
    setRouteOptions(next);
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteLoading(false);
    /* Khong tu bat dan duong ngay sau khi tim duoc tuyen nua
       (08/12/2026): nguoi dung bam nut "Cho phep vi tri & bat dau dan
       duong" trong khung tim duong tren ban do khi da hieu vi sao can
       vi tri — luc do moi hien bang hoi quyen cua trinh duyet. */
  }

  async function handleFindRoute() {
    if (!routeFrom || !routeTo) return;
    await findRoute(routeFrom, routeTo);
  }

  function handleClearRoute() {
    routeRequestRef.current++;
    setRouteLoading(false);
    stopNavigation();
    setRouteOptions({ driving: null, foot: null });
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteError("");
    setArrivalNote("");
  }

  /* --- Dan duong truc tiep (GPS that) --- */
  function stopNavigation() {
    if (navWatchId.current !== null) {
      navigator.geolocation.clearWatch(navWatchId.current);
      navWatchId.current = null;
    }
    if (navErrorTimer.current !== null) {
      window.clearTimeout(navErrorTimer.current);
      navErrorTimer.current = null;
    }
    navOffRoute.current = 0;
    setNavActive(false);
    setNavPos(null);
  }

  async function recalcRoute(from: GeoPoint) {
    const to = navRouteTo.current;
    if (!to) return;
    const mode = navRouteMode.current;
    const req = routeRequestRef.current;
    setLiveToast("Đi lệch đường — đang tính lại tuyến mới.");
    try {
      const routes = await getRoutes(from, to, mode);
      /* Doi diem den trong luc tinh lai thi bo ket qua cu — giong
         findRoute, tuyen cu khong duoc ghi de len tuyen moi. */
      if (req !== routeRequestRef.current) return;
      setRouteOptions((prev) => ({ ...prev, [mode]: routes }));
      setRouteModeIdx((prev) => ({ ...prev, [mode]: 0 }));
    } catch {
      setLiveToast("Chưa tính lại được tuyến đường.");
    }
  }

  function handleNavPosition(pos: GeolocationPosition) {
    /* Co fix moi -> huy hen dung dan (neu loi vua xay ra truoc do chi
       la mat tin hieu nhat thoi). */
    if (navErrorTimer.current !== null) {
      window.clearTimeout(navErrorTimer.current);
      navErrorTimer.current = null;
    }
    const lat = pos.coords.latitude;
    const lng = pos.coords.longitude;
    const rawHeading = pos.coords.heading;
    const heading = typeof rawHeading === "number" && Number.isFinite(rawHeading) ? rawHeading : null;
    const accuracy = pos.coords.accuracy ?? 0;
    setNavPos({ lat, lng, heading, accuracy });
    const route = navActiveRoute.current;
    const dest = navRouteTo.current;
    if (!route || !dest) return;
    const info = arrivalInfo(lat, lng, dest, route.geometry);
    if (info) {
      /* Den noi bang diem cuoi that cua tuyen thi giai thich khoang
         cach con lai toi ghim dich (09/12/2026): vd den cuoi tuyen Le
         Thai To nhung ghim Ho Hoan Kiem giua ho con cach 118 m — toast
         chi hien 5 giay nen ghi chu giu lai trong khung tim duong. */
      const note =
        info.via === "routeEnd" && info.remainingM >= 10
          ? `Đã đến nơi. Còn cách điểm đã chọn khoảng ${formatDistance(info.remainingM)}.`
          : "Đã đến nơi.";
      setArrivalNote(info.via === "routeEnd" && info.remainingM >= 10 ? note : "");
      setLiveToast(note);
      stopNavigation();
      return;
    }
    if (distanceToRouteM(lat, lng, route.geometry) > 50) {
      navOffRoute.current += 1;
      if (navOffRoute.current >= 2) {
        navOffRoute.current = 0;
        void recalcRoute({ lat, lng, label: "Vị trí của bạn" });
      }
    } else {
      navOffRoute.current = 0;
    }
  }

  /* Theo doi GPS khi dan duong (08/12/2026): loi tu choi quyen thi dung
     ngay + hien huong dan bat quyen trong khung tim duong (giu tuyen
     tinh); het thoi gian thi thu lai watch toi da 2 lan (mat song nhat
     thoi khi dang di duong); khong lay duoc vi tri thi giu hen gio dung
     dan 5 giay nhu cu roi moi dung + bao, giu tuyen tinh. */
  function startWatch(): number {
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        if (navErrorTimer.current !== null) {
          window.clearTimeout(navErrorTimer.current);
          navErrorTimer.current = null;
        }
        navRetryCount.current = 0;
        handleNavPosition(pos);
      },
      (err) => {
        if (gpsErrorKind(err.code) === "denied") {
          if (navWatchId.current !== null) {
            navigator.geolocation.clearWatch(navWatchId.current);
            navWatchId.current = null;
          }
          setNavActive(false);
          setNavPos(null);
          setGpsState("denied");
          setLiveToast("Chưa bật quyền vị trí — vẫn hiện tuyến đường tĩnh.");
          return;
        }
        if (shouldRetryGpsWatch(err.code, navRetryCount.current)) {
          navRetryCount.current += 1;
          if (navWatchId.current !== null) navigator.geolocation.clearWatch(navWatchId.current);
          navWatchId.current = startWatch();
          return;
        }
        /* GPS mat tin hieu: khong dung dan ngay. Tren duong that tin
           hieu hay chop tat nhat thoi (ham, mat song); trinh duyet
           mock GPS cung hay bao loi 1 lan roi moi dua vi tri moi.
           Doi 5 giay: co fix moi thi tiep tuc dan, het 5 giay van
           khong co thi moi dung + bao, giu tuyen tinh. */
        if (navErrorTimer.current !== null) return;
        navErrorTimer.current = window.setTimeout(() => {
          navErrorTimer.current = null;
          if (navWatchId.current !== null) {
            navigator.geolocation.clearWatch(navWatchId.current);
            navWatchId.current = null;
          }
          setNavActive(false);
          setNavPos(null);
          setLiveToast("Không lấy được vị trí GPS (kiểm tra quyền vị trí) — vẫn hiển thị tuyến đường tĩnh.");
        }, 5000);
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    );
    return id;
  }

  async function startNavigation() {
    if (navActive) return;
    /* Phong tuyen 0 m (09/12/2026): diem di trung diem den thi khong
       dan duong — findRoute da chan truoc, day la lop phong thu neu
       tuyen 0 m lo lot qua duoc (vd tinh lai khi di lech). */
    if (navActiveRoute.current && navActiveRoute.current.distanceM < SAME_PLACE_M) {
      setLiveToast("Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau.");
      return;
    }
    if (!("geolocation" in navigator)) {
      setGpsState("unsupported");
      setLiveToast("Trình duyệt không hỗ trợ GPS — vẫn hiển thị tuyến đường tĩnh.");
      return;
    }
    /* Chua cap quyen thi hoi truoc khi bat watch — bang hoi quyen hien
       ra ngay sau khi nguoi dung bam nut co giai thich trong khung tim
       duong, khong phai luc mo trang hay vua tim xong tuyen. */
    if (gpsState !== "granted") {
      const res = await requestGpsPermission();
      if (!res.ok) return;
    }
    navOffRoute.current = 0;
    navRetryCount.current = 0;
    setNavPos(null);
    setNavActive(true);
    navWatchId.current = startWatch();
  }

  /* Chon 1 dia diem tu goi y tim kiem: bay ban do toi dung toa do that
     cua dia diem (khong phai tam quan), o tim kiem giu ten dia diem,
     cam ghim rieng tai dia diem do. */
  function handlePickPlace(p: PlaceSuggestion) {
    setPickedPlace(p);
    setQuery(p.name);
    setFocus([p.lat, p.lng]);
  }

  return (
    <div
      className={
        "map-dark map-page-bg ui-v2 ui-v3 ui-fragma-map flex h-dvh flex-col gap-4 p-3 font-sans text-ink lg:h-dvh lg:gap-5 lg:p-6" +
        (pageEntering ? " page-entering" : "")
      }
    >
      <Header
        user={session?.user ? { name: session.user.name, email: session.user.email } : null}
        isAdmin={isAdmin}
      />
      {/* Ban 3 (21/12/2026): hang bento dieu hanh o thanh tren — so THAT
          tu bao cao trong khung ban do dang xem (reports + inMapBounds),
          khong bia so. Chi trinh bay, khong doi logic/du lieu. */}
      {(() => {
        const inView = reports.filter((r) => inMapBounds(r, mapBounds, mapCenter));
        const activeInView = inView.filter((r) => !r.hidden && (r.status ?? "ACTIVE") === "ACTIVE");
        const resolvedInView = inView.filter((r) => r.status === "RESOLVED");
        const deepestCm = activeInView.length ? Math.max(...activeInView.map((r) => r.waterLevelCm)) : null;
        const tiles = [
          { label: "Đang ngập", value: String(activeInView.length), sub: "điểm trong khung xem", tone: "tone-sky" },
          { label: "Sâu nhất", value: deepestCm === null ? "—" : deepestCm + " cm", sub: "mức nước dân báo", tone: "tone-orange" },
          { label: "Đã rút", value: String(resolvedInView.length), sub: "điểm trong khung xem", tone: "tone-teal" },
          {
            label: "Cập nhật",
            value: lastSync ? new Date(lastSync).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" }) : "—",
            sub: !liveOn ? "đã tạm dừng" : loadError ? "mất kết nối" : lastSync ? "trực tiếp" : "đang tải",
            tone: "tone-violet",
          },
        ];
        return (
          <div className="ui-v3-bento" role="group" aria-label="Số liệu ngập trong khung bản đồ đang xem">
            {tiles.map((t) => (
              <div key={t.label} className={"ui-v3-bento-tile " + t.tone}>
                <span className="ui-v3-bento-label">{t.label}</span>
                <span className="ui-v3-bento-value">{t.value}</span>
                <span className="ui-v3-bento-sub">{t.sub}</span>
              </div>
            ))}
          </div>
        );
      })()}
      <div className="ui-v2-stage flex min-h-0 flex-1 flex-col gap-4 lg:flex-row lg:gap-5">
        {/* Tam chan duoi tren dien thoai (08/12/2026): duoi lg thi aside
            noi co dinh day man hinh (z-40: tren ban do, duoi khung
            modal z-50), mac dinh thu gon chi hien tay cam + tab + nut
            bao; mo rong toi da 80dvh. Tren desktop giu sidebar nhu cu. */}
        <aside className="glass ui-v2-panel ui-v3-sheet order-2 flex min-h-0 w-full flex-none flex-col overflow-hidden rounded-[26px] max-lg:fixed max-lg:inset-x-0 max-lg:bottom-0 max-lg:z-40 max-lg:max-h-[80dvh] max-lg:rounded-b-none lg:order-1 lg:w-[378px] lg:flex-none lg:shrink-0">
          <button
            type="button"
            aria-label={sheetExpanded ? "Thu gọn bảng" : "Mở rộng bảng"}
            aria-expanded={sheetExpanded}
            onPointerDown={onSheetHandlePointerDown}
            onPointerMove={onSheetHandlePointerMove}
            onPointerUp={onSheetHandlePointerUp}
            onPointerCancel={() => {
              sheetDragRef.current = null;
            }}
            className="flex shrink-0 cursor-grab touch-none justify-center pb-1 pt-2.5 active:cursor-grabbing lg:hidden"
          >
            <span className="h-1.5 w-10 rounded-full bg-slate-300" aria-hidden="true" />
          </button>
          {isAdmin ? (
            <a
              href="/admin"
              className={
                "flex shrink-0 items-center justify-between rounded-t-[26px] bg-[#E9F4F7] px-5 py-2.5 text-sm font-bold text-[#328A7B] hover:brightness-95" +
                (sheetExpanded ? "" : " max-lg:hidden")
              }
            >
              <span>Mở trang quản trị</span>
              <span aria-hidden="true">&gt;</span>
            </a>
          ) : null}
          {sidebarTab === "list" ? (
            <div className={"ui-v2-hero shrink-0 px-5 pb-1 pt-5" + (sheetExpanded ? "" : " max-lg:hidden")}>
              <h2 className="text-[22px] font-bold leading-tight text-ink">Quanh bạn lúc này</h2>
              <p className="mt-1 text-sm text-[#587286]">{locationLabel}</p>
              {/* Tim trong danh sach diem ngap (08/12/2026): o rieng, chi
                  loc danh sach + bo dem — khong lien quan o tim dia
                  diem tren ban do, go o tren khong lam mat ghimm. */}
              <div className="mt-3 flex items-center gap-2 rounded-[14px] border border-line bg-white px-3 py-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#587286" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M4 5h16l-6.2 7.2V19l-3.6-2v-4.8L4 5Z" />
                </svg>
                <input
                  value={listQuery}
                  onChange={(e) => setListQuery(e.target.value)}
                  placeholder="Lọc danh sách điểm ngập…"
                  aria-label="Lọc danh sách điểm ngập"
                  autoComplete="off"
                  className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-[#587286]"
                />
                {listQuery ? (
                  <button
                    type="button"
                    onClick={() => setListQuery("")}
                    aria-label="Xóa lọc danh sách"
                    className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#EDF5F7] text-xs font-bold text-[#587286] hover:text-ink"
                  >
                    ×
                  </button>
                ) : null}
              </div>
            </div>
          ) : null}
          <div className="ui-v2-tabs flex shrink-0 items-end gap-4 px-5 pt-3">
            <button
              type="button"
              onClick={() => selectTab("list")}
              className={
                "flex items-center gap-1.5 pb-2.5 pt-1 text-[13px] font-semibold transition " +
                (sidebarTab === "list" ? "tab-active" : "text-[#587286] hover:text-ink")
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 22S4 15 4 9a8 8 0 1 1 16 0c0 6-8 13-8 13Z" />
                <circle cx="12" cy="9" r="2.8" />
              </svg>
              Điểm ngập
            </button>
            <button
              type="button"
              onClick={() => selectTab("route")}
              className={
                "flex items-center gap-1.5 pb-2.5 pt-1 text-[13px] font-semibold transition " +
                (sidebarTab === "route" ? "tab-active" : "text-[#587286] hover:text-ink")
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <circle cx="5" cy="5" r="2" />
                <circle cx="19" cy="19" r="2" />
                <path d="M8 5h8a4 4 0 0 1 0 8H8a3 3 0 0 0 0 6h8" />
              </svg>
              Tìm đường
              {hasRoute ? <span className="ml-0.5 inline-block h-2 w-2 rounded-full bg-brand" /> : null}
            </button>
            <button
              type="button"
              onClick={() => selectTab("shop")}
              className={
                "flex items-center gap-1.5 pb-2.5 pt-1 text-[13px] font-semibold transition " +
                (sidebarTab === "shop" ? "tab-active" : "text-[#587286] hover:text-ink")
              }
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="4" y="7" width="16" height="15" rx="4" />
                <path d="M8 8V6a4 4 0 0 1 8 0v2" />
              </svg>
              Mua nhanh
            </button>
          </div>
          {/* Trang thai truc tiep (08/12/2026): nam NGOAI vung noi dung tab
              de luon hien ca khi tam chan thu gon tren dien thoai — truoc
              day no nam trong tab "Diem ngap" nen mobile bi an (max-lg:hidden)
              khien test e2e mobile khong thay chu "Truc tiep". Chi co 1 ban
              duy nhat cua dong nay tren trang (khong nhan doi) de Playwright
              getByText exact khong bi strict-mode violation. */}
          <div className="ui-v2-live mx-5 mt-3 flex flex-wrap items-center gap-2 rounded-[14px] border border-[#E7EFF2] bg-white px-3 py-2">
            <span className="relative flex h-2.5 w-2.5">
              {liveOn && !loadError && lastSync ? (
                <>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500" />
                </>
              ) : (
                <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-300" />
              )}
            </span>
            <span className={"text-xs font-bold " + (liveOn && !loadError && lastSync ? "text-emerald-700" : "text-muted")}>
              {!liveOn ? "Đã tạm dừng" : loadError ? "Mất kết nối" : lastSync ? "Trực tiếp" : "Đang tải"}
            </span>
            <span className="text-xs text-muted">
              {lastSync
                ? "Cập nhật lúc " + new Date(lastSync).toLocaleTimeString("vi-VN")
                : ""}
            </span>
            <button
              type="button"
              onClick={() => setLiveOn((v) => !v)}
              className="ml-auto rounded-full border border-line px-2 py-0.5 text-xs font-bold text-ink hover:bg-bg"
            >
              {liveOn ? "Tạm dừng" : "Bật lại"}
            </button>
          </div>
          {loadError && <div role="alert" className="mx-5 mt-3 rounded-[14px] border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-700">
            {loadError} <button className="font-bold underline" onClick={() => void refresh()}>Thử lại</button>
          </div>}
          {/* Noi dung tab (08/12/2026): tren dien thoai thi an khi tam chan
              thu gon, chi hien khi mo tam chan; tren desktop luon hien. */}
          <div className={"ui-v2-body " + (sheetExpanded ? "flex min-h-0 flex-1 flex-col" : "max-lg:hidden lg:flex lg:min-h-0 lg:flex-1 lg:flex-col")}>
          {sidebarTab === "list" ? (
            <>
              {/* Chip loc trang thai (theo mau): 1 cum nen #EDF5F7 — Tat ca /
                  Dang ngap / Da rut. Chip dang chon thi chu dam mau ink. */}
              <div className="ui-v2-filters shrink-0 px-5 pt-4">
                <div className="ui-v2-segment flex items-center justify-between rounded-[14px] bg-[#EDF5F7] px-2 py-1">
                  {([
                    { key: "ALL", label: "Tất cả" },
                    { key: "ACTIVE", label: "Đang ngập" },
                    { key: "RESOLVED", label: "Đã rút" },
                  ] as const).map((st) => (
                    <button
                      key={st.key}
                      type="button"
                      onClick={() => setStatusFilter(st.key)}
                      className={
                        "flex-1 rounded-[10px] px-2 py-2 text-sm transition " +
                        (statusFilter === st.key
                          ? "bg-white font-semibold text-ink shadow-sm"
                          : "font-normal text-[#587286] hover:text-ink")
                      }
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                {/* Loc muc ngap + diem bi an: giu tinh nang cu, dang vien
                    nho gon duoi cum chip trang thai. */}
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {FILTERS.map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setSeverityFilter(f.key)}
                      className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                        severityFilter === f.key
                          ? "border-transparent bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-md shadow-sky-500/30"
                          : "border-line bg-white text-ink hover:-translate-y-px hover:bg-bg hover:shadow-sm"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setStatusFilter(statusFilter === "DISPUTED" ? "ALL" : "DISPUTED")}
                    className={`rounded-full border px-3 py-1 text-xs font-semibold transition ${
                      statusFilter === "DISPUTED"
                        ? "border-sky-300 bg-sky-100 text-sky-700"
                        : "border-line bg-white text-muted hover:text-ink"
                    }`}
                  >
                    Bị ẩn
                  </button>
                </div>
                <p className="mt-2 text-xs text-[#587286]">
                  {areaFiltered.length} điểm ngập{mapBounds ? " tại khu vực đang xem" : ""} · điểm càng cũ càng mờ
                </p>
              </div>
              <div className="flood-scroll min-h-0 flex-1 overflow-y-auto">
              <DigestCard />
              <RainForecast center={mapCenter} label={locationLabel} />
              <div className="mt-3 flex flex-wrap items-center gap-2 px-5">
                <AlertBadge center={mapCenter} loggedIn={!!session} onToast={setLiveToast} />
                {outboxCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => void flushOutbox()}
                    className="rounded-full border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-bold text-amber-700"
                  >
                    {outboxCount} báo cáo đang đợi mạng · Gửi lại
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={handleToggleEateries}
                  className={
                    "rounded-full border px-3 py-1 text-xs font-bold " +
                    (showEateries
                      ? "border-amber-500 bg-amber-100 text-amber-800"
                      : "border-line bg-white text-ink hover:bg-bg")
                  }
                >
                  Quán ăn {showEateries ? "(" + eateries.length + ")" : ""}
                </button>
                {showEateries && mapZoom < 13 ? (
                  <span className="text-xs font-semibold text-amber-700">Phóng to để xem quán ăn</span>
                ) : null}
              </div>

          {selected ? (
            <div className="glass ui-v2-detail animate-fade-up mx-5 mt-4 rounded-[20px] p-4">
              {selected.photoUrl ? (
                <img
                  src={selected.photoUrl}
                  alt={displayAddress(selected)}
                  className="mb-3 h-36 w-full rounded-xl object-cover shadow-sm ring-1 ring-line"
                />
              ) : null}
              <span
                className={
                  "inline-block rounded-full px-2.5 py-1 text-xs font-semibold " +
                  (selected.status === "RESOLVED" ? "bg-[#EAF6F1] text-[#328A7B]" : "bg-[#FFF0E4] text-[#EA580C]")
                }
              >
                {selected.status === "RESOLVED" ? "Đã rút" : "Đang ngập"}
              </span>
              <h2 className="mt-2 text-[21px] font-bold leading-snug">{displayAddress(selected)}</h2>
              <p className="mt-1 text-sm text-[#587286]">
                {selected.waterLevelCm} cm · {floodAdvice(selected.waterLevelCm, selected.status === "RESOLVED")}
              </p>
              <p className="mt-2 flex items-center gap-1.5 text-[13px] font-semibold text-[#328A7B]">
                <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                  <circle cx="8" cy="8" r="8" fill="#328A7B" />
                  <path d="M4.5 8.2 7 10.7 11.5 5.8" stroke="#fff" strokeWidth="1.8" fill="none" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                {selected.confirmCount} người xác nhận
              </p>
              <p className="mt-1 text-xs text-[#587286]">
                Báo <TimeAgo date={selected.createdAt} /> · báo bởi {selected.authorName}
              </p>
              {selected.description ? (
                <p className="mt-2 text-sm">{selected.description}</p>
              ) : null}
              {drainEstimateLine(selected.estimatedClearInHours) ? (
                <p className="mt-1 text-xs text-muted">{drainEstimateLine(selected.estimatedClearInHours)}</p>
              ) : null}
              <div className="mt-3">
                <div className="mb-2 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs font-semibold text-muted">
                    Độ tin cậy {selected.trustScore.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} · {selected.hidden ? "Đã ẩn" : selected.status === "RESOLVED" ? "Đã rút nước" : "Đang hiển thị"}
                  </span>
                  {selected.confidenceLevel ? (
                    <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${CONFIDENCE_BADGE[selected.confidenceLevel].cls}`}>
                      {CONFIDENCE_BADGE[selected.confidenceLevel].label}
                    </span>
                  ) : null}
                </div>
                {selected.aiReason ? (
                  <p className="mb-2 text-[11px] text-muted">{selected.aiReason}</p>
                ) : null}
                {selected.riskFlags && selected.riskFlags.length > 0 ? (
                  <div className="mb-2 flex flex-wrap gap-1">
                    {selected.riskFlags.map((flag) => (
                      <span key={flag} className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                        {RISK_FLAG_LABEL[flag] || flag}
                      </span>
                    ))}
                  </div>
                ) : null}
                {selected.duplicatePhoto && <p className="mb-2 text-xs text-amber-700">Ảnh này cũng xuất hiện trong báo cáo khác.</p>}
                {selected.hidden ? (
                  <p className="mb-2">
                    <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      Cần xác minh
                    </span>
                    <span className="ml-2 text-[11px] text-muted">Báo cáo đang bị ẩn vì nhiều phản đối.</span>
                  </p>
                ) : null}
                <VerifyButtons report={selected} busy={saving} onVote={handleVote} />
                <OnsiteConfirm key={selected.id} report={selected} onConfirm={handleOnsiteConfirm} />
                {(selected.isOwner || selected.confirmCount >= 3 || isAdmin) ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleToggleResolve(selected)}
                    className="mt-2 rounded-full border border-emerald-300 bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 hover:bg-emerald-100 disabled:opacity-50"
                  >
                    {selected.status === "RESOLVED" ? "Mở lại cảnh báo ngập" : "Đánh dấu đã rút nước"}
                  </button>
                ) : null}
                {(selected.isOwner || isAdmin) && <div className="mt-2 flex gap-4 text-xs font-bold">
                  <button disabled={saving} className="text-brand underline" onClick={() => editReport(selected)}>Sửa báo cáo</button>
                  <button disabled={saving} className="text-red-400 underline" onClick={() => void deleteReport(selected)}>Xóa báo cáo</button>
                </div>}
                {isAdmin && !selected.isOwner ? (
                  <p className="mt-1 text-[11px] text-muted">Bạn đang dùng quyền quản trị nên sửa hoặc xóa được báo cáo này.</p>
                ) : null}

                <div className="mt-3 border-t border-line pt-3">
                  <p className="text-xs font-bold text-ink">
                    Cập nhật hiện trường ({comments.length})
                  </p>
                  {session ? (
                  <div className="mt-2 flex gap-1.5">
                    <input
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handlePostComment(selected.id);
                        }
                      }}
                      maxLength={500}
                      placeholder="VD: Nước đã rút bớt, xe máy đi được…"
                      className="input-pretty input-pretty-sm min-w-0 flex-1"
                    />
                    <button
                      type="button"
                      disabled={commentBusy || !commentText.trim()}
                      onClick={() => void handlePostComment(selected.id)}
                      className="shrink-0 rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white disabled:opacity-50"
                    >
                      Gửi
                    </button>
                  </div>
                  ) : (
                    <p className="mt-2 text-xs text-muted">
                      <a className="font-bold text-brand underline" href="/login">Đăng nhập</a> để cập nhật hiện trường.
                    </p>
                  )}
                  {commentsLoading ? (
                    <p className="mt-2 text-[11px] text-muted">Đang tải bình luận…</p>
                  ) : comments.length > 0 ? (
                    <ul className="mt-2 max-h-36 space-y-1.5 overflow-y-auto">
                      {comments.map((c) => (
                        <li key={c.id} className="rounded-lg border border-line bg-bg px-2.5 py-1.5 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-sky-700">{c.authorName}</span>
                            <span className="text-[10px] text-muted">
                              <TimeAgo date={c.createdAt} />
                              {c.isOwner ? (
                                <button
                                  type="button"
                                  disabled={commentBusy}
                                  onClick={() => void handleDeleteComment(selected.id, c.id)}
                                  className="ml-2 text-red-400 underline"
                                >
                                  Xóa
                                </button>
                              ) : null}
                            </span>
                          </div>
                          <p className="mt-0.5 text-ink">{c.content}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </div>
              </div>
            </div>
          ) : null}

              {(lastSync || reports.length > 0) && <FloodList reports={areaFiltered} selectedId={selectedId} onSelect={handleSelect} reportAreas={reportAreas} emptyTitle={listEmptyTitle} />}
              <ThanksCard />
            </div>
            </>
          ) : sidebarTab === "route" ? (
            <div className="ui-v2-route-in-sidebar min-h-0 flex-1 overflow-y-auto p-4">
              {/* Form tim duong nam truc tiep trong cot sidebar trai
                  (25/12/2026), khong bung card noi tren ban do nua.
                  Logic tuyen OSRM + xep hang tranh ngap giu nguyen. */}
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-base font-bold text-ink">Tìm đường</h2>
                <button
                  type="button"
                  onClick={() => selectTab("list")}
                  aria-label="Đóng khung tìm đường"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EDF5F7] text-lg font-bold leading-none text-[#587286] hover:text-ink"
                >
                  ×
                </button>
              </div>
              {(!lastSync || loadError) && <p className="mb-2 text-xs text-amber-700">Dữ liệu ngập chưa đồng bộ. Kiểm tra điều kiện thực tế trước khi đi.</p>}
                <RoutePanel
                from={routeFrom}
                to={routeTo}
                onFromChange={(p) => handleRouteEndpointChange("from", p)}
                onToChange={(p) => handleRouteEndpointChange("to", p)}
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
                navigating={navActive}
                onStartNav={startNavigation}
                onStopNav={stopNavigation}
                gpsState={gpsState}
                onEnableGps={handleEnableGps}
                searchCenter={mapCenter}
                arrivalNote={arrivalNote}
              />
            </div>
          ) : sidebarTab === "shop" ? (
            <ShopPanel
              loggedIn={!!session}
              onRouteToPickup={handleRouteToPickup}
              onPickupPointsLoaded={setPickupPoints}
              onToast={setLiveToast}
            />
          ) : null}
          </div>
          {/* Chan sidebar (theo mau): nut bao day du cam gradient + muc
              mo khung chat "Hoi Giot Nho". */}
          <div className="ui-v2-dock ui-v3-dock shrink-0 px-5 pb-5 pt-3">
            <button
              type="button"
              onClick={startReport}
              className="btn-cta btn-sheen flex w-full items-center justify-center gap-2 rounded-[18px] px-5 py-3.5 text-base font-semibold text-white shadow-lg"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Báo điểm ngập
            </button>
            <button
              type="button"
              onClick={openChat}
              className={
                "ui-v2-chat mt-4 flex w-full items-center justify-between rounded-[16px] px-1 py-1 text-left transition hover:bg-[#F2FAF8]"
              }
            >
              <span className="text-sm font-semibold text-ink">Hỏi Giọt Nhỏ</span>
              <DropMascot size={36} />
            </button>
          </div>
        </aside>

        {/* Ban do (08/12/2026): tren dien thoai cao gan full man hinh
            (flex-1 trong khung con lai sau header, toi thieu 320px),
            tam chan duoi noi chong len phan duoi ban do thay vi chen
            ban do lai nhu truoc (44dvh). Tren desktop giu nguyen. */}
        <main className="ui-v2-map relative isolate order-1 min-h-0 min-w-0 flex-1 overflow-hidden rounded-[26px] max-lg:min-h-[320px] lg:order-2 lg:h-auto lg:flex-1">
          <FloodMap
            reports={filtered.filter((r) => !r.hidden)}
            query={query}
            onQueryChange={setQuery}
            onToast={setLiveToast}
            onPickPlace={handlePickPlace}
            pickedPlace={pickedPlace}
            onClearPickedPlace={() => setPickedPlace(null)}
            searchCenter={mapCenter}
            routeOpen={sidebarTab === "route"}
            navPosition={navPos}
            navigating={navActive}
            selectedId={selectedId}
            onSelect={handleSelect}
            focus={focus}
            picking={picking}
            onPick={handlePick}
            saving={saving}
            onVote={handleVote}
            onOnsiteConfirm={handleOnsiteConfirm}
            routeGeometry={activeRoute ? activeRoute.geometry : null}
            routeCrossed={activeRoute ? activeRoute.crossed : []}
            routeFrom={routeFrom}
            routeTo={routeTo}
            routePicking={routePicking}
            onRoutePick={handleRoutePick}
            eateries={eateries}
            onBoundsChange={handleBoundsChange}
            onZoomChange={setMapZoom}
            onRouteToEatery={handleRouteToEatery}
            pickupPoints={pickupPoints}
            showPickupPoints={sidebarTab === "shop"}
            onRouteToPickup={handleRouteToPickup}
            reportAreas={reportAreas}
            picked={picked}
            zones={zones}
            showZones={showZones}
            onToggleZones={() => setShowZones((v) => !v)}
          />
          {picking ? (
            <div
              title="Bấm vào bản đồ để chọn vị trí ngập"
              className="absolute left-3 right-[84px] top-[76px] z-10 truncate rounded-full bg-ink px-4 py-2 text-center text-sm font-medium text-white shadow-lg lg:left-[464px] lg:right-[84px] lg:top-3"
            >
              Bấm vào bản đồ để chọn vị trí ngập
            </div>
          ) : null}
          {routePicking ? (
            <div
              title={"Bấm vào bản đồ để chọn " + (routePicking === "from" ? "điểm đi" : "điểm đến")}
              className="absolute left-3 right-[84px] top-[76px] z-10 truncate rounded-full bg-brand px-4 py-2 text-center text-sm font-medium text-white shadow-lg lg:left-[464px] lg:right-[84px] lg:top-3"
            >
              Bấm vào bản đồ để chọn {routePicking === "from" ? "điểm đi" : "điểm đến"}
            </div>
          ) : null}
          {/* Bao nhanh (theo mau): nut cam gradient noi goc duoi-phai ban
              do — mot cham la lay vi tri + gui, khong can go gi. Tren
              dien thoai nut xep tren nut vung hay ngap (290px = tam
              chan duoi thu gon ~204px + nut vung hay ngap 216px + khoang
              cach), tranh bi tam chan che mat va tranh de len nut kia;
              ghi chu vung hay ngap an tren dien thoai de nut nay khong
              phai doi cho theo chieu cao the (xem probe 11/12/2026).
              (11/12/2026) Vi tri dat tren div boc ngoai: class
              .btn-sheen tren nut tu dat position: relative nen de
              thang len nut se de mat class absolute cua Tailwind,
              khien nut roi ve cuoi luong trong main va bi cat o mep
              duoi — nut ben trong chi giu hieu ung vet sang. */}
          <div className="quick-report-wrap absolute bottom-6 right-6 z-10 max-lg:bottom-[290px]">
            <button
              onClick={openQuick}
              className="btn-cta btn-sheen flex items-center gap-2 rounded-[18px] px-5 py-3 text-sm font-semibold text-white shadow-lg"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                <path d="M12 5v14M5 12h14" />
              </svg>
              Báo nhanh
            </button>
          </div>
        </main>
      </div>

      {quickOpen ? (
        <QuickReport
          visible
          busy={saving}
          onClose={() => setQuickOpen(false)}
          onSubmit={handleSubmit}
          onPickOnMap={() => {
            setQuickOpen(false);
            startReport();
          }}
        />
      ) : null}
      {formOpen ? (
        <ReportForm
          existing={editing}
          busy={saving}
          visible={!picking}
          picked={picked}
          initialAddress={pickedAddress}
          defaultCenter={MAP_CENTER}
          onPickRequest={() => {
            setPicking(true);
          }}
          onClose={() => {
            setEditing(null);
            setFormOpen(false);
            setPicking(false);
            setPicked(null);
            setPickedAddress(null);
          }}
          onSubmit={handleSubmit}
        />
      ) : null}
      {liveToast ? (
        <div role="status" className="toast-glow fixed bottom-4 left-4 z-[60] flex max-w-sm animate-fade-up items-center gap-2.5 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl max-lg:bottom-[168px]">
          {toastMascot ? <DropMascot size={30} /> : null}
          <span>{liveToast}</span>
        </div>
      ) : null}
      {showCosmic ? <div className="map-cosmic-entrance" /> : null}
      <ChatbotPanel
        reports={reports}
        visibleReports={visibleReports}
        loggedIn={!!session}
        open={chatOpen}
        onOpenChange={(v) => (v ? openChat() : setChatOpen(false))}
        onFocusReport={(id) => handleChatFocus(id)}
        onLoadRoute={handleChatRoute}
      />
    </div>
  );
}
