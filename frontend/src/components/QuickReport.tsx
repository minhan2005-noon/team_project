"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import type { ReportInput } from "@/lib/reports";
import { compressImageFile, imageExceedsLimit, shouldCompressImage } from "@/lib/image";
import { reverseGeocode } from "@/lib/routing";

interface QuickReportProps {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (data: ReportInput) => Promise<void>;
  onPickOnMap: () => void;
}

/* Mức nước mặc định khi báo nhanh; 3 mức nhanh giống form đầy đủ. */
export const QUICK_REPORT_DEFAULT_LEVEL_CM = 15;
const QUICK_LEVEL_PRESETS = [
  { cm: 10, label: "Mắt cá chân (~10 cm)" },
  { cm: 25, label: "Đầu gối (~25 cm)" },
  { cm: 45, label: "Thắt lưng (~45 cm)" },
];

/* Báo nhanh — cho người đang đi đường, mưa, tay ướt: một chạm là gửi.
   Mở lên là tự lấy vị trí (GPS trình duyệt), địa chỉ tự điền từ tọa độ
   (reverse geocode; nếu không lấy được tên đường thì gửi kèm tọa độ),
   mức nước mặc định 15 cm, ảnh không bắt buộc, không hỏi tên/số điện
   thoại (báo ẩn danh). Form đầy đủ giữ nguyên cho ai muốn ghi chi tiết. */
