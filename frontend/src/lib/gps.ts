/* Trang thai quyen vi tri tren web — chi de hien thi va quyet dinh co
   hien huong dan bat quyen hay khong. Web khong tu vuot duoc quyen
   cua trinh duyet: nguoi dung cap 1 lan thi Safari nho cho lan sau. */
export type GpsState = "unknown" | "granted" | "denied" | "unsupported";

/* Phan loai loi Geolocation (ma cua GeolocationPositionError: 1 la tu
   choi quyen, 2 la khong lay duoc vi tri, 3 la het thoi gian) thanh
   nhom xu ly. Ma la thi coi nhu khong lay duoc vi tri. */
export function gpsErrorKind(code: number): "denied" | "timeout" | "unavailable" {
  if (code === 1) return "denied";
  if (code === 3) return "timeout";
  return "unavailable";
}

/* Co nen thu lai watchPosition khi het thoi gian khong (mat song nhat
   thoi khi dang di duong): toi da 2 lan, sau do dung lai theo hen gio
   dung dan hien co. Tu choi quyen thi khong bao gio thu lai — chi hien
   huong dan bat quyen. */
export function shouldRetryGpsWatch(code: number, retries: number): boolean {
  return code === 3 && retries < 2;
}
