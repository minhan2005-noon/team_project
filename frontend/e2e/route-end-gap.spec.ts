import { expect, test } from "@playwright/test";

/* Hoi quy 09/12/2026 (ca 4 — khung tuyen khong ghi chu khoang cach con
   lai toi ghim): tuyen xe thuong ket thuc o duong gan nhat, khong dung
   ngay tai ghim. Ghi chu phai hien ngay trong khung tim duong, truoc khi
   dan, khi diem cuoi tuyen cach ghim dich >= 10 m — khong doi den luc
   GPS bao da den noi. */

const GA_HA_NOI = {
  lat: 21.0245,
  lng: 105.8412,
  name: "Ga Hà Nội",
  detail: "Ga Hà Nội",
  displayName: "Ga Hà Nội, Hà Nội",
};
const HO_HOAN_KIEM = {
  lat: 21.028511,
  lng: 105.854167,
  name: "Hồ Hoàn Kiếm",
  detail: "Hồ Hoàn Kiếm",
  displayName: "Hồ Hoàn Kiếm, Hà Nội",
};
// Diem cuoi tuyen o Pho Le Thai To, cach ghim giua ho dung 118 m.
const ROUTE_END: [number, number] = [105.85303, 21.0285];

async function stubGeocode(page: import("@playwright/test").Page) {
  await page.route("**/api/geocode**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    const pick = q.includes("Hoàn Kiếm") ? [HO_HOAN_KIEM] : q.includes("Ga Hà Nội") ? [GA_HA_NOI] : [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pick) });
  });
}

async function stubRoute(page: import("@playwright/test").Page, endCoord: [number, number]) {
  await page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200, contentType: "application/json",
      body: JSON.stringify({ routes: [{
        geometry: { coordinates: [[105.8412, 21.0245], [105.847, 21.0265], endCoord] },
        distance: 1400, duration: 300,
        legs: [{ steps: [
          { maneuver: { type: "depart", location: [105.8412, 21.0245] }, name: "Đường Lê Duẩn", distance: 800, duration: 180 },
          { maneuver: { type: "turn", location: [105.847, 21.0265] }, name: "Phố Lê Thái Tổ", distance: 343, duration: 100 },
          { maneuver: { type: "arrive", location: endCoord }, name: "", distance: 0, duration: 0 },
        ] }],
      }] }),
    });
  });
}

async function pickRoute(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm đường", exact: true }).first().click();
  const fromInput = page.getByRole("textbox", { name: "Địa chỉ điểm đi" });
  await fromInput.fill("Ga Hà Nội");
  await expect(page.getByRole("button", { name: /Ga Hà Nội/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Ga Hà Nội/ }).first().click();
  const toInput = page.getByRole("textbox", { name: "Địa chỉ điểm đến" });
  await toInput.fill("Hồ Hoàn Kiếm");
  await expect(page.getByRole("button", { name: /Hồ Hoàn Kiếm/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Hồ Hoàn Kiếm/ }).first().click();
  await page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true }).click();
  await expect(page.getByRole("button", { name: /Ô tô/ })).toBeVisible();
}

test("tuyen ket thuc cach ghim 118 m — ghi chu hien truoc khi dan", async ({ page }) => {
  await stubGeocode(page);
  await page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports: [], nextCursor: null }) });
  });
  await stubRoute(page, ROUTE_END);

  await pickRoute(page);

  // Khong can di chuyen GPS: ghi chu phai co ngay trong khung tuyen.
  await expect(page.getByText("Tuyến kết thúc cách điểm đã chọn khoảng 118 m — đi bộ thêm một đoạn ngắn là tới.")).toBeVisible();
});

test("tuyen ket thuc ngay tai ghim — khong hien ghi chu thua", async ({ page }) => {
  await stubGeocode(page);
  await page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ reports: [], nextCursor: null }) });
  });
  await stubRoute(page, [HO_HOAN_KIEM.lng, HO_HOAN_KIEM.lat]);

  await pickRoute(page);

  await expect(page.getByText(/Tuyến kết thúc cách điểm đã chọn khoảng/)).toHaveCount(0);
});
