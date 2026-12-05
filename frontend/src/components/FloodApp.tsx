"use client";

import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import Header from "./Header";
import FloodList from "./FloodList";
import DropMascot from "./DropMascot";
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
import { getRoutes, rankRoutes, reverseGeocode, reverseGeocodeDetail, type AreaDetail, type GeoPoint, type RouteResult } from "@/lib/routing";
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
import { displayAddress, drainEstimateLine, severityOf } from "@/lib/flood";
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
  const router = useRouter();
  const { data: session } = useSession();
  /* Quyen admin chi de an/hien giao dien: Better Auth dua role vao phien
     (additionalFields role, input: false); server kiem tra lai truoc moi
     thao tac ghi nen khong the tu nang quyen tu client. */
  const isAdmin = (session?.user as { role?: unknown } | undefined)?.role === "ADMIN";
  const [liveOn, setLiveOn] = useState(true);
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "RESOLVED" | "DISPUTED">("ALL");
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
  const [severityFilter, setSeverityFilter] = useState<"all" | Severity>("all");
  const [query, setQuery] = useState("");
  const [routeFrom, setRouteFrom] = useState<GeoPoint | null>(null);
  const [routeTo, setRouteTo] = useState<GeoPoint | null>(null);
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
  const [activeRouteMode, setActiveRouteMode] = useState<RouteMode>("driving");
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState("");
  const [sidebarTab, setSidebarTab] = useState<"list" | "route" | "shop">("list");
  const [showEateries, setShowEateries] = useState(false);
  const [eateries, setEateries] = useState<Eatery[]>([]);
  const [mapBounds, setMapBounds] = useState<[[number, number], [number, number]] | null>(null);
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
  /* Chuyển trang sang giới thiệu: trang bản đồ thu nhỏ + mờ dần rồi mới
     chuyển; quay lại từ giới thiệu thì bản đồ phóng to dần hiện ra. */
  const [pageLeaving, setPageLeaving] = useState(false);
  const [pageEntering, setPageEntering] = useState(false);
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
  function goToIntro() {
    if (pageLeaving) return;
    setPageLeaving(true);
    try {
      window.sessionStorage.setItem("pageEnter", "zoom-in");
    } catch {
      /* bỏ qua nếu không ghi được sessionStorage */
    }
    window.setTimeout(() => {
      router.push("/gioi-thieu");
    }, 500);
  }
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
    if (!showEateries || !mapBounds) return;
    const t = window.setTimeout(() => {
      void fetchEateries(mapBounds)
        .then(setEateries)
        .catch(() => setEateries([]));
    }, 600);
    return () => window.clearTimeout(t);
  }, [showEateries, mapBounds]);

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
    setRouteTo(point);
    setSidebarTab("route");
    if (routeFrom) void findRoute(routeFrom, point);
  }

  /* Bấm "Chỉ đường tới lấy" ở tab Mua nhanh: đặt điểm lấy đồ làm điểm đến,
     chuyển sang tab Tìm đường; nếu đã có điểm đi thì tìm đường luôn. */
  function handleRouteToPickup(point_: PickupPoint) {
    const point: GeoPoint = { lat: point_.lat, lng: point_.lng, label: point_.name };
    setRouteTo(point);
    setSidebarTab("route");
    if (routeFrom) void findRoute(routeFrom, point);
  }

  function handleChatFocus(id: string) {
    handleSelect(id);
  }

  function handleChatRoute(from: GeoPoint, to: GeoPoint) {
    setRouteFrom(from);
    setRouteTo(to);
    setSidebarTab("route");
    void findRoute(from, to);
  }

  const selected = reports.find((r) => r.id === selectedId) ?? null;
  const selectedSev = selected ? severityOf(selected.waterLevelCm) : null;
  const activeRouteList = routeModes[activeRouteMode];
  const activeRoute = activeRouteList ? activeRouteList[routeModeIdx[activeRouteMode]] ?? null : null;
  const hasRoute = routeModes.driving !== null || routeModes.foot !== null;
  /* Tam ban do dang hien: nut "Theo doi khu vuc nay" dang ky dung tam nay. */
  const mapCenter = useMemo(
    () =>
      mapBounds
        ? { lat: (mapBounds[0][0] + mapBounds[1][0]) / 2, lng: (mapBounds[0][1] + mapBounds[1][1]) / 2 }
        : { lat: MAP_CENTER[0], lng: MAP_CENTER[1] },
    [mapBounds],
  );

  const filtered = useMemo(() => {
    return reports
      .filter((r) => {
        // Hang doi duyet: bao cao cho duyet / bi tu choi khong hien trong
        // danh sach cong khai (ke ca voi quan tri vien — hang doi nam o
        // trang /admin).
        if (r.status === "PENDING" || r.status === "REJECTED") return false;
        if (statusFilter === "DISPUTED") return r.hidden;
        if (r.hidden && !r.isOwner && r.myVerdict === null && !isAdmin) return false;
        return statusFilter === "ALL" ? true : (r.status ?? "ACTIVE") === statusFilter;
      })
      .filter((r) =>
        severityFilter === "all" ? true : severityOf(r.waterLevelCm).key === severityFilter,
      )
      .filter((r) =>
        query.trim() === ""
          ? true
          : r.address.toLowerCase().includes(query.trim().toLowerCase()),
      )
      .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt));
  }, [reports, statusFilter, severityFilter, query]);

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

  /* Số liệu live cho dải thống kê kiểu dashboard: tổng điểm, điểm nặng, mới nhất. */
  const statTotal = visibleReports.length;
  const statSevere = visibleReports.filter((r) => severityOf(r.waterLevelCm).key === "nang").length;
  const statLatest = useMemo(() => {
    if (visibleReports.length === 0) return null;
    let latest = visibleReports[0];
    for (const r of visibleReports) {
      if (+new Date(r.createdAt) > +new Date(latest.createdAt)) latest = r;
    }
    return latest.createdAt;
  }, [visibleReports]);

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
  }

  async function handleFindRoute() {
    if (!routeFrom || !routeTo) return;
    await findRoute(routeFrom, routeTo);
  }

  function handleClearRoute() {
    setRouteOptions({ driving: null, foot: null });
    setRouteModeIdx({ driving: 0, foot: 0 });
    setRouteError("");
  }

  return (
    <div
      className={
        "map-dark map-dark-bg flex h-dvh flex-col font-sans text-ink" +
        (pageLeaving ? " page-leaving" : "") +
        (pageEntering ? " page-entering" : "")
      }
    >
      <Header
        user={session?.user ? { name: session.user.name, email: session.user.email } : null}
        onReport={startReport}
        onIntro={goToIntro}
      />
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <aside className="order-2 flex min-h-0 w-full flex-1 flex-col border-t border-line bg-white lg:order-1 lg:w-[380px] lg:flex-none lg:shrink-0 lg:border-r lg:border-t-0">
          {isAdmin ? (
            <a
              href="/admin"
              className="flex shrink-0 items-center justify-between border-b border-line bg-brand-light px-4 py-2.5 text-sm font-bold text-brand-dark hover:brightness-110"
            >
              <span>Mở trang quản trị</span>
              <span aria-hidden="true">&gt;</span>
            </a>
          ) : null}
          <div className="flex shrink-0 border-b border-line">
            <button
              type="button"
              onClick={() => setSidebarTab("list")}
              className={
                "flex-1 px-1.5 py-3 text-xs font-bold sm:text-sm " +
                (sidebarTab === "list"
                  ? "tab-active -mb-px border-b-2 border-transparent"
                  : "text-muted hover:text-ink")
              }
            >
              Điểm ngập ({filtered.length})
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("route")}
              className={
                "flex-1 px-1.5 py-3 text-xs font-bold sm:text-sm " +
                (sidebarTab === "route"
                  ? "tab-active -mb-px border-b-2 border-transparent"
                  : "text-muted hover:text-ink")
              }
            >
              Tìm đường
              {hasRoute ? <span className="ml-1 inline-block h-2 w-2 rounded-full bg-brand" /> : null}
            </button>
            <button
              type="button"
              onClick={() => setSidebarTab("shop")}
              className={
                "flex-1 px-1.5 py-3 text-xs font-bold sm:text-sm " +
                (sidebarTab === "shop"
                  ? "tab-active -mb-px border-b-2 border-transparent"
                  : "text-muted hover:text-ink")
              }
            >
              Mua nhanh
            </button>
          </div>
          {sidebarTab === "list" ? (
            <div className="flood-scroll min-h-0 flex-1 overflow-y-auto">
              <div className="grid shrink-0 grid-cols-3 gap-2 border-b border-line px-4 py-3">
                <div className="stat-card">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Điểm ngập</p>
                  <p className="stat-num mt-0.5 text-xl font-extrabold">{statTotal}</p>
                </div>
                <div className="stat-card">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Nặng</p>
                  <p className="mt-0.5 text-xl font-extrabold text-red-500">{statSevere}</p>
                </div>
                <div className="stat-card">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-muted">Mới nhất</p>
                  <p className="mt-0.5 truncate text-sm font-bold">
                    {statLatest ? <TimeAgo date={statLatest} /> : "—"}
                  </p>
                </div>
              </div>
              <DigestCard />
              <RainForecast />
              <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-2">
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
              {loadError && <div role="alert" className="border-b border-line px-4 py-2 text-xs text-amber-700">
                {loadError} <button className="font-bold underline" onClick={() => void refresh()}>Thử lại</button>
              </div>}
              <div className="border-b border-line p-4">
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm đường, khu vực…"
              className="input-pretty"
            />
            <div className="mt-2 flex flex-wrap gap-2">
              {FILTERS.map((f) => (
                <button
                  key={f.key}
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
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {([
                { key: "ALL", label: "Mọi trạng thái" },
                { key: "ACTIVE", label: "Đang ngập" },
                { key: "RESOLVED", label: "Đã rút" },
                { key: "DISPUTED", label: "Tranh cãi (bị ẩn)" },
              ] as const).map((st) => (
                <button
                  key={st.key}
                  type="button"
                  onClick={() => setStatusFilter(st.key)}
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    statusFilter === st.key
                      ? "border-sky-300 bg-sky-100 text-sky-700"
                      : "border-line bg-bg text-muted hover:text-ink"
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
            <p className="mt-2 text-xs text-muted">
              {filtered.length} điểm ngập · điểm càng cũ càng mờ
            </p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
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
            </div>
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
            <div className="card card-accent animate-fade-up mx-3 mt-3 border-b border-line p-4">
              {selected.photoUrl ? (
                <img
                  src={selected.photoUrl}
                  alt={displayAddress(selected)}
                  className="mb-3 h-36 w-full rounded-xl object-cover shadow-sm ring-1 ring-line"
                />
              ) : null}
              <div className="flex items-start justify-between gap-2">
                <h2 className="text-base font-bold leading-snug">{displayAddress(selected)}</h2>
                <span className={"shrink-0 " + selectedSev.chip}>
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

              {(lastSync || reports.length > 0) && <FloodList reports={filtered} selectedId={selectedId} onSelect={handleSelect} />}
            </div>
          ) : sidebarTab === "route" ? (
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {(!lastSync || loadError) && <p className="mb-2 text-xs text-amber-700">Dữ liệu ngập chưa đồng bộ. Kiểm tra điều kiện thực tế trước khi đi.</p>}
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
          ) : sidebarTab === "shop" ? (
            <ShopPanel
              loggedIn={!!session}
              onRouteToPickup={handleRouteToPickup}
              onPickupPointsLoaded={setPickupPoints}
              onToast={setLiveToast}
            />
          ) : null}
        </aside>

        <main className="relative isolate order-1 h-[44dvh] min-w-0 shrink-0 overflow-hidden lg:order-2 lg:h-auto lg:flex-1">
          <FloodMap
            reports={filtered.filter((r) => !r.hidden)}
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
          <div className="pointer-events-none absolute inset-0 z-[5] overflow-hidden" aria-hidden="true">
            <span className="map-word bottom-2 left-4 text-[64px] lg:text-[110px]">NGẬP</span>
            <span className="map-ring right-24 top-20 h-20 w-20" />
            <span className="map-ring bottom-24 right-12 h-12 w-12" style={{ animationDelay: "-3s" }} />
            <span className="map-particle left-[15%] top-[20%] h-1.5 w-1.5" style={{ animationDuration: "9s" }} />
            <span className="map-particle left-[30%] top-[65%] h-2 w-2" style={{ animationDuration: "12s", animationDelay: "-4s" }} />
            <span className="map-particle right-[20%] top-[35%] h-1.5 w-1.5" style={{ animationDuration: "10s", animationDelay: "-2s" }} />
            <span className="map-particle right-[35%] bottom-[15%] h-2 w-2" style={{ animationDuration: "13s", animationDelay: "-6s" }} />
          </div>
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
          {/* Báo nhanh: nút cam nổi ngay trên nút báo đầy đủ — một chạm
              là lấy vị trí + gửi, không cần gõ gì. */}
          <button
            onClick={() => setQuickOpen(true)}
            className="btn-cta btn-sheen absolute bottom-[5.5rem] right-6 z-10 rounded-full px-5 py-3 text-sm font-bold shadow-lg"
          >
            Báo nhanh
          </button>
          <button
            onClick={startReport}
            className="btn-cta btn-sheen absolute bottom-6 right-6 z-10 rounded-full px-5 py-3 text-sm font-bold shadow-lg"
          >
            + Báo điểm ngập
          </button>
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
        <div role="status" className="toast-glow fixed bottom-4 left-4 z-[60] flex max-w-sm animate-fade-up items-center gap-2.5 rounded-xl bg-ink px-4 py-3 text-sm font-medium text-white shadow-xl">
          {toastMascot ? <DropMascot size={30} /> : null}
          <span>{liveToast}</span>
        </div>
      ) : null}
      {showCosmic ? <div className="map-cosmic-entrance" /> : null}
      <ChatbotPanel
        reports={reports}
        visibleReports={visibleReports}
        loggedIn={!!session}
        onFocusReport={(id) => handleChatFocus(id)}
        onLoadRoute={handleChatRoute}
      />
    </div>
  );
}
