/* Ảnh chụp bằng camera điện thoại thường 3–10 MB, server chỉ nhận tối đa
   2 MB. Nén ở phía client trước khi gửi: thu nhỏ về cạnh dài tối đa
   1920px, xuất JPEG chất lượng 0.82. Ảnh gốc đã dưới ~1,5 MB thì giữ
   nguyên để khỏi mất chất lượng. Server vẫn giữ giới hạn 2 MB làm lưới
   an toàn. */

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const COMPRESS_THRESHOLD_BYTES = Math.floor(1.5 * 1024 * 1024);
export const COMPRESS_MAX_EDGE_PX = 1920;
export const COMPRESS_JPEG_QUALITY = 0.82;
export const COMPRESSIBLE_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;

export function isCompressiblePhotoType(type: string): boolean {
  return (COMPRESSIBLE_PHOTO_TYPES as readonly string[]).includes(type);
}

/* Có nên nén không: đúng định dạng nén được VÀ nặng hơn ngưỡng ~1,5 MB. */
export function shouldCompressImage(file: Pick<File, "type" | "size">): boolean {
  return isCompressiblePhotoType(file.type) && file.size > COMPRESS_THRESHOLD_BYTES;
}

/* Kích thước sau khi thu nhỏ: cạnh dài về tối đa maxEdge, giữ tỉ lệ,
   không phóng to ảnh nhỏ hơn. */
export function resizeDimensions(
  width: number,
  height: number,
  maxEdge: number = COMPRESS_MAX_EDGE_PX,
): { width: number; height: number } {
  const longEdge = Math.max(width, height);
  if (longEdge <= maxEdge) return { width, height };
  const scale = maxEdge / longEdge;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/* Dung lượng sau khi nén có vượt giới hạn server không. */
export function imageExceedsLimit(bytes: number): boolean {
  return bytes > MAX_PHOTO_BYTES;
}

/* Đọc ảnh thành bitmap, giữ đúng hướng chụp (EXIF) khi trình duyệt hỗ trợ. */
async function loadBitmap(file: File): Promise<ImageBitmap | HTMLImageElement> {
  if (typeof createImageBitmap === "function") {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      /* Trình duyệt cũ không hỗ trợ tùy chọn này — rơi xuống <img>. */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error("Không đọc được ảnh này."));
      img.src = url;
    });
    return img;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/* Nén ảnh bằng canvas. Trả về File JPEG mới; ảnh không cần nén thì trả
   nguyên File gốc. Ném Error với thông báo tiếng Việt khi không nén được
   (trình duyệt không hỗ trợ canvas, ảnh lỗi...). */
export async function compressImageFile(file: File): Promise<File> {
  if (!shouldCompressImage(file)) return file;
  if (typeof document === "undefined") {
    throw new Error("Trình duyệt này không nén được ảnh, thử chọn ảnh nhỏ hơn 2 MB.");
  }
  const bmp = await loadBitmap(file);
  const width = "naturalWidth" in bmp ? bmp.naturalWidth : bmp.width;
  const height = "naturalHeight" in bmp ? bmp.naturalHeight : bmp.height;
  const target = resizeDimensions(width, height);
  const canvas = document.createElement("canvas");
  canvas.width = target.width;
  canvas.height = target.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Trình duyệt này không nén được ảnh, thử chọn ảnh nhỏ hơn 2 MB.");
  }
  /* Nền trắng trước khi vẽ: ảnh PNG trong suốt xuất JPEG sẽ không bị đen. */
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, target.width, target.height);
  ctx.drawImage(bmp, 0, 0, target.width, target.height);
  if ("close" in bmp && typeof bmp.close === "function") bmp.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, "image/jpeg", COMPRESS_JPEG_QUALITY),
  );
  if (!blob) {
    throw new Error("Không nén được ảnh, thử chọn ảnh khác.");
  }
  const name = file.name.replace(/\.[^.]+$/, "") + ".jpg";
  return new File([blob], name, { type: "image/jpeg" });
}
