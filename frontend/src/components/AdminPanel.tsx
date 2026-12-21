"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { authClient, signOut } from "@/lib/auth-client";
import { normalizeEmailInput } from "@/lib/auth-email";
import { fetchRainByDistrict, type DistrictRain } from "@/lib/rainForecast";
import { useReports } from "@/lib/useReports";
import DropMascot from "./DropMascot";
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
    <div className="bg-decor ui-v3-admin min-h-dvh font-sans text-ink">
      <header className="ui-v3-admin-head mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 pt-6">
        <span className="ui-v3-admin-mascot"><DropMascot size={48} /></span>
        <div className="min-w-0 flex-1">
          <h1 className="title-gradient text-2xl font-extrabold tracking-tight">Trang quản trị</h1>
          <p className="text-sm text-muted">
            Xin chào, {userName} — theo dõi mưa, điểm ngập và tài khoản.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-full border border-line bg-white/80 px-4 py-2 text-sm font-semibold text-ink shadow-sm transition hover:-translate-y-px hover:bg-white hover:shadow"
        >
          Về bản đồ
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="rounded-full border border-line bg-white/80 px-4 py-2 text-sm font-semibold text-ink shadow-sm transition hover:-translate-y-px hover:bg-white hover:shadow"
        >
          Đăng xuất
        </button>
      </header>

      <main className="ui-v3-admin-main mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
        {/* Ban 3: hang bento dieu hanh — so that tu chinh du lieu trang
            quan tri dang tai (hang doi duyet, bao cao dang ngap, bi tu
            choi, muc nuoc sau nhat). Chi trinh bay. */}
        <div className="ui-v3-admin-bento" role="group" aria-label="Số liệu quản trị">
          {[
            { label: "Chờ duyệt", value: String(pendingReports.length), sub: "báo cáo trong hàng đợi", tone: "tone-orange" },
            { label: "Đang ngập", value: String(activeReports.length), sub: "điểm đã duyệt, đang hiện", tone: "tone-sky" },
            { label: "Bị từ chối", value: String(rejectedReports.length), sub: "xem lại và duyệt lại được", tone: "tone-violet" },
            {
              label: "Sâu nhất",
              value: activeReports.length ? Math.max(...activeReports.map((r) => r.waterLevelCm)) + " cm" : "—",
              sub: "mức nước dân báo",
              tone: "tone-teal",
            },
          ].map((t) => (
            <div key={t.label} className={"ui-v3-bento-tile " + t.tone}>
              <span className="ui-v3-bento-label">{t.label}</span>
              <span className="ui-v3-bento-value">{t.value}</span>
              <span className="ui-v3-bento-sub">{t.sub}</span>
            </div>
          ))}
        </div>
        <section className="card overflow-hidden rounded-2xl border border-line bg-white">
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
                    className="lift flex flex-wrap items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-sm shadow-sm"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold">{displayAddress(r)}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {r.waterLevelCm} cm - {r.authorName}
                        <TimeAgo date={r.createdAt} prefix=" - " />
                      </span>
                      {r.reporterName || r.reporterPhone ? (
                        <span className="mt-0.5 block text-xs text-muted">
                          Người báo: {r.reporterName || "—"}
                          {r.reporterPhone ? ` · SĐT: ${r.reporterPhone}` : ""}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "ACTIVE")}
                      className="rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-500/30 transition hover:-translate-y-px disabled:opacity-60"
                    >
                      Duyệt
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "REJECTED")}
                      className="rounded-lg border border-line px-3 py-1.5 text-xs font-bold text-ink hover:bg-bg disabled:opacity-60"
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
                      <span className="block truncate font-semibold">{displayAddress(r)}</span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {r.waterLevelCm} cm - {r.authorName}
                        <TimeAgo date={r.createdAt} prefix=" - " />
                      </span>
                      {r.reporterName || r.reporterPhone ? (
                        <span className="mt-0.5 block text-xs text-muted">
                          Người báo: {r.reporterName || "—"}
                          {r.reporterPhone ? ` · SĐT: ${r.reporterPhone}` : ""}
                        </span>
                      ) : null}
                      {r.rejectReason ? (
                        <span className="mt-0.5 block text-xs font-medium text-red-600">
                          Lý do: {r.rejectReason}
                        </span>
                      ) : null}
                    </span>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleQueue(r.id, "ACTIVE")}
                      className="rounded-lg bg-gradient-to-r from-emerald-500 to-emerald-600 px-3 py-1.5 text-xs font-bold text-white shadow-md shadow-emerald-500/30 transition hover:-translate-y-px disabled:opacity-60"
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

        <section className="card overflow-hidden rounded-2xl border border-line bg-white">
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

        <section className="card card-accent overflow-hidden rounded-2xl border border-line bg-white">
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
  );
}
