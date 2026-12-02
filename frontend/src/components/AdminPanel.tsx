"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { authClient, signOut } from "@/lib/auth-client";
import { fetchRainByDistrict, type DistrictRain } from "@/lib/rainForecast";
import { useReports } from "@/lib/useReports";
import DropMascot from "./DropMascot";
import InsightsPanel from "./InsightsPanel";
import RainForecast from "./RainForecast";

/* Bản đồ kẹt xe Vietmap chỉ tải ở trang quản trị, không đưa vào bundle
   của bản đồ công khai. */
const TrafficMap = dynamic(() => import("./TrafficMap"), {
  ssr: false,
  loading: () => <p className="p-4 text-sm text-muted">Đang tải bản đồ kẹt xe…</p>,
});

/* Trang quan tri (chi ADMIN): theo doi mua, vung mua to, vung nuoc nhieu
   (uoc luong), ket xe Vietmap, tong quan + nhat ky, tao tai khoan moi. */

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
  const { reports } = useReports(true, true);
  const [rain, setRain] = useState<DistrictRain[] | null>(null);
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
  const highWaterAreas = useMemo(() => groupWaterByDistrict(reports, rain), [reports, rain]);

  async function handleLogout() {
    await signOut();
    router.replace("/login");
    router.refresh();
  }

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setFormMsg("");
    setFormErr("");
    if (name.trim() === "") {
      setFormErr("Nhập tên hiển thị đã.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) {
      setFormErr("Email chưa đúng định dạng.");
      return;
    }
    if (password.length < 8) {
      setFormErr("Mật khẩu ít nhất 8 ký tự.");
      return;
    }
    setFormBusy(true);
    try {
      const res = await authClient.admin.createUser({
        email: email.trim(),
        name: name.trim(),
        password,
        role,
      });
      if (res.error) {
        const code = res.error.code || "";
        if (res.error.status === 403) setFormErr("Bạn không có quyền tạo tài khoản.");
        else if (code.includes("USER_ALREADY_EXISTS")) setFormErr("Email này đã có tài khoản rồi.");
        else setFormErr("Chưa tạo được tài khoản, kiểm tra lại rồi thử lại.");
        return;
      }
      setFormMsg(
        `Đã tạo tài khoản ${email.trim()} (${role === "ADMIN" ? "quản trị viên" : "thành viên"}).`,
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
    <div className="map-dark map-dark-bg min-h-dvh font-sans text-ink">
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 px-4 pt-6">
        <DropMascot size={48} />
        <div className="min-w-0 flex-1">
          <h1 className="title-gradient text-2xl font-extrabold tracking-tight">Trang quản trị</h1>
          <p className="text-sm text-muted">
            Xin chào, {userName} — theo dõi mưa, điểm ngập và tài khoản.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
        >
          Về bản đồ
        </Link>
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="rounded-full border border-line px-4 py-2 text-sm font-semibold text-ink hover:bg-bg"
        >
          Đăng xuất
        </button>
      </header>

      <main className="mx-auto w-full max-w-5xl space-y-4 px-4 py-6">
        <section className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Mưa 6 giờ tới</h2>
            <p className="text-xs text-muted">Dự báo mưa cho TP.HCM, đối chiếu với báo cáo thật trên bản đồ.</p>
          </div>
          <RainForecast />
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-2xl border border-line bg-white p-4">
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
                    <span className="text-cyan-300">Khả năng mưa {d.maxProbability}%</span>
                    <span className="text-muted">{d.totalMm ?? "—"} mm / 6 giờ</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="rounded-2xl border border-line bg-white p-4">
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
                    <span className="shrink-0 font-bold text-red-400">cao nhất {a.maxCm} cm</span>
                    <span className="shrink-0 text-xs text-muted">{a.count} điểm</span>
                    <span className="shrink-0 text-xs text-muted">mưa {a.rainMm ?? "—"} mm</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Kẹt xe (Vietmap)</h2>
            <p className="text-xs text-muted">Lớp kẹt xe theo thời gian thực cho TP.HCM.</p>
          </div>
          <TrafficMap />
        </section>

        <section className="overflow-hidden rounded-2xl border border-line bg-white">
          <div className="border-b border-line px-4 py-3">
            <h2 className="text-base font-bold">Tổng quan &amp; an toàn</h2>
            <p className="text-xs text-muted">Thống kê điểm ngập, vùng ngập tập trung và nhật ký hoạt động.</p>
          </div>
          <InsightsPanel />
        </section>

        <section className="rounded-2xl border border-line bg-white p-4">
          <h2 className="text-base font-bold">Tạo tài khoản mới</h2>
          <p className="mt-0.5 text-xs text-muted">
            Chỉ quản trị viên tạo được tài khoản. Tài khoản mới đăng nhập ở trang đăng nhập.
          </p>
          <form onSubmit={handleCreateUser} className="mt-3 grid gap-3 sm:grid-cols-2">
            <label className="block text-sm font-semibold">
              Tên hiển thị
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="VD: Minh Ân"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-semibold">
              Email
              <input
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                type="email"
                placeholder="ban@email.com"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-semibold">
              Mật khẩu
              <input
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                type="password"
                placeholder="Ít nhất 8 ký tự"
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal outline-none focus:border-brand"
              />
            </label>
            <label className="block text-sm font-semibold">
              Quyền
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as "ADMIN" | "MEMBER")}
                className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm font-normal outline-none focus:border-brand"
              >
                <option value="MEMBER">Thành viên</option>
                <option value="ADMIN">Quản trị viên</option>
              </select>
            </label>
            {formErr ? (
              <p role="alert" className="text-sm font-medium text-red-400 sm:col-span-2">{formErr}</p>
            ) : null}
            {formMsg ? (
              <p role="status" className="text-sm font-medium text-emerald-300 sm:col-span-2">{formMsg}</p>
            ) : null}
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={formBusy}
                className="btn-neon rounded-xl px-5 py-2.5 text-sm font-bold disabled:opacity-60"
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
