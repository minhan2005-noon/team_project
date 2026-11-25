"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

interface ReportFormProps {
  picked: { lat: number; lng: number } | null;
  initialAddress: string | null;
  defaultCenter: [number, number];
  onPickRequest: () => void;
  onClose: () => void;
  onSubmit: (data: {
    address: string;
    waterLevelCm: number;
    photoUrl: string;
    description: string;
    latitude: number;
    longitude: number;
  }) => void;
}

const LEVEL_PRESETS = [
  { cm: 10, label: "Mắt cá chân (~10 cm)" },
  { cm: 25, label: "Đầu gối (~25 cm)" },
  { cm: 45, label: "Thắt lưng (~45 cm)" },
];

export default function ReportForm({
  picked,
  initialAddress,
  defaultCenter,
  onPickRequest,
  onClose,
  onSubmit,
}: ReportFormProps) {
  const [address, setAddress] = useState("");
  const [level, setLevel] = useState(15);
  const [photoUrl, setPhotoUrl] = useState("");
  const [description, setDescription] = useState("");
  const [lat, setLat] = useState(defaultCenter[0]);
  const [lng, setLng] = useState(defaultCenter[1]);
  const [error, setError] = useState("");
  /* Nguoi dung da tu go dia chi thi dia chi tu dong dien khong ghi de len. */
  const userEditedAddressRef = useRef(false);

  useEffect(() => {
    if (picked) {
      setLat(picked.lat);
      setLng(picked.lng);
    }
  }, [picked]);

  /* Dia chi lay tu toa do vua bam (reverse geocode) ve sau vai tram ms: tu
     dien vao o dia chi neu nguoi dung chua go gi. */
  useEffect(() => {
    if (initialAddress && !userEditedAddressRef.current) setAddress(initialAddress);
  }, [initialAddress]);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!picked) {
      setError("Chọn vị trí trên bản đồ trước đã — bấm nút Chọn trên bản đồ rồi bấm vào điểm ngập.");
      return;
    }
    if (address.trim() === "") {
      setError("Nhập tên đường / địa điểm bị ngập.");
      return;
    }
    onSubmit({
      address: address.trim(),
      waterLevelCm: level,
      photoUrl: photoUrl.trim(),
      description: description.trim(),
      latitude: lat,
      longitude: lng,
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center">
      <form
        onSubmit={submit}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl"
      >
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-bold">Báo điểm ngập</h2>
            <p className="text-sm text-muted">Người đi đường báo để người khác biết mà tránh.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg text-muted hover:bg-bg"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <label className="mt-4 block text-sm font-semibold">Tên đường / địa điểm *</label>
        <input
          value={address}
          onChange={(e) => {
            userEditedAddressRef.current = true;
            setAddress(e.target.value);
          }}
          placeholder={picked ? "Đang lấy tên đường..." : "VD: Hậu Giang, gần chợ Bình Tây"}
          className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
        />

        <label className="mt-4 block text-sm font-semibold">Vị trí trên bản đồ</label>
        <div className="mt-1 flex items-center gap-2">
          <span className="flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
            {lat.toFixed(5)}, {lng.toFixed(5)}{" "}
            {picked ? "(đã chọn trên bản đồ)" : "(mặc định giữa Việt Nam)"}
          </span>
          <button
            type="button"
            onClick={onPickRequest}
            className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white hover:bg-brand-dark"
          >
            Chọn trên bản đồ
          </button>
        </div>

        <label className="mt-4 block text-sm font-semibold">
          Mức nước ước lượng: {level} cm
        </label>
        <input
          type="range"
          min={0}
          max={80}
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          className="mt-1 w-full accent-brand"
        />
        <div className="mt-1 flex flex-wrap gap-2">
          {LEVEL_PRESETS.map((p) => (
            <button
              key={p.cm}
              type="button"
              onClick={() => setLevel(p.cm)}
              className={`rounded-full border px-3 py-1 text-xs font-medium ${
                level === p.cm
                  ? "border-brand bg-brand-light text-brand-dark"
                  : "border-line bg-white text-ink"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <label className="mt-4 block text-sm font-semibold">Ảnh (dán link ảnh)</label>
        <input
          value={photoUrl}
          onChange={(e) => setPhotoUrl(e.target.value)}
          placeholder="https://… (để trống nếu không có ảnh)"
          className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
        />
        {photoUrl ? (
          <img src={photoUrl} alt="Ảnh xem trước" className="mt-2 h-32 w-full rounded-xl object-cover" />
        ) : null}

        <label className="mt-4 block text-sm font-semibold">Mô tả thêm</label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="VD: Ngập nửa bánh xe, xe máy chết máy nhiều."
          className="mt-1 w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm outline-none focus:border-brand"
        />

        {error ? <p className="mt-3 text-sm font-medium text-danger">{error}</p> : null}

        <button
          type="submit"
          className="btn-neon mt-5 w-full rounded-xl py-3 text-sm font-bold"
        >
          Gửi báo cáo
        </button>
        <p className="mt-2 text-center text-xs text-muted">
          Bản giao diện: báo cáo sẽ hiện ngay lên bản đồ và danh sách. Khi backend xong, nút này sẽ gọi
          API thật.
        </p>
      </form>
    </div>
  );
}
