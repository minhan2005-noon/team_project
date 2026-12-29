"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  PICKUP_POINTS,
  SHOP_PRODUCTS,
  cancelShopReservation,
  fetchShopCatalog,
  formatPrice,
  pickupPointById,
  reserveShopProduct,
  type PickupPoint,
  type ShopProduct,
  type ShopReservation,
} from "@/lib/shop";

interface ShopPanelProps {
  loggedIn: boolean;
  onRouteToPickup: (point: PickupPoint) => void;
  onPickupPointsLoaded?: (points: PickupPoint[]) => void;
  onToast?: (msg: string) => void;
}

function formatRemaining(expiresAt: string, nowMs: number): string {
  const diffSec = Math.max(0, Math.floor((new Date(expiresAt).getTime() - nowMs) / 1000));
  const m = String(Math.floor(diffSec / 60)).padStart(2, "0");
  const s = String(diffSec % 60).padStart(2, "0");
  return `${m}:${s}`;
}

export default function ShopPanel({ loggedIn, onRouteToPickup, onPickupPointsLoaded, onToast }: ShopPanelProps) {
  const router = useRouter();
  const [products, setProducts] = useState<ShopProduct[]>(SHOP_PRODUCTS);
  const [pickupPoints, setPickupPoints] = useState<PickupPoint[]>(PICKUP_POINTS);
  const [reservations, setReservations] = useState<ShopReservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [imgBroken, setImgBroken] = useState<Record<string, boolean>>({});
  const [nowMs, setNowMs] = useState(() => Date.now());

  const loadCatalog = useCallback(async () => {
    try {
      setError("");
      const data = await fetchShopCatalog();
      setProducts(data.products);
      setPickupPoints(data.pickupPoints);
      setReservations(data.reservations);
      onPickupPointsLoaded?.(data.pickupPoints);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Chưa tải được dữ liệu giữ hàng.");
    } finally {
      setLoading(false);
    }
  }, [onPickupPointsLoaded]);

  useEffect(() => {
    void loadCatalog();
  }, [loadCatalog]);

  // Live 1s countdown for active 30-minute reservations.
  useEffect(() => {
    const hasActive = reservations.some((r) => r.status === "ACTIVE");
    if (!hasActive) return;
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [reservations]);

  const activeByProduct = new Map<string, ShopReservation>();
  for (const r of reservations) {
    if (r.status === "ACTIVE" && new Date(r.expiresAt).getTime() > nowMs) {
      activeByProduct.set(r.productId, r);
    }
  }

  async function handleReserve(productId: string) {
    if (busyId) return;
    setBusyId(productId);
    setError("");
    try {
      const { reservation } = await reserveShopProduct(productId);
      onToast?.(`Đã giữ hàng 30 phút · Mã nhận: ${reservation.code}`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể giữ hàng lúc này.");
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(reservation: ShopReservation) {
    if (busyId) return;
    setBusyId(reservation.productId);
    setError("");
    try {
      await cancelShopReservation(reservation.id);
      onToast?.(`Đã hủy giữ hàng (${reservation.code}) và hoàn lại tồn kho.`);
      await loadCatalog();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể hủy phiếu giữ hàng.");
    } finally {
      setBusyId(null);
    }
  }

  const activeList = Array.from(activeByProduct.values());

  return (
    <div className="flood-scroll min-h-0 flex-1 overflow-y-auto p-4">
      <div className="flex items-center justify-between">
        <p className="text-sm font-extrabold text-ink">Mua nhanh — đồ đi mưa</p>
        <button
          type="button"
          onClick={() => void loadCatalog()}
          className="rounded-full border border-line px-2.5 py-0.5 text-[11px] font-bold text-muted hover:bg-bg hover:text-ink"
        >
          Làm mới kho
        </button>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-muted">
        Giữ hàng 30 phút. Hết hạn thì hàng tự trả lại kho.
      </p>

      <div className="mt-3 flex gap-2 text-center text-[11px] font-bold">
        <span className="flex-1 rounded-lg border border-line bg-bg px-2 py-2">1. Chọn đồ</span>
        <span className="flex-1 rounded-lg border border-line bg-bg px-2 py-2">2. Giữ 30 phút</span>
        <span className="flex-1 rounded-lg border border-line bg-bg px-2 py-2">3. Đọc mã lấy</span>
      </div>

      {error ? (
        <div role="alert" className="mt-3 rounded-xl border border-red-300 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {error}
        </div>
      ) : null}

      {activeList.length > 0 ? (
        <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="text-xs font-extrabold text-emerald-700">
            Đang giữ {activeList.length} món
          </p>
          <div className="mt-2 space-y-1.5">
            {activeList.map((r) => (
              <div key={r.id} className="flex items-center justify-between gap-2 text-xs">
                <span className="truncate font-semibold text-ink">
                  {r.productName || r.productId} · <strong className="text-sky-700">{r.code}</strong>
                </span>
                <span className="shrink-0 font-mono font-bold text-emerald-700">
                  {formatRemaining(r.expiresAt, nowMs)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {loading ? (
        <p className="mt-4 text-center text-xs text-muted">Đang tải hàng…</p>
      ) : null}

      <div className="mt-4 space-y-3">
        {products.map((p) => {
          const point = pickupPointById(p.pickupPointId, pickupPoints);
          const activeHold = activeByProduct.get(p.id);
          const isBusy = busyId === p.id;
          return (
            <div key={p.id} className="card lift overflow-hidden rounded-2xl border border-line bg-white">
              <div className="relative h-36 w-full bg-bg">
                {imgBroken[p.id] ? (
                  <div className="flex h-full w-full items-center justify-center px-4 text-center text-xs text-muted">
                    Ảnh sản phẩm chưa tải được — xem tại {p.imageSource}
                  </div>
                ) : (
                  <img
                    src={p.imageUrl}
                    alt={p.name}
                    loading="lazy"
                    onError={() => setImgBroken((prev) => ({ ...prev, [p.id]: true }))}
                    className="h-full w-full object-cover"
                  />
                )}
                {p.tag ? (
                  <span className="absolute left-2 top-2 rounded-full bg-ink px-2 py-0.5 text-[11px] font-bold text-white">
                    {p.tag}
                  </span>
                ) : null}
                <span
                  className={
                    "absolute right-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-bold text-white " +
                    (p.stock > 0 ? "bg-emerald-600" : "bg-red-600")
                  }
                >
                  {p.stock > 0 ? `Còn ${p.stock} cái` : "Tạm hết hàng"}
                </span>
              </div>
              <div className="p-3">
                <p className="text-sm font-extrabold text-ink">{p.name}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">{p.desc}</p>
                <p className="mt-2 text-base font-extrabold text-brand">
                  {formatPrice(p.price)}
                  <span className="ml-2 text-[11px] font-semibold text-muted">
                    Giá tham khảo · {p.imageSource}
                  </span>
                </p>
                {point ? (
                  <div className="mt-2 rounded-lg border border-line bg-bg px-2.5 py-2">
                    <p className="text-xs font-bold text-ink">Lấy tại: {point.name}</p>
                    <p className="mt-0.5 text-xs text-muted">{point.address}</p>
                    <p className="mt-0.5 text-xs text-muted">
                      Mở cửa {point.hours} · Lấy ngay, không cần đợi
                    </p>
                  </div>
                ) : null}
                <div className="mt-3 flex gap-2">
                  {activeHold ? (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleCancel(activeHold)}
                      className="flex-1 rounded-full border border-emerald-600 bg-emerald-600 px-3 py-2 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-60"
                    >
                      {isBusy ? "Đang hủy…" : `Hủy giữ (${formatRemaining(activeHold.expiresAt, nowMs)})`}
                    </button>
                  ) : !loggedIn ? (
                    <button
                      type="button"
                      disabled={p.stock < 1}
                      onClick={() => router.push("/login")}
                      style={{ color: "#075985" }}
                      className="flex-1 rounded-full border border-brand bg-brand-light px-3 py-2 text-xs font-bold hover:brightness-110 disabled:opacity-50"
                    >
                      {p.stock < 1 ? "Hết hàng" : "Đăng nhập để giữ hàng"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={isBusy || p.stock < 1}
                      onClick={() => void handleReserve(p.id)}
                      style={{ color: "#075985" }}
                      className="flex-1 rounded-full border border-brand bg-brand-light px-3 py-2 text-xs font-bold hover:brightness-110 disabled:opacity-50"
                    >
                      {isBusy ? "Đang giữ…" : p.stock < 1 ? "Hết hàng" : "Giữ hàng 30 phút"}
                    </button>
                  )}
                  {point ? (
                    <button
                      type="button"
                      onClick={() => onRouteToPickup(point)}
                      className="flex-1 rounded-full bg-brand px-3 py-2 text-xs font-bold text-white hover:brightness-110"
                    >
                      Chỉ đường tới lấy
                    </button>
                  ) : null}
                </div>
                {activeHold ? (
                  <p className="mt-2 text-[11px] font-semibold leading-relaxed text-emerald-700">
                    Mã nhận hàng: <span className="font-mono text-sky-700">{activeHold.code}</span> — Đọc mã tại quầy để nhận ngay.
                  </p>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
