"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useSyncExternalStore, type FormEvent } from "react";
import { authClient, signOut } from "@/lib/auth-client";
import { normalizeEmailInput } from "@/lib/auth-email";
import { fetchRainByDistrict, type DistrictRain } from "@/lib/rainForecast";
import { useReports } from "@/lib/useReports";
import AdminThemeDropToggle from "./AdminThemeDropToggle";
import DropMascot from "./DropMascot";

/* Ban do radar chi tai o trinh duyet (Leaflet can window). */
const AdminRadarMap = dynamic(() => import("./AdminRadarMap"), {
  ssr: false,
  loading: () => <div className="ui-v4-radar-loading">Đang mở bản đồ radar…</div>,
});

/* So dem tang dan kieu Stripe khi so lieu thay doi. Chi trinh bay. */
function CountUp({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / 900);
      setShown(Math.round(value * (1 - Math.pow(1 - t, 3))));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  return <>{shown}{suffix}</>;
}
import InsightsPanel from "./InsightsPanel";
import RainForecast from "./RainForecast";
import TimeAgo from "./TimeAgo";
import { displayAddress } from "@/lib/flood";

/* Trang quan tri (chi ADMIN): theo doi mua, vung mua to, vung nuoc nhieu
   (uoc luong), tong quan + nhat ky, tao tai khoan moi. */

/* Lấy tên quận từ địa chỉ báo cáo. Không rõ quận thì gom vào Khu vực khác. */
function districtOf(address: string): string {
  const names = ["Bình Thạnh", "Tân Bình", "Gò Vấp", "Phú Nhuận", "Thủ Đức", "Bình Tân", "Tân Phú"];
  for (const n of names) {
    if (address.includes(n)) return n;
  }
  const qi = address.indexOf("Quận ");
  if (qi >= 0) {
    const num = address.slice(qi + 5).trim().split(" ")[0].replace(/[^0-9]/g, "");
    if (num !== "") return "Quận " + num;
  }
  return "Khu vực khác";
}

/* Vùng nước nhiều là SỐ ƯỚC LƯỢNG, không phải số đo cảm biến: gom theo
   quận từ chính dữ liệu của app (mức nước dân báo + số điểm) và lượng mưa
   6 giờ tới của quận đó. */
function groupWaterByDistrict(
  reports: { address: string; waterLevelCm: number }[],
  districtRain: DistrictRain[] | null,
) {
  const map = new Map<string, { district: string; maxCm: number; count: number }>();
  for (const r of reports) {
    const district = districtOf(r.address);
    const cur = map.get(district);
    if (cur) {
      cur.maxCm = Math.max(cur.maxCm, r.waterLevelCm);
      cur.count += 1;
    } else {
      map.set(district, { district, maxCm: r.waterLevelCm, count: 1 });
    }
  }
  return [...map.values()]
    .sort((a, b) => b.maxCm - a.maxCm)
    .slice(0, 8)
    .map((a) => ({
      ...a,
      rainMm: districtRain?.find((d) => d.name === a.district)?.totalMm ?? null,
    }));
}

