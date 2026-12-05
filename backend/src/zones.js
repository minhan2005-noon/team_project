import { haversineM } from "./services.js";

// Vung hay ngap (05/12/2026): gom cac bao cao da duyet nam gan nhau
// thanh vung "hay ngap" de ban do co ich ca ngay khong mua — chi tinh tu
// bao cao that da luu trong DB, khong bia vung, khong ha nguong de cho
// hien cai gi do. Nguong la lua chon thiet ke, ghi ro o day:
//  - VUNG CHI HIEN KHI CO TU 3 BAO CAO TRO LEN trong vong 300 m.
//  - Ban kinh 300 m: du gan de cung 1 doan duong / 1 cum hem, du rong
//    de gom cac bao cao cung diem ngap nhung GPS lech nhau vai chuc met.
//  - Ban kinh vung hien thi toi thieu 50 m de vong tron luon thay duoc
//    ke ca khi cac bao cao trung toa do.
export const ZONE_MIN_REPORTS = 3;
export const ZONE_RADIUS_M = 300;
const ZONE_MIN_RADIUS_M = 50;

// Gom nhom thuat toan don gian, xac dinh (deterministic): sap xep theo
// thoi gian tao (cu truoc), moi bao cao vao cum dau tien co tam trong
// vong 300 m, khong thi lap cum moi; tam la trung binh toa do cac
// thanh vien, tinh lai sau moi lan them. Chi tra ve cum du nguong.
export function clusterFloodZones(reports) {
  const points = (Array.isArray(reports) ? reports : [])
    .filter((r) => r
      && Number.isFinite(r.latitude) && Number.isFinite(r.longitude)
      && r.createdAt && Number.isFinite(new Date(r.createdAt).getTime()))
    .map((r) => ({
      id: r.id,
      latitude: r.latitude,
      longitude: r.longitude,
      address: typeof r.address === "string" ? r.address.trim() : "",
      createdAt: r.createdAt,
    }))
    .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
  const clusters = [];
  for (const point of points) {
    let target = null;
    for (const cluster of clusters) {
      if (haversineM(point.latitude, point.longitude, cluster.centerLat, cluster.centerLng) <= ZONE_RADIUS_M) {
        target = cluster;
        break;
      }
    }
    if (!target) {
      target = { members: [], centerLat: point.latitude, centerLng: point.longitude };
      clusters.push(target);
    }
    target.members.push(point);
    const n = target.members.length;
    target.centerLat = target.members.reduce((sum, m) => sum + m.latitude, 0) / n;
    target.centerLng = target.members.reduce((sum, m) => sum + m.longitude, 0) / n;
  }
  return clusters
    .filter((cluster) => cluster.members.length >= ZONE_MIN_REPORTS)
    .map((cluster) => {
      const spreadM = Math.max(...cluster.members.map(
        (m) => haversineM(m.latitude, m.longitude, cluster.centerLat, cluster.centerLng)));
      const lastAt = cluster.members.reduce(
        (max, m) => (new Date(m.createdAt).getTime() > new Date(max).getTime() ? m.createdAt : max),
        cluster.members[0].createdAt);
      const streets = [];
      for (const m of cluster.members) {
        if (m.address && !streets.includes(m.address)) streets.push(m.address);
        if (streets.length >= 3) break;
      }
      return {
        centerLat: Math.round(cluster.centerLat * 100000) / 100000,
        centerLng: Math.round(cluster.centerLng * 100000) / 100000,
        radiusM: Math.max(ZONE_MIN_RADIUS_M, Math.ceil(spreadM)),
        count: cluster.members.length,
        lastAt: lastAt instanceof Date ? lastAt.toISOString() : lastAt,
        streets,
      };
    });
}

// Tinh vung tu DB (khong them bang, khong can migration): chi dem bao
// cao da duyet (ACTIVE/RESOLVED) va khong bi an theo dung luat hien thi
// cong khai cua danh sach bao cao (diem dung - diem sai > -3). Bao cao
// cho duyet (PENDING) / bi tu choi (REJECTED) / bi an vi nhieu phan doi
// khong tao vung.
export async function listFloodZones(db) {
  const { rows } = await db.query(
    `SELECT r.id, r.latitude, r.longitude, r.address, r."createdAt",
            (SELECT count(*) FILTER (WHERE verdict = 'DUNG')
               FROM report_verification WHERE "reportId" = r.id)::int AS "confirmCount",
            (SELECT count(*) FILTER (WHERE verdict = 'SAI')
               FROM report_verification WHERE "reportId" = r.id)::int AS "disputeCount"
       FROM flood_report r
      WHERE r.status IN ('ACTIVE', 'RESOLVED')
      ORDER BY r."createdAt" ASC`,
  );
  const visible = rows.filter((r) => (r.confirmCount - r.disputeCount) > -3);
  return { zones: clusterFloodZones(visible) };
}
