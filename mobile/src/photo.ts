// Nén ảnh trước khi gửi báo cáo: ảnh chụp bằng camera điện thoại thường
// 3–10 MB trong khi server chỉ nhận tối đa 2 MiB, nên phải thu nhỏ + nén
// ở phía client. Dùng expo-image-manipulator (đã có trong Expo Go, không
// cần dev build, không cần config plugin).
//
// Lưu ý: hàm nén dùng dynamic import để file này vẫn import được trong
// vitest (module native không chạy trên Node). Khi chạy trên máy thật,
// package expo-image-manipulator phải được cài bằng
// `npx expo install expo-image-manipulator` (dòng SDK 58).

export const MAX_PHOTO_BYTES = 2 * 1024 * 1024;
export const SKIP_COMPRESSION_BYTES = Math.floor(1.5 * 1024 * 1024);
export const MAX_EDGE_PX = 1920;
export const JPEG_QUALITY = 0.8;

/** Ước lượng số byte ảnh từ độ dài chuỗi base64 (base64 phình ~4/3). */
export function estimateBytesFromBase64(base64Length: number): number {
  return Math.floor((base64Length * 3) / 4);
}

/** Tính kích thước sau khi thu nhỏ sao cho cạnh dài nhất = maxEdge,
 *  giữ nguyên tỉ lệ. Ảnh đã nhỏ hơn maxEdge thì giữ nguyên. */
export function computeResizeDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_EDGE_PX,
): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxEdge || longest <= 0 || width <= 0 || height <= 0) return { width, height };
  const scale = maxEdge / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/** Ảnh có cần nén không: quá 1,5 MiB hoặc cạnh dài hơn 1920px. */
export function needsCompression(input: { width: number; height: number; bytes: number }): boolean {
  return input.bytes > SKIP_COMPRESSION_BYTES || Math.max(input.width, input.height) > MAX_EDGE_PX;
}

/** Thu nhỏ + nén ảnh về JPEG, trả lại base64. Ném lỗi nếu không nén được. */
export async function compressPhoto(
  uri: string,
  width: number,
  height: number,
): Promise<{ base64: string; width: number; height: number }> {
  // @ts-ignore — expo-image-manipulator được cài bằng `npx expo install`
  // (xem đầu file); dynamic import để vitest vẫn import được module này.
  const { ImageManipulator, SaveFormat } = await import("expo-image-manipulator");
  const dims = computeResizeDimensions(width, height);
  const context = ImageManipulator.manipulate(uri);
  if (dims.width !== width || dims.height !== height) context.resize(dims);
  const rendered = await context.renderAsync();
  const result = await rendered.saveAsync({ format: SaveFormat.JPEG, compress: JPEG_QUALITY, base64: true });
  if (!result.base64) throw new Error("Không nén được ảnh. Vui lòng chọn ảnh khác.");
  return { base64: result.base64, width: result.width, height: result.height };
}