export default function AdminPanel({ userName }: { userName: string }) {
  const router = useRouter();
  const { reports, change, saving } = useReports(true, true);
  const [rain, setRain] = useState<DistrictRain[] | null>(null);
  const [queueMsg, setQueueMsg] = useState("");
  const [queueErr, setQueueErr] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [pdfMsg, setPdfMsg] = useState("");
  const [pdfErr, setPdfErr] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"ADMIN" | "MEMBER">("MEMBER");
  const [formMsg, setFormMsg] = useState("");
  const [formErr, setFormErr] = useState("");
  const [formBusy, setFormBusy] = useState(false);
  /* Ban 4: ghim/the dang noi bat tren ban do radar (chi trinh bay). */
  const [selectedId, setSelectedId] = useState<string | null>(null);
  /* Hien thi sang/toi cua rieng trang quan tri: mac dinh toi nhu hien tai,
     lua chon luu localStorage de tai lai trang van giu. Chi giao dien. */
  const savedTheme = useSyncExternalStore(
    () => () => {},
    () => {
      try {
        return window.localStorage.getItem("admin-theme") === "light" ? "light" : "dark";
      } catch {
        return "dark";
      }
    },
    () => "dark" as const,
  );
  const [themeOverride, setThemeOverride] = useState<"light" | "dark" | null>(null);
  const adminTheme = themeOverride ?? savedTheme;

  function toggleAdminTheme() {
    const next = adminTheme === "dark" ? "light" : "dark";
    setThemeOverride(next);
    try {
      window.localStorage.setItem("admin-theme", next);
    } catch {
      /* Khong luu duoc thi van chuyen hien thi trong phien nay. */
    }
  }

  useEffect(() => {
    let active = true;
    void fetchRainByDistrict(6)
      .then((d) => {
        if (active) setRain(d);
      })
      .catch(() => {
        if (active) setRain(null);
      });
    return () => {
      active = false;
    };
  }, []);

  const heavyRainDistricts = useMemo(
    () => (rain ?? []).filter((d) => (d.maxProbability ?? 0) >= 70),
    [rain],
  );
  /* Hang doi duyet: bao cao moi (an danh hay da dang nhap) deu cho duyet o
     day; duyet thi hien cong khai, tu choi thi an di (van xem lai duoc). */
  const pendingReports = useMemo(
    () =>
      reports
        .filter((r) => r.status === "PENDING")
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [reports],
  );
  /* Bao cao bi tu choi (vd so dien thoai khong hop le): admin xem lai duoc
     ten/sdt/lý do va duyet lai neu can. */
  const rejectedReports = useMemo(
    () =>
      reports
        .filter((r) => r.status === "REJECTED")
        .sort((a, b) => +new Date(b.createdAt) - +new Date(a.createdAt)),
    [reports],
  );
  /* Vung nuoc nhieu chi tinh tu bao cao da duyet, khong dem bao cao cho duyet. */
  const activeReports = useMemo(() => reports.filter((r) => r.status === "ACTIVE"), [reports]);
  const highWaterAreas = useMemo(() => groupWaterByDistrict(activeReports, rain), [activeReports, rain]);
  const resolvedReports = useMemo(() => reports.filter((r) => r.status === "RESOLVED"), [reports]);
  /* Bieu do phan bo muc nuoc tu bao cao that dang hien + cho duyet. */
  const levelBuckets = useMemo(() => {
    const pool = [...activeReports, ...pendingReports];
    const defs = [
      { label: "0–15 cm", test: (cm: number) => cm <= 15 },
      { label: "16–30 cm", test: (cm: number) => cm > 15 && cm <= 30 },
      { label: "31–50 cm", test: (cm: number) => cm > 30 && cm <= 50 },
      { label: "Trên 50 cm", test: (cm: number) => cm > 50 },
    ];
    return defs.map((d) => ({ label: d.label, count: pool.filter((r) => d.test(r.waterLevelCm)).length }));
  }, [activeReports, pendingReports]);
  const levelMax = Math.max(1, ...levelBuckets.map((b) => b.count));
  /* Bieu do kha nang mua theo quan tu du bao san co (6 gio toi). */
  const rainChart = useMemo(
    () => [...(rain ?? [])].sort((a, b) => (b.maxProbability ?? 0) - (a.maxProbability ?? 0)).slice(0, 6),
    [rain],
  );
  const mascotLine =
    pendingReports.length > 0
      ? `Có ${pendingReports.length} báo cáo chờ duyệt nè, mình xem trước nhé!`
      : activeReports.length > 0
        ? `Hàng chờ trống rồi. Đang có ${activeReports.length} điểm ngập trên bản đồ.`
        : "Hàng chờ trống, bản đồ đang yên. Mình canh tiếp nhé!";

  async function handleQueue(id: string, nextStatus: "ACTIVE" | "REJECTED") {
    setQueueMsg("");
    setQueueErr("");
    try {
      await change(`/${id}/resolve`, "PATCH", { status: nextStatus });
      setQueueMsg(nextStatus === "ACTIVE" ? "Đã duyệt báo cáo, điểm ngập đã hiện trên bản đồ." : "Đã từ chối báo cáo, điểm này sẽ không hiện trên bản đồ.");
    } catch (error) {
      setQueueErr(error instanceof Error ? error.message : "Chưa cập nhật được báo cáo.");
    }
  }

  async function handleLogout() {
    await signOut();
    router.replace("/login");
    router.refresh();
  }

  /* Xuất báo cáo tuần ra PDF: chỉ tải file về máy, không gửi đi đâu.
     Tên file lấy từ header của server, có ngày xuất theo giờ Việt Nam. */
  async function handleExportWeeklyPdf() {
    setPdfMsg("");
    setPdfErr("");
    setPdfBusy(true);
    try {
      const res = await fetch("/api/admin/weekly-report");
      if (res.status === 401 || res.status === 403) {
        throw new Error("Bạn không có quyền xuất báo cáo này.");
      }
      if (!res.ok) throw new Error("Chưa xuất được báo cáo, thử lại sau.");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const match = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/);
      const a = document.createElement("a");
      a.href = url;
      a.download = match ? match[1] : "bao-cao-ngap-tuan.pdf";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setPdfMsg("Đã tải báo cáo tuần (PDF) về máy.");
    } catch (error) {
      setPdfErr(error instanceof Error ? error.message : "Chưa xuất được báo cáo.");
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setFormMsg("");
    setFormErr("");
    if (name.trim() === "") {
      setFormErr("Nhập tên hiển thị đã.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(normalizeEmailInput(email))) {
      setFormErr("Email chưa đúng định dạng.");
      return;
    }
    if (password.length < 8) {
      setFormErr("Mật khẩu ít nhất 8 ký tự.");
      return;
    }
    const cleanEmail = normalizeEmailInput(email);
    setFormBusy(true);
    try {
      const res = await authClient.admin.createUser({
        email: cleanEmail,
        name: name.trim(),
        password,
        role,
      });
      if (res.error) {
        const code = res.error.code || "";
        if (res.error.status === 403) setFormErr("Bạn không có quyền tạo tài khoản.");
        else if (code.includes("USER_ALREADY_EXISTS"))
          // "Đã tồn tại" ở đây là đúng sự thật (tài khoản đã có) — không phải
          // lỗi đăng nhập. Người đó dùng trang Quên mật khẩu để đặt lại
          // mật khẩu, không cần tạo lại tài khoản.
          setFormErr(
            "Email này đã có tài khoản rồi. Nếu người này quên mật khẩu, họ dùng trang Quên mật khẩu để đặt lại, không cần tạo lại tài khoản.",
          );
        else setFormErr("Chưa tạo được tài khoản, kiểm tra lại rồi thử lại.");
        return;
      }
      setFormMsg(
        `Đã tạo tài khoản ${cleanEmail} (${role === "ADMIN" ? "quản trị viên" : "thành viên"}).`,
      );
      setName("");
      setEmail("");
      setPassword("");
      setRole("MEMBER");
    } catch {
      setFormErr("Không kết nối được, vui lòng thử lại sau.");
    } finally {
      setFormBusy(false);
    }
  }

  return (
    <div className={`bg-decor ui-v3-admin ui-v4-admin ui-fragma-admin admin-theme-${adminTheme} min-h-dvh font-sans text-ink`}>
      <div className="ui-v4-aurora" aria-hidden="true"><i /><i /><i /></div>
      <div className="ui-v4-shell">
        <aside className="ui-v4-side">
          <div className="ui-v4-side-brand">
            <span className="ui-v4-side-mascot"><DropMascot size={54} variant="wave" /></span>
            <div>
              <h1>Trang quản trị</h1>
              <p>Xin chào, {userName}</p>
            </div>
          </div>
          <nav className="ui-v4-nav ui-fragma-rail" aria-label="Mục quản trị">
            <a href="#tong-quan"><span className="ui-fragma-nav-icon" aria-hidden="true">◎</span><span>Tổng quan</span></a>
            <a href="#cho-duyet"><span className="ui-fragma-nav-icon" aria-hidden="true">▤</span><span>Chờ duyệt</span>{pendingReports.length > 0 ? <b>{pendingReports.length}</b> : null}</a>
            <a href="#diem-ngap"><span className="ui-fragma-nav-icon" aria-hidden="true">⌖</span><span>Điểm ngập</span></a>
            <a href="#tai-khoan"><span className="ui-fragma-nav-icon" aria-hidden="true">◉</span><span>Tài khoản</span></a>
            <a href="#bao-mat"><span className="ui-fragma-nav-icon" aria-hidden="true">⬡</span><span>Bảo mật</span></a>
          </nav>
          <div className="ui-v4-mascot-guide">
            <span className="ui-v4-guide-mascot"><DropMascot size={86} variant="wave" /></span>
            <p key={mascotLine} className="ui-v4-speech">{mascotLine}</p>
          </div>
          <div className="ui-v4-side-actions">
            <Link href="/" className="ui-v4-ghost-btn">Về bản đồ</Link>
            <button type="button" onClick={() => void handleLogout()} className="ui-v4-ghost-btn">
              Đăng xuất
            </button>
          </div>
        </aside>

        <main className="ui-v3-admin-main ui-v4-main">
          <div className="ui-fragma-topbar">
            <div>
              <span className="ui-fragma-kicker">Trung tâm điều phối ngập</span>
              <strong>Quản trị điểm ngập</strong>
            </div>
            <div className="ui-fragma-topbar-actions">
              <AdminThemeDropToggle theme={adminTheme} onToggle={toggleAdminTheme} />
              <span className="ui-fragma-live"><i aria-hidden="true" />Đang trực tiếp · {pendingReports.length} chờ duyệt</span>
            </div>
          </div>
          <section id="tong-quan" className="ui-v4-hero">
            <div className="ui-v4-stats" role="group" aria-label="Số liệu quản trị">
              <div className="ui-v4-stat tone-orange">
                <span>Chờ duyệt</span>
                <strong><CountUp value={pendingReports.length} /></strong>
                <small>báo cáo trong hàng đợi</small>
              </div>
              <div className="ui-v4-stat tone-sky">
                <span>Đang ngập</span>
                <strong><CountUp value={activeReports.length} /></strong>
                <small>điểm đã duyệt, đang hiện</small>
              </div>
              <div className="ui-v4-stat tone-teal">
                <span>Sâu nhất</span>
                <strong>{activeReports.length ? <CountUp value={Math.max(...activeReports.map((r) => r.waterLevelCm))} suffix=" cm" /> : "—"}</strong>
                <small>mức nước dân báo</small>
              </div>
              <div className="ui-v4-stat tone-mint">
                <span>Đã rút</span>
                <strong><CountUp value={resolvedReports.length} /></strong>
                <small>điểm đã rút nước</small>
              </div>
            </div>

            <div className="ui-v4-stage">
              <section id="diem-ngap" className="ui-v4-map-card" aria-label="Bản đồ radar điểm ngập">
                <div className="ui-v4-card-head">
                  <div>
                    <h2>Bản đồ radar điểm ngập</h2>
                    <p>Ghim cam là chờ duyệt, ghim xanh là đang ngập. Bấm ghim để làm nổi bật thẻ.</p>
                  </div>
                  <span className="ui-v4-live"><i />Trực tiếp</span>
                </div>
                <AdminRadarMap reports={reports} selectedId={selectedId} onSelect={setSelectedId} />
              </section>

              <div className="ui-v4-charts">
                <section className="ui-v4-chart-card" aria-label="Phân bố mức nước">
                  <div className="ui-v4-card-head">
                    <div>
                      <h2>Mức nước đang báo</h2>
                      <p>Điểm đang ngập + chờ duyệt, theo độ sâu</p>
                    </div>
                  </div>
                  <div className="ui-v4-bars">
                    {levelBuckets.map((b) => (
                      <div key={b.label} className="ui-v4-bar-row">
                        <span>{b.label}</span>
                        <div className="ui-v4-bar-track">
                          <i style={{ width: `${Math.round((b.count / levelMax) * 100)}%` }} />
                        </div>
                        <b>{b.count} điểm</b>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="ui-v4-chart-card" aria-label="Khả năng mưa theo quận">
                  <div className="ui-v4-card-head">
                    <div>
                      <h2>Khả năng mưa 6 giờ tới</h2>
                      <p>Quận mưa khả năng cao nhất, dự báo sẵn có</p>
                    </div>
                  </div>
                  {!rain ? (
                    <p className="ui-v4-chart-empty">Đang tải dự báo mưa…</p>
                  ) : rainChart.length === 0 ? (
                    <p className="ui-v4-chart-empty">Chưa có dữ liệu dự báo mưa.</p>
                  ) : (
                    <div className="ui-v4-bars">
                      {rainChart.map((d) => (
                        <div key={d.name} className="ui-v4-bar-row">
                          <span>{d.name}</span>
                          <div className="ui-v4-bar-track is-rain">
                            <i style={{ width: `${Math.min(100, d.maxProbability ?? 0)}%` }} />
                          </div>
                          <b>{d.maxProbability ?? "—"}%</b>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              </div>
            </div>
          </section>

        <section id="cho-duyet" className="card overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Báo cáo đang chờ duyệt ({pendingReports.length})</h2>
            <p className="text-xs text-muted">Báo cáo mới gửi về sẽ chờ ở đây. Duyệt thì điểm ngập hiện lên bản đồ cho mọi người xem; từ chối thì điểm đó không hiện.</p>
          </div>
          <div className="p-4">
            {queueErr ? (
              <p role="alert" className="mb-3 text-sm font-medium text-red-600">{queueErr}</p>
            ) : null}
            {queueMsg ? (
              <p role="status" className="mb-3 text-sm font-medium text-emerald-700">{queueMsg}</p>
            ) : null}
            {pendingReports.length === 0 ? (
              <p className="text-sm text-muted">Không có báo cáo nào đang chờ duyệt.</p>
            ) : (
              <ul className="space-y-2">
                {pendingReports.map((r) => (
                  <li
                    key={r.id}
                    onClick={() => setSelectedId(r.id)}
                    className={"lift ui-v4-queue-card ui-fragma-dispatch flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-sm" + (selectedId === r.id ? " is-selected" : "")}
                  >
                    <span className="ui-fragma-pending-dot" aria-hidden="true" />
                    {r.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.photoUrl} alt="" className="ui-v4-queue-photo" />
                    ) : (
                      <span className="ui-v4-queue-depth">{r.waterLevelCm}<small>cm</small></span>
                    )}
                    <span className="min-w-0 flex-1">
                      <span className="ui-admin-copyable block truncate font-semibold">{displayAddress(r)}</span>
                      <span className="ui-admin-copyable mt-0.5 block text-xs text-muted">
                        {r.waterLevelCm} cm - {r.authorName}
                        <TimeAgo date={r.createdAt} prefix=" - " />
                      </span>
                      {r.reporterName || r.reporterPhone ? (
                        <span className="ui-admin-copyable mt-0.5 block text-xs text-muted">
                          Người báo: {r.reporterName || "—"}
                          {r.reporterPhone ? ` · SĐT: ${r.reporterPhone}` : ""}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "ACTIVE")}
                      className="ui-fragma-approve rounded-full px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      Duyệt
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "REJECTED")}
                      className="ui-fragma-reject rounded-full px-4 py-2 text-xs font-bold disabled:opacity-60"
                    >
                      Từ chối
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Bị từ chối ({rejectedReports.length})</h2>
            <p className="text-xs text-muted">Báo cáo bị từ chối (thường vì số điện thoại không hợp lệ). Quản trị viên xem lại được tên, số điện thoại và lý do, và duyệt lại nếu cần.</p>
          </div>
          <div className="p-4">
            {rejectedReports.length === 0 ? (
              <p className="text-sm text-muted">Không có báo cáo nào bị từ chối.</p>
            ) : (
              <ul className="space-y-2">
                {rejectedReports.map((r) => (
                  <li
                    key={r.id}
                    className="lift flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-sm"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="ui-admin-copyable block truncate font-semibold">{displayAddress(r)}</span>
                      <span className="ui-admin-copyable mt-0.5 block text-xs text-muted">
                        {r.waterLevelCm} cm - {r.authorName}
                        <TimeAgo date={r.createdAt} prefix=" - " />
                      </span>
                      {r.reporterName || r.reporterPhone ? (
                        <span className="ui-admin-copyable mt-0.5 block text-xs text-muted">
                          Người báo: {r.reporterName || "—"}
                          {r.reporterPhone ? ` · SĐT: ${r.reporterPhone}` : ""}
                        </span>
                      ) : null}
                      {r.rejectReason ? (
                        <span className="ui-admin-copyable mt-0.5 block text-xs font-medium text-red-600">
                          Lý do: {r.rejectReason}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "ACTIVE")}
                      className="ui-fragma-approve rounded-full px-4 py-2 text-xs font-bold text-white disabled:opacity-60"
                    >
                      Duyệt lại
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>

        <section className="card overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Mưa 6 giờ tới</h2>
            <p className="text-xs text-muted">Dự báo mưa cho TP.HCM, đối chiếu với báo cáo thật trên bản đồ.</p>
          </div>
          <RainForecast />
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="card rounded-2xl border border-line bg-white p-4">
            <h2 className="text-base font-bold">Vùng mưa to</h2>
            <p className="mt-0.5 text-xs text-muted">Quận nào khả năng mưa từ 70% trở lên trong 6 giờ tới.</p>
            {!rain ? (
              <p className="mt-3 text-sm text-muted">Đang tải dự báo mưa…</p>
            ) : heavyRainDistricts.length === 0 ? (
              <p className="mt-3 text-sm text-muted">6 giờ tới không có quận nào mưa to.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {heavyRainDistricts.map((d) => (
                  <li
                    key={d.name}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                  >
                    <span className="font-bold">{d.name}</span>
                    <span className="text-sky-700">Khả năng mưa {d.maxProbability}%</span>
                    <span className="text-muted">{d.totalMm ?? "—"} mm / 6 giờ</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="card rounded-2xl border border-line bg-white p-4">
            <h2 className="text-base font-bold">Vùng nước nhiều (ước lượng)</h2>
            <p className="mt-0.5 text-xs text-muted">Ước lượng từ báo cáo + mưa — không phải số đo cảm biến. Gom theo quận: mức nước cao nhất dân báo, số điểm, mưa 6 giờ tới.</p>
            {highWaterAreas.length === 0 ? (
              <p className="mt-3 text-sm text-muted">Chưa có báo cáo nào.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {highWaterAreas.map((a) => (
                  <li
                    key={a.district}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate font-semibold">{a.district}</span>
                    <span className="shrink-0 font-bold text-red-600">cao nhất {a.maxCm} cm</span>
                    <span className="shrink-0 text-xs text-muted">{a.count} điểm</span>
                    <span className="shrink-0 text-xs text-muted">mưa {a.rainMm ?? "—"} mm</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section id="bao-mat" className="card overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Tổng quan &amp; an toàn</h2>
            <p className="text-xs text-muted">Thống kê điểm ngập, vùng ngập tập trung và nhật ký hoạt động.</p>
          </div>
          <InsightsPanel />
        </section>

        <section className="card overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Báo cáo tuần (PDF)</h2>
            <p className="text-xs text-muted">Tổng hợp 7 ngày qua: tổng số báo cáo, phường ngập nhiều nhất, đường và điểm ngập sâu nhất. Chỉ tải file về máy, không gửi đi đâu.</p>
          </div>
          <div className="p-4">
            {pdfErr ? (
              <p role="alert" className="mb-3 text-sm font-medium text-red-600">{pdfErr}</p>
            ) : null}
            {pdfMsg ? (
              <p role="status" className="mb-3 text-sm font-medium text-emerald-700">{pdfMsg}</p>
            ) : null}
            <button
              type="button"
              disabled={pdfBusy}
              onClick={() => void handleExportWeeklyPdf()}
              className="btn-neon btn-sheen rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60"
            >
              {pdfBusy ? "Đang xuất…" : "Xuất báo cáo tuần (PDF)"}
            </button>
          </div>
        </section>

        <section id="tai-khoan" className="card card-accent overflow-hidden rounded-2xl border border-line bg-white">
          <div className="section-head-grad border-b border-line px-4 py-3">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-sky-400 to-sky-600 text-white shadow-md shadow-sky-500/30">
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <path d="M19 8v6" />
                  <path d="M22 11h-6" />
                </svg>
              </span>
              <div>
                <h2 className="text-base font-bold">Tạo tài khoản mới</h2>
                <p className="text-xs text-muted">
                  Chỉ quản trị viên tạo được tài khoản. Tài khoản mới đăng nhập ở trang đăng nhập.
                </p>
              </div>
            </div>
          </div>
          <form onSubmit={handleCreateUser} className="grid gap-3 p-4 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Tên hiển thị
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Minh Ân"
                className="input-pretty mt-1 font-normal"
              />
            </label>
            <label className="block text-sm font-semibold">
              Email
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                placeholder="ban@email.com"
                className="input-pretty mt-1 font-normal"
              />
            </label>
            <label className="block text-sm font-semibold">
              Mật khẩu
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder="Ít nhất 8 ký tự"
                className="input-pretty mt-1 font-normal"
              />
            </label>
            <label className="block text-sm font-semibold">
              Quyền
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "ADMIN" | "MEMBER")}
                className="input-pretty mt-1 font-normal"
              >
                <option value="MEMBER">Thành viên</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
            </label>
            {formErr ? (
              <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-medium text-red-700 sm:col-span-2">{formErr}</p>
            ) : null}
            {formMsg ? (
              <p role="status" className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-700 sm:col-span-2">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                  <circle cx="12" cy="12" r="9" />
                  <path d="M8.5 12.5l2.5 2.5 4.5-5" />
                </svg>
                {formMsg}
              </p>
            ) : null}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={formBusy}
                className="btn-neon btn-sheen rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60"
              >
                {formBusy ? "Đang tạo…" : "Tạo tài khoản"}
              </button>
            </div>
          </form>
        </section>
        </main>
      </div>
    </div>
  );
}