export default function QuickReport({ visible, busy, onClose, onSubmit, onPickOnMap }: QuickReportProps) {
  const [phase, setPhase] = useState<"locating" | "ready" | "error">("locating");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [level, setLevel] = useState(QUICK_REPORT_DEFAULT_LEVEL_CM);
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!file) { setFilePreview(""); return; }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  /* Mỗi lần mở là lấy lại vị trí mới, không dùng vị trí cũ. */
  useEffect(() => {
    if (!visible) return;
    setPhase("locating");
    setError("");
    setCoords(null);
    setAddress(null);
    setLevel(QUICK_REPORT_DEFAULT_LEVEL_CM);
    setFile(null);
    setSending(false);
    if (!("geolocation" in navigator)) {
      setError("Trình duyệt này không lấy được vị trí. Bạn có thể chọn điểm trên bản đồ.");
      setPhase("error");
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setCoords({ lat, lng });
        setPhase("ready");
        /* reverseGeocode không bao giờ trả rỗng: lỗi thì trả lại chuỗi tọa độ. */
        void reverseGeocode(lat, lng).then((name) => setAddress(name));
      },
      () => {
        setError("Không lấy được vị trí của bạn. Kiểm tra quyền vị trí rồi thử lại, hoặc chọn điểm trên bản đồ.");
        setPhase("error");
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    );
  }, [visible]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!coords || sending || busy) return;
    setError("");
    setSending(true);
    try {
      let photo: Pick<ReportInput, "photoUrl" | "photoData"> = {};
      if (file) {
        /* Ảnh chụp bằng điện thoại thường 3–10 MB, server chỉ nhận tối đa
           2 MB: nén trước khi gửi (cạnh dài tối đa 1920px, JPEG 0.82),
           giống form đầy đủ. */
        let toSend = file;
        if (shouldCompressImage(file)) {
          setCompressing(true);
          try {
            toSend = await compressImageFile(file);
          } finally {
            setCompressing(false);
          }
        }
        if (imageExceedsLimit(toSend.size)) {
          setError("Ảnh vẫn quá lớn sau khi nén (tối đa 2 MB). Thử chụp ảnh khác hoặc chọn ảnh nhỏ hơn.");
          return;
        }
        const photoData = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("Không thể đọc tệp ảnh."));
          reader.readAsDataURL(toSend);
        });
        photo = { photoData };
      }
      /* Địa chỉ có thể rỗng nếu reverse geocode chưa kịp về: server vẫn
         nhận (chỉ cần tọa độ), giao diện sẽ hiện tọa độ thay tên đường. */
      await onSubmit({
        address: (address ?? "").trim(),
        waterLevelCm: level,
        latitude: coords.lat,
        longitude: coords.lng,
        ...photo,
      });
      onClose();
    } catch {
      setError("Chưa gửi được. Kiểm tra mạng rồi thử lại.");
    } finally {
      setSending(false);
    }
  }

  if (!visible) return null;
  return (
    <div className="modal-backdrop fixed inset-0 flex items-end justify-center p-4 sm:items-center">
      <form
        onSubmit={submit}
        aria-label="Báo nhanh điểm ngập"
        aria-busy={busy || sending}
        className="modal-dialog modal-pop card max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 shadow-pop"
      >
        <div className="modal-band" aria-hidden="true" />
        <div className="flex items-start justify-between pt-4">
          <div>
            <h2 className="text-lg font-bold">Báo nhanh</h2>
            <p className="text-sm text-muted">Đang đi đường, thấy ngập là báo ngay — không cần gõ gì.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy || sending}
            className="rounded-full px-2 py-1 text-lg text-muted hover:bg-bg"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        {phase === "locating" ? (
          <p className="mt-4 rounded-lg border border-line bg-bg px-3 py-3 text-sm text-muted">
            Đang lấy vị trí của bạn…
          </p>
        ) : phase === "error" ? (
          <div className="mt-4">
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-3 text-sm text-red-700">{error}</p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                onClick={onPickOnMap}
                className="flex-1 rounded-lg bg-brand px-3 py-3 text-sm font-bold text-white hover:bg-brand-dark"
              >
                Chọn trên bản đồ
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 rounded-lg border border-line bg-white px-3 py-3 text-sm font-bold text-ink hover:bg-bg"
              >
                Để sau
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-4 rounded-lg border border-line bg-bg px-3 py-2 text-sm text-muted">
              Vị trí: {address ?? `${coords?.lat.toFixed(5)}, ${coords?.lng.toFixed(5)}`}
            </p>

            <label className="mt-4 block text-sm font-semibold">
              Mức nước ước lượng: {level} cm
            </label>
            <div className="mt-1 flex flex-wrap gap-2">
              {QUICK_LEVEL_PRESETS.map((p) => (
                <button
                  key={p.cm}
                  type="button"
                  onClick={() => setLevel(p.cm)}
                  className={`level-preset rounded-full border px-3 py-1 text-xs font-medium ${
                    level === p.cm
                      ? "border-brand bg-brand text-white"
                      : "border-line bg-white text-ink hover:bg-bg"
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>

            <label className="mt-4 block text-sm font-semibold">Ảnh hiện trường (không bắt buộc)</label>
            <div className="mt-1 flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={busy || sending}
                className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white hover:bg-brand-dark"
              >
                {file ? "Chụp/chọn ảnh khác" : "Chụp ảnh"}
              </button>
              <span className="text-xs text-muted">
                {file ? file.name : "Không có ảnh vẫn gửi được."}
              </span>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/*"
              capture="environment"
              className="hidden"
              onChange={(e) => {
                const next = e.target.files?.[0];
                if (!next) return;
                if (!["image/jpeg", "image/png", "image/webp"].includes(next.type)) {
                  setError("Chỉ nhận ảnh JPEG, PNG hoặc WebP.");
                  return;
                }
                setError("");
                setFile(next);
              }}
            />
            {file && filePreview ? (
              <img src={filePreview} alt="Ảnh vừa chụp" className="mt-2 h-36 w-full rounded-xl object-cover shadow-sm ring-1 ring-line" />
            ) : null}
            {compressing ? <p className="mt-2 text-xs text-muted">Đang nén ảnh, chờ một chút…</p> : null}

            {error ? <p className="mt-3 text-sm font-medium text-red-600">{error}</p> : null}

            <button
              type="submit"
              disabled={busy || sending || compressing}
              className="btn-cta btn-sheen mt-5 w-full rounded-full px-5 py-3 text-base font-bold shadow-lg disabled:opacity-60"
            >
              {sending || busy ? "Đang gửi…" : "Gửi ngay"}
            </button>
            <p className="mt-2 text-center text-xs text-muted">
              Báo cáo ẩn danh, quản trị viên duyệt rồi mới hiện lên bản đồ.
            </p>
          </>
        )}
      </form>
    </div>
  );
}
