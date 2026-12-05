/* Xac nhan tai cho (05/12/2026): ban kinh chap nhan — nguoi xac nhan phai
   dung trong vong 200 m quanh diem ngap. Nguong nay la lua chon thiet ke,
   khong phai so do; server kiem tra lai truoc khi ghi nhan. */
export const ONSITE_RADIUS_M = 200;

/* Khoang cach giua 2 toa do theo cong thuc haversine (met). */
export function distanceM(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const r = 6371000;
  const p1 = (lat1 * Math.PI) / 180;
  const p2 = (lat2 * Math.PI) / 180;
  const dp = ((lat2 - lat1) * Math.PI) / 180;
  const dl = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * r * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
}

/* Hien khoang cach gon cho nguoi doc: duoi 1 km thi "123 m", tren thi "1,2 km". */
export function formatDistanceM(meters: number): string {
  if (meters >= 1000) return `${(meters / 1000).toFixed(1).replace(".", ",")} km`;
  return `${Math.round(meters)} m`;
}
