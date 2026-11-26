/* Bản đồ bao quát cả Việt Nam: tâm giữa nước, khung bao từ Móng Cái
   (23.5°N) tới Cà Mau (8.5°N). MapContainer dùng bounds để vừa khung
   trên mọi màn hình; MAP_ZOOM là mức zoom dự phòng / khi la bàn bay về. */
export const MAP_CENTER: [number, number] = [15.0, 108.0];
export const MAP_ZOOM = 6;
export const VIETNAM_BOUNDS: [[number, number], [number, number]] = [
  [8.5, 102.0],
  [23.5, 110.0],
];
