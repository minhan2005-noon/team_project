import { expect, test } from "@playwright/test";

/* Hoi quy 09/12/2026: doi diem den trong luc web dang tinh duong thi
   tuyen cu hien lai khi yeu cau cu tra ve — o dich da ghi Da Nang
   nhung ben duoi van hien 7,7 km · 9 phut cua tuyen 2 cho + nut dan
   duong. Yeu cau tinh duong cu phai bi bo khi diem di/diem den da doi. */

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
const DA_NANG = {
  lat: 16.0544,
  lng: 108.2022,
  name: "Đà Nẵng",
  detail: "Đà Nẵng",
  displayName: "Đà Nẵng, Việt Nam",
};

test("đổi điểm đến lúc đang tính đường thì tuyến cũ không hiện lại", async ({ page }) => {
  await page.route("**/api/geocode**", async (route) => {
    const q = new URL(route.request().url()).searchParams.get("q") ?? "";
    const pick = q.includes("Bình Tây")
      ? [BINH_TAY]
      : q.includes("Bến Thành")
        ? [BEN_THANH]
        : q.includes("Đà Nẵng")
          ? [DA_NANG]
          : [];
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(pick) });
  });
  await page.route("**/api/map/route**", async (route) => {
    // Giu yeu cau tinh duong lau de nguoi dung kip doi diem den giua chung.
    await new Promise((r) => setTimeout(r, 1500));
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
          },
        ],
      }),
    });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Tìm đường", exact: true }).first().click();
  const fromInput = page.getByRole("textbox", { name: "Địa chỉ điểm đi" });
  const toInput = page.getByRole("textbox", { name: "Địa chỉ điểm đến" });
  await fromInput.fill("Chợ Bến Thành");
  await expect(page.getByRole("button", { name: /Chợ Bến Thành/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Chợ Bến Thành/ }).first().click();
  await toInput.fill("Chợ Bình Tây");
  await expect(page.getByRole("button", { name: /Chợ Bình Tây/ }).first()).toBeVisible();
  await page.getByRole("button", { name: /Chợ Bình Tây/ }).first().click();

  await page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true }).click();
  await expect(page.getByRole("button", { name: "Đang tìm đường..." })).toBeVisible();

  // Doi diem den ngay trong luc yeu cau cu dang bay — giong ca user bao.
  await toInput.fill("Đà Nẵng");
  await expect(toInput).toHaveValue("Đà Nẵng");

  // Cho yeu cau cu tra ve xong (tre 1,5 giay + thoi gian xu ly).
  await page.waitForTimeout(3000);
  await expect(page.getByRole("button", { name: "Tìm đường tránh ngập", exact: true })).toBeVisible();
  await expect(page.getByText("7.7 km")).toHaveCount(0);
  await expect(page.getByRole("button", { name: /bắt đầu dẫn đường/ })).toHaveCount(0);
});
