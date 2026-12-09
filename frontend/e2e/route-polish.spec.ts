import { expect, test } from "@playwright/test";

/* Hoi quy 09/12/2026 (dot cai thien tuyen duong/GPS): (1) diem di
   trung diem den van cho dan duong tuyen 0 m · 0 phut; (2) tuyen tot
   nhat van qua nuoc sau thi nhan "tot nhat" gay hieu lam; (5) web
   khong co chi dan re tung buoc. Ca 3 deu kiem tra o day. */

const BEN_THANH = {
  lat: 10.7757,
  lng: 106.7009,
  name: "Chợ Bến Thành",
  detail: "Chợ Bến Thành, Phường Bến Thành, Thành phố Hồ Chí Minh",
  displayName: "Chợ Bến Thành, Phường Bến Thành, Thành phố Hồ Chí Minh, Việt Nam",
};
const BINH_TAY = {
  lat: 10.7501,
  lng: 106.6496,
  name: "Chợ Bình Tây",
  detail: "Chợ Bình Tây, Phường Bình Tây, Thành phố Hồ Chí Minh",
  displayName: "Chợ Bình Tây, Phường Bình Tây, Thành phố Hồ Chí Minh, Việt Nam",
};

async function stubGeocode(page: import("@playwright/test").Page) {
  await page.route("**/api/geocode**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    const pick = q.includes("Bình Tây")
      ? [BINH_TAY]
      : q.includes("Bến Thành")
        ? [BEN_THANH]
        : [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pick) });
  });
}

async function stubReports(page: import("@playwright/test").Page, reports: unknown[]) {
  await page.route("**/api/reports?*", async (route) => {
    if (route.request().method() !== "GET") return route.abort();
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ reports, nextCursor: null }),
    });
  });
}

async function pickPlace(
  page: import("@playwright/test").Page,
  which: "đi" | "đến",
  query: string,
  name: RegExp,
) {
  const input = page.getByRole("textbox", { name: which === "đi" ? "Địa chỉ điểm đi" : "Địa chỉ điểm đến" });
  await input.fill(query);
  await expect(page.getByRole("button", { name }).first()).toBeVisible();
  await page.getByRole("button", { name }).first().click();
}

async function openRouteTab(page: import("@playwright/test").Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Tìm đường", exact: true }).first().click();
}

test("điểm đi trùng điểm đến thì không cho tìm đường hay dẫn đường", async ({ page }) => {
  await stubGeocode(page);
  await stubReports(page, []);
  await openRouteTab(page);
  await pickPlace(page, "đi", "Chợ Bến Thành", /Chợ Bến Thành/);
  await pickPlace(page, "đến", "Chợ Bến Thành", /Chợ Bến Thành/);

  const findButton = page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true });
  await expect(findButton).toBeDisabled();
  await expect(page.getByText("Điểm đi trùng điểm đến — chọn hai địa điểm khác nhau.")).toBeVisible();
  await expect(page.getByRole("button", { name: /bắt đầu dẫn đường/ })).toHaveCount(0);
});

test("tuyến có bước rẽ thì hiện chỉ dẫn từng bước", async ({ page }) => {
  await stubGeocode(page);
  await stubReports(page, []);
  await page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        routes: [
          {
            geometry: {
              coordinates: [
                [106.7009, 10.7757],
                [106.68, 10.76],
                [106.6496, 10.7501],
              ],
            },
            distance: 7700,
            duration: 540,
            legs: [
              {
                steps: [
                  { maneuver: { type: "depart", location: [106.7009, 10.7757] }, name: "Đường Lê Lợi", distance: 500, duration: 60 },
                  { maneuver: { type: "turn", modifier: "left", location: [106.68, 10.76] }, name: "Đường Hậu Giang", distance: 7000, duration: 450 },
                  { maneuver: { type: "arrive", location: [106.6496, 10.7501] }, name: "", distance: 0, duration: 0 },
                ],
              },
            ],
          },
        ],
      }),
    });
  });
  await openRouteTab(page);
  await pickPlace(page, "đi", "Chợ Bến Thành", /Chợ Bến Thành/);
  await pickPlace(page, "đến", "Chợ Bình Tây", /Chợ Bình Tây/);
  await page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true }).click();

  await expect(page.getByText("Chỉ dẫn từng bước")).toBeVisible();
  await expect(page.getByText("Xuất phát, đi theo Đường Lê Lợi")).toBeVisible();
  await expect(page.getByText("Rẽ trái vào Đường Hậu Giang")).toBeVisible();
  await expect(page.getByText("Đã đến nơi", { exact: true })).toBeVisible();
});

test("tuyến tốt nhất vẫn qua nước sâu thì gắn 'ít ngập nhất', không phải 'tốt nhất'", async ({ page }) => {
  await stubGeocode(page);
  // 1 diem 80 cm nam tren tuyen A, 2 diem 50 cm nam tren tuyen B.
  const report = (id: string, latitude: number, longitude: number, waterLevelCm: number) => ({
    id, latitude, longitude, waterLevelCm, address: id, createdAt: "2026-12-09T00:00:00Z",
    authorName: "QA", confirmCount: 0, disputeCount: 0, isOwner: false, myVerdict: null,
    hidden: false, duplicatePhoto: false, trustScore: 0, status: "ACTIVE",
  });
  await stubReports(page, [
    report("deep80", 10.76, 106.68, 80),
    report("deep50a", 10.76, 106.66, 50),
    report("deep50b", 10.755, 106.66, 50),
  ]);
  await page.route("**/api/map/route**", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        routes: [
          {
            geometry: { coordinates: [[106.68, 10.7757], [106.68, 10.7501]] },
            distance: 6900,
            duration: 540,
          },
          {
            geometry: { coordinates: [[106.66, 10.7757], [106.66, 10.7501]] },
            distance: 7700,
            duration: 600,
          },
        ],
      }),
    });
  });
  await openRouteTab(page);
  await pickPlace(page, "đi", "Chợ Bến Thành", /Chợ Bến Thành/);
  await pickPlace(page, "đến", "Chợ Bình Tây", /Chợ Bình Tây/);
  await page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true }).click();

  // Tuyen A (1 diem 80 cm) xep tren tuyen B (2 diem 50 cm) — dung thu
  // tu — nhung nhan phai la "it ngap nhat", khong phai "tot nhat".
  await expect(page.getByRole("button", { name: /Đường 1: 6\.9 km · 9 phút · qua 1 điểm ngập, sâu nhất 80 cm \(ít ngập nhất\)/ })).toBeVisible();
  await expect(page.getByText("(tốt nhất)")).toHaveCount(0);
  await expect(page.getByText(/Mọi tuyến đều qua nước sâu/)).toBeVisible();
});
