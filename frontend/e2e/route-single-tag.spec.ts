import { expect, test } from "@playwright/test";

/* Hoi quy 10/12/2026 (ca 2 — nhan "it ngap nhat" thieu khi chi co
   1 tuyen): danh sach tuyen co tag chi render khi
   activeRoutes.length > 1, nen OSRM chi tra 1 tuyen o to thi the
   tuyen dang chon khong co tag nao — ca live Le Hong Phong →
   DH Sai Gon chi co 1 tuyen 871 m qua diem 80 cm, tim toan trang
   khong thay "(it ngap nhat)". Tag phai hien ngay tren the tuyen
   dang chon, ke ca khi chi co 1 tuyen. */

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

function stubReports(page: import("@playwright/test").Page, reports: unknown[]) {
  return page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports, nextCursor: null }) });
  });
}

function stubSingleRoute(page: import("@playwright/test").Page) {
  // Dung 1 tuyen o to: hinh hoc di qua dung diem 80 cm, 871 m · 2 phut
  // (dung so live Le Hong Phong → DH Sai Gon 10/12/2026).
  const via: [number, number] = [106.6827343, 10.7624508];
  return page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ routes: [{
        geometry: { coordinates: [[106.6758803, 10.7638691], via, [106.6817595, 10.7597031]] },
        distance: 871, duration: 120,
        legs: [{ steps: [
          { maneuver: { type: "depart", location: [106.6758803, 10.7638691] }, name: "Đường Lê Hồng Phong", distance: 400, duration: 60 },
          { maneuver: { type: "arrive", location: [106.6817595, 10.7597031] }, name: "", distance: 0, duration: 0 },
        ] }],
      }] }),
    });
  });
}

const R80 = { id: "r80", latitude: 10.7624508, longitude: 106.6827343, waterLevelCm: 80, address: "Khtn", createdAt: "2026-12-08T06:27:10Z", authorName: "QA", confirmCount: 0, disputeCount: 0, isOwner: false, myVerdict: null, hidden: false, duplicatePhoto: false, trustScore: 0, status: "ACTIVE" };

test("1 tuyen duy nhat qua diem 80 cm — the tuyen mang nhan it ngap nhat", async ({ page }) => {
  await stubGeocode(page);
  await stubReports(page, [R80]);
  await stubSingleRoute(page);

  await pickRoute(page);

  // Khong co danh sach "Duong 1/2/3" vi chi co 1 tuyen, nhung the
  // tuyen dang chon van phai mang nhan.
  await expect(page.getByRole("button", { name: /Đường 1:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ô tô \(ít ngập nhất\) Qua 1 điểm ngập 871 m · 2 phút/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /\(tốt nhất\)/ })).toHaveCount(0);
});

test("1 tuyen duy nhat khong ngap — the tuyen mang nhan tot nhat", async ({ page }) => {
  await stubGeocode(page);
  await stubReports(page, []);
  await stubSingleRoute(page);

  await pickRoute(page);

  await expect(page.getByRole("button", { name: /Đường 1:/ })).toHaveCount(0);
  await expect(page.getByRole("button", { name: /Ô tô \(tốt nhất\) Chưa ghi nhận điểm ngập trên tuyến 871 m · 2 phút/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /\(ít ngập nhất\)/ })).toHaveCount(0);
});
