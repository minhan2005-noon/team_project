import { expect, test } from "@playwright/test";

/* Hoi quy 09/12/2026 (ca 2 — nhan "it ngap nhat" nam sai tuyen):
   (1) 3 tuyen cung qua 1 diem 80 cm thi tuyen duoc chon mac dinh phai la
   tuyen tot nhat va mang nhan "it ngap nhat"; (2) khi bao cao dong bo
   lai lam doi thu tu xep hang, lua chon phai theo tuyen tot nhat moi
   thay vi ket o chi so cu — the va nhan khong duoc roi vao 2 tuyen
   khac nhau. */

const LE_HONG_PHONG = {
  lat: 10.7638691,
  lng: 106.6758803,
  name: "Đường Lê Hồng Phong",
  detail: "Đường Lê Hồng Phong",
  displayName: "Đường Lê Hồng Phong, TP.HCM",
};
const DH_SAI_GON = {
  lat: 10.7597031,
  lng: 106.6817595,
  name: "Trường Đại học Sài Gòn",
  detail: "273 An Dương Vương",
  displayName: "Trường Đại học Sài Gòn, 273 An Dương Vương, TP.HCM",
};

async function stubGeocode(page: import("@playwright/test").Page) {
  await page.route("**/api/geocode**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    const pick = q.includes("Sài Gòn") ? [DH_SAI_GON] : q.includes("Lê Hồng Phong") ? [LE_HONG_PHONG] : [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pick) });
  });
}

async function pickRoute(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm đường", exact: true }).first().click();
  const fromInput = page.getByRole("textbox", { name: "Địa chỉ điểm đi" });
  await fromInput.fill("Lê Hồng Phong");
  await expect(page.getByRole("button", { name: /Đường Lê Hồng Phong/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Đường Lê Hồng Phong/ }).first().click();
  const toInput = page.getByRole("textbox", { name: "Địa chỉ điểm đến" });
  await toInput.fill("Đại học Sài Gòn");
  await expect(page.getByRole("button", { name: /Đại học Sài Gòn/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Đại học Sài Gòn/ }).first().click();
  await page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true }).click();
}

test("3 tuyen cung qua 1 diem 80 cm — nhan o tuyen duoc chon mac dinh", async ({ page }) => {
  await stubGeocode(page);
  await page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ reports: [
        { id: "r80", latitude: 10.7624508, longitude: 106.6827343, waterLevelCm: 80, address: "Khtn", createdAt: "2026-12-08T06:27:10Z", authorName: "QA", confirmCount: 0, disputeCount: 0, isOwner: false, myVerdict: null, hidden: false, duplicatePhoto: false, trustScore: 0, status: "ACTIVE" },
      ], nextCursor: null }),
    });
  });
  // 3 tuyen, hinh hoc moi tuyen deu di qua dung diem 80 cm.
  const via: [number, number] = [106.6827343, 10.7624508];
  const mk = (distance: number, duration: number, detour: number) => ({
    geometry: { coordinates: [[106.6758803, 10.7638691], [via[0] + detour, via[1]], [106.6817595, 10.7597031]] },
    distance, duration,
    legs: [{ steps: [
      { maneuver: { type: "depart", location: [106.6758803, 10.7638691] }, name: "Đường Lê Hồng Phong", distance: 400, duration: 60 },
      { maneuver: { type: "arrive", location: [106.6817595, 10.7597031] }, name: "", distance: 0, duration: 0 },
    ] }],
  });
  await page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ routes: [mk(871, 120, 0), mk(1200, 300, 0.0001), mk(1600, 300, -0.0001)] }),
    });
  });

  await pickRoute(page);

  // Tuyen duoc chon mac dinh (the O to) la tuyen 871 m, mang nhan.
  await expect(page.getByRole("button", { name: /Ô tô \(ít ngập nhất\) Qua 1 điểm ngập 871 m · 2 phút/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 1: 871 m · 2 phút · qua 1 điểm ngập, sâu nhất 80 cm/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 2: 1.2 km · 5 phút · qua 1 điểm ngập, sâu nhất 80 cm/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 3: 1.6 km · 5 phút · qua 1 điểm ngập, sâu nhất 80 cm/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 1:.*\(ít ngập nhất\)/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 2:.*\(ít ngập nhất\)/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Đường 3:.*\(ít ngập nhất\)/ })).toHaveCount(0);
});

test("lua chon theo tuyen tot nhat moi khi xep hang doi", async ({ page }) => {
  // Tuyen A (871 m) di qua diem 60 cm; tuyen B (1,2 km) di vong phia nam,
  // khong qua diem do. Ban dau B xep truoc (A qua nuoc sau), nguoi dung
  // chon Duong 2 (A); sau do diem 60 cm duoc xu ly xong (dong bo 15 giay)
  // thi A thanh tuyen tot nhat — lua chon phai ve A.
  const P = { lat: 10.762, lng: 106.678 };
  let reportsNow: unknown[] = [
    { id: "r60", latitude: P.lat, longitude: P.lng, waterLevelCm: 60, address: "Điểm ngập", createdAt: "2026-12-09T00:00:00Z", authorName: "QA", confirmCount: 0, disputeCount: 0, isOwner: false, myVerdict: null, hidden: false, duplicatePhoto: false, trustScore: 0, status: "ACTIVE" },
  ];
  await stubGeocode(page);
  await page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports: reportsNow, nextCursor: null }) });
  });
  const mk = (distance: number, duration: number, coords: [number, number][]) => ({
    geometry: { coordinates: coords },
    distance, duration,
    legs: [{ steps: [
      { maneuver: { type: "depart", location: coords[0] }, name: "Đường đi", distance: 400, duration: 60 },
      { maneuver: { type: "arrive", location: coords[coords.length - 1] }, name: "", distance: 0, duration: 0 },
    ] }],
  });
  await page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ routes: [
        mk(871, 120, [[106.6745, 10.76], [P.lng, P.lat], [106.6818, 10.7597]]),
        mk(1200, 300, [[106.6745, 10.76], [106.677, 10.752], [106.6818, 10.7597]]),
      ] }),
    });
  });

  await pickRoute(page);

  // Ban dau B (1,2 km) xep truoc, mang nhan "tot nhat".
  await expect(page.getByRole("button", { name: /Đường 1: 1.2 km · 5 phút · chưa ghi nhận điểm ngập \(tốt nhất\)/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Đường 2: 871 m · 2 phút · qua 1 điểm ngập, sâu nhất 60 cm/ })).toBeVisible();
  // Nguoi dung chon Duong 2 (tuyen A).
  await page.getByRole("button", { name: /Đường 2: 871 m · 2 phút/ }).click();
  await expect(page.getByRole("button", { name: /Ô tô Qua 1 điểm ngập 871 m · 2 phút/ })).toBeVisible();

  // Diem 60 cm duoc xu ly xong; lan dong bo sau (15 giay) nhan ve [].
  reportsNow = [];
  // Sau khi xep lai, A la tuyen tot nhat va phai la tuyen duoc chon.
  await expect(page.getByRole("button", { name: /Đường 1: 871 m · 2 phút · chưa ghi nhận điểm ngập \(tốt nhất\)/ })).toBeVisible({ timeout: 30000 });
  await expect(page.getByRole("button", { name: /Ô tô \(tốt nhất\) Chưa ghi nhận điểm ngập trên tuyến 871 m · 2 phút/ })).toBeVisible({ timeout: 5000 });
});
