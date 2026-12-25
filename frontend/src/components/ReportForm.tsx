"use client";

import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";

import type { ReportInput, StoredReport } from "@/lib/reports";
import { isValidVietnamesePhone } from "@/lib/phone";
import { parseWaterLevelCm } from "@/lib/voice";
import VoiceReportButton from "./VoiceReportButton";
import { compressImageFile, imageExceedsLimit, shouldCompressImage } from "@/lib/image";

interface ReportFormProps {
  existing: StoredReport | null;
  busy: boolean;
  visible: boolean;
  picked: { lat: number; lng: number } | null;
  initialAddress: string | null;
  defaultCenter: [number, number];
  onPickRequest: () => void;
  onClose: () => void;
  onSubmit: (data: ReportInput) => Promise<void>;
}

const LEVEL_PRESETS = [
  { cm: 10, label: "Mắt cá chân (~10 cm)" },
  { cm: 25, label: "Đầu gối (~25 cm)" },
  { cm: 45, label: "Thắt lưng (~45 cm)" },
];

export default function ReportForm({
  existing, busy, visible,
  picked,
  initialAddress,
  defaultCenter,
  onPickRequest,
  onClose,
  onSubmit,
}: ReportFormProps) {
  const [address, setAddress] = useState(existing?.address ?? "");
  const [level, setLevel] = useState(existing?.waterLevelCm ?? 15);
  const [photoUrl, setPhotoUrl] = useState(existing?.photoUrl?.startsWith("/") ? "" : (existing?.photoUrl ?? ""));
  const [file, setFile] = useState<File | null>(null);
  const [filePreview, setFilePreview] = useState("");
  const [photoChanged, setPhotoChanged] = useState(false);
  const [reading, setReading] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!file) { setFilePreview(""); return; }
    const url = URL.createObjectURL(file);
    setFilePreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  const photoPreview = file ? filePreview : photoChanged ? photoUrl : existing?.photoUrl;
  const [description, setDescription] = useState(existing?.description ?? "");
  const [reporterName, setReporterName] = useState(existing?.reporterName ?? "");
  const [reporterPhone, setReporterPhone] = useState(existing?.reporterPhone ?? "");
  const [phoneTouched, setPhoneTouched] = useState(false);
  const [error, setError] = useState("");
  const [voiceStatus, setVoiceStatus] = useState("");

  /* Giọng nói: câu nói được chép thành chữ, số cm (nếu có) điền vào mức nước,
     toàn bộ câu nói thêm vào mô tả để người gửi xem lại trước khi gửi. */
  function handleVoiceTranscript(text: string) {
    const cm = parseWaterLevelCm(text);
    if (cm !== null) setLevel(Math.min(cm, Math.max(80, existing?.waterLevelCm ?? 0)));
    setDescription((prev) => (prev.trim() ? `${prev.trim()} ${text}` : text));
    setVoiceStatus(
      cm !== null
        ? `Đã nghe được, mức nước điền sẵn ${cm} cm — xem lại rồi bấm Gửi báo cáo.`
        : "Đã nghe được, câu nói đã thêm vào mô tả — xem lại rồi bấm Gửi báo cáo.",
    );
  }
  /* Số điện thoại chỉ kiểm tra để nhắc người gửi, không chặn gửi: số sai
     thì server tự từ chối và báo rõ lý do sau khi gửi. */
  const phoneInvalid = phoneTouched && reporterPhone.trim() !== "" && !isValidVietnamesePhone(reporterPhone);
  /* Nguoi dung da tu go dia chi thi dia chi tu dong dien khong ghi de len. */
  const userEditedAddressRef = useRef(false);

  /* Dia chi lay tu toa do vua bam (reverse geocode) ve sau vai tram ms: tu
     dien vao o dia chi neu nguoi dung chua go gi. */
  useEffect(() => {
    if (initialAddress && !userEditedAddressRef.current) setAddress(initialAddress);
  }, [initialAddress]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!picked) {
      setError("Chọn vị trí trên bản đồ trước đã — bấm nút Chọn trên bản đồ rồi bấm vào điểm ngập.");
      return;
    }
    if (address.trim() === "") {
      setError("Nhập tên đường / địa điểm bị ngập.");
      return;
    }
    setError("");
    setReading(true);
    try {
      let photo: Pick<ReportInput, "photoUrl" | "photoData"> = {};
      if (file) {
        /* Ảnh chụp bằng điện thoại thường 3–10 MB, server chỉ nhận tối đa
           2 MB: nén trước khi gửi (cạnh dài tối đa 1920px, JPEG 0.82).
           Nén xong vẫn trên 2 MB thì dừng lại và báo rõ cho người gửi. */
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
      } else if (photoChanged) {
        photo = { photoUrl: photoUrl.trim() };
      }
      await onSubmit({
        address: address.trim(),
        waterLevelCm: level,
        ...photo,
        description: description.trim(),
        latitude: picked.lat,
        longitude: picked.lng,
        ...(reporterName.trim() ? { reporterName: reporterName.trim() } : {}),
        ...(reporterPhone.trim() ? { reporterPhone: reporterPhone.trim() } : {}),
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Chưa lưu được báo cáo.");
    } finally {
      setReading(false);
    }
  }

  if (!visible) return null;
  return (
    <div className="modal-backdrop fixed inset-0 flex items-end justify-center p-4 sm:items-center">
      <form
        onSubmit={submit}
        aria-label={existing ? "Sửa báo cáo" : "Báo điểm ngập"}
        aria-busy={busy}
        className="modal-dialog modal-pop card max-h-[90vh] w-full max-w-lg overflow-y-auto p-6 shadow-pop"
      >
        <div className="modal-band" aria-hidden="true" />
        <div className="flex items-start justify-between pt-4">
          <div>
            <h2 className="text-lg font-bold">{existing ? "Sửa báo cáo" : "Báo điểm ngập"}</h2>
            <p className="text-sm text-muted">Người đi đường báo để người khác biết mà tránh.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy || reading}
            className="rounded-full px-2 py-1 text-lg text-muted hover:bg-bg"
            aria-label="Đóng"
          >
            ✕
          </button>
        </div>

        <VoiceReportButton disabled={busy || reading} onTranscript={handleVoiceTranscript} />
        {voiceStatus ? (
          <p className="mt-1 text-xs font-medium text-brand-dark" role="status">
            {voiceStatus}
          </p>
        ) : null}

        <label htmlFor="report-address" className="mt-4 block text-sm font-semibold">Tên đường / địa điểm *</label>
        <input
          id="report-address"
          value={address}
          onChange={(e) => {
            userEditedAddressRef.current = true;
            setAddress(e.target.value);
          }}
          placeholder={picked ? "Đang lấy tên đường..." : "VD: Hậu Giang, gần chợ Bình Tây"}
          className="input-pretty mt-1"
        />

        <label className="mt-4 block text-sm font-semibold">Vị trí trên bản đồ</label>
        <div className="mt-1 flex items-center gap-2">
          <span className="flex-1 rounded-lg border border-line bg-bg px-3 py-2 text-xs text-muted">
            {(picked?.lat ?? defaultCenter[0]).toFixed(5)}, {(picked?.lng ?? defaultCenter[1]).toFixed(5)}{" "}
            {picked ? "(đã chọn trên bản đồ)" : "(mặc định giữa Việt Nam)"}
          </span>
          <button
            type="button"
            onClick={onPickRequest}
            disabled={busy || reading}
            className="shrink-0 rounded-lg bg-brand px-3 py-2 text-xs font-bold text-white hover:bg-brand-dark"
          >
            Chọn trên bản đồ
          </button>
        </div>

        <label htmlFor="report-depth" className="mt-4 block text-sm font-semibold">
          Mức nước ước lượng: {level} cm
        </label>
        <input
          id="report-depth"
          type="range"
          min={0}
          max={Math.max(80, existing?.waterLevelCm ?? 0)}
          value={level}
          onChange={(e) => setLevel(Number(e.target.value))}
          style={{ "--fill": `${(level / Math.max(80, existing?.waterLevelCm ?? 0)) * 100}%` } as CSSProperties}
          className="range-pretty mt-1 w-full"
        />
        <div className="mt-1 flex flex-wrap gap-2">
          {LEVEL_PRESETS.map((p) => (
            <button
              key={p.cm}
              type="button"
              onClick={() => setLevel(p.cm)}
              className={`level-preset rounded-full border px-3 py-1 text-xs font-medium ${
                level === p.cm
                  ? "border-transparent bg-gradient-to-r from-sky-500 to-sky-600 text-white shadow-md shadow-sky-500/30"
                  : "border-line bg-white text-ink hover:-translate-y-px hover:shadow-sm"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        <label htmlFor="report-file" className="mt-4 block text-sm font-semibold">Ảnh hiện trường</label>
        <input id="report-file" ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp"
          aria-describedby="report-file-help" className="mt-1 block w-full text-sm"
          disabled={compressing}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (!chosen) return;
            if (!["image/jpeg", "image/png", "image/webp"].includes(chosen.type)) {
              e.target.value = "";
              setError("Chọn ảnh JPEG, PNG hoặc WebP.");
              return;
            }
            setFile(chosen);
            setPhotoUrl("");
            setPhotoChanged(true);
            setError("");
          }} />
        <p id="report-file-help" className="mt-1 text-xs text-muted">JPEG, PNG hoặc WebP · Ảnh chụp bằng điện thoại sẽ tự nén trước khi gửi (tối đa 2 MB)</p>
        {compressing ? (
          <p className="mt-1 text-xs font-medium text-brand-dark" role="status">Đang nén ảnh, chờ một chút…</p>
        ) : null}
        <label htmlFor="report-photo" className="mt-2 block text-xs text-muted">Hoặc dán đường dẫn ảnh</label>
        <input
          id="report-photo"
          type="url"
          value={photoUrl}
          onChange={(e) => {
            setPhotoUrl(e.target.value);
            setFile(null);
            if (fileInput.current) fileInput.current.value = "";
            setPhotoChanged(true);
          }}
          placeholder="https://…"
          className="input-pretty mt-1"
        />
        {photoPreview && /^(?:https?:\/\/|blob:|\/api\/reports\/)/i.test(photoPreview) && (
          <div>
            <img src={photoPreview} alt="Ảnh xem trước" className="mt-2 h-32 w-full rounded-xl object-cover" />
            <button type="button" className="mt-1 text-xs underline" onClick={() => {
              setFile(null); setPhotoUrl(""); setPhotoChanged(true);
              if (fileInput.current) fileInput.current.value = "";
            }}>Bỏ ảnh</button>
          </div>
        )}
        {existing?.duplicatePhoto && !photoChanged && <p className="mt-1 text-xs text-amber-700">Ảnh này cũng xuất hiện trong báo cáo khác.</p>}

        <label htmlFor="report-name" className="mt-4 block text-sm font-semibold">Tên của bạn (không bắt buộc)</label>
        <input
          id="report-name"
          value={reporterName}
          onChange={(e) => setReporterName(e.target.value)}
          maxLength={100}
          placeholder="VD: An"
          className="input-pretty mt-1"
        />
        <label htmlFor="report-phone" className="mt-4 block text-sm font-semibold">Số điện thoại (không bắt buộc)</label>
        <input
          id="report-phone"
          type="tel"
          inputMode="tel"
          value={reporterPhone}
          onChange={(e) => {
            setReporterPhone(e.target.value);
            setPhoneTouched(true);
          }}
          onBlur={() => setPhoneTouched(true)}
          placeholder="VD: 0901234567"
          aria-invalid={phoneInvalid}
          aria-describedby={phoneInvalid ? "report-phone-error" : undefined}
          className="input-pretty mt-1"
        />
        {phoneInvalid ? (
          <p id="report-phone-error" className="mt-1 text-xs font-medium text-danger">
            Số điện thoại chưa đúng — cần 10 số, bắt đầu 03, 05, 07, 08 hoặc 09.
          </p>
        ) : null}

        <label htmlFor="report-description" className="mt-4 block text-sm font-semibold">Mô tả thêm</label>
        <textarea
          id="report-description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={2}
          placeholder="VD: Ngập nửa bánh xe, xe máy chết máy nhiều."
          className="input-pretty mt-1"
        />

        {error ? <p className="mt-3 text-sm font-medium text-danger">{error}</p> : null}

        <button
          type="submit"
          disabled={busy || reading || compressing}
          className="btn-cta btn-sheen mt-5 w-full rounded-xl py-3 text-sm font-bold"
        >
          {compressing ? "Đang nén ảnh…" : busy || reading ? "Đang lưu…" : existing ? "Lưu thay đổi" : "Gửi báo cáo"}
        </button>

      </form>
    </div>
  );
}
