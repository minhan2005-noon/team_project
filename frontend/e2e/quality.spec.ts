import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("public flood map + anonymous reports", async ({ page, request }) => {
  await page.goto("/login");
  await expect(page.getByRole("main")).toBeVisible();
  await page.getByLabel("Email", { exact: true }).fill("unknown@example.test");
  await page.getByLabel("Mật khẩu", { exact: true }).fill("test-password");
  await page.getByLabel("Mật khẩu", { exact: true }).press("Tab");
  await expect(page.getByRole("button", { name: "Đăng nhập", exact: true })).toBeFocused();

  // Ban do cong khai: khong can dang nhap van xem duoc danh sach bao cao.
  const list = await request.get("/api/reports");
  expect(list.status()).toBe(200);
  const listBody = await list.json();
  expect(Array.isArray(listBody.reports)).toBe(true);

  // Bao an danh moi vao hang cho duyet: tao xong chua hien cong khai.
  const address = "QA cong khai " + randomUUID();
  const created = await request.post("/api/reports", {
    data: { address, latitude: 10.75, longitude: 106.64, waterLevelCm: 20 },
  });
  expect(created.status()).toBe(201);
  const { report } = await created.json();
  expect(report.status).toBe("PENDING");
  expect((await request.get("/api/reports/" + report.id)).status()).toBe(404);
  const after = await (await request.get("/api/reports")).json();
  expect(after.reports.some((item: { id: unknown }) => item.id === report.id)).toBe(false);
});

test("digest card shows its nationwide scope", async ({ page }, testInfo) => {
  // Ban tin tinh TAT CA bao cao dang ngap tren ca nuoc + du bao mua
  // TP.HCM, trong khi muc "Quanh ban luc nay" loc theo khu vuc dang
  // xem — the phai ghi ro pham vi de doc gia khong tuong "2 diem
  // ngap" + "mua 0%" la cua khu vuc dang xem (loi 09/12/2026).
  await page.route("**/api/digest", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        digest: {
          date: "2026-12-09",
          summary:
            "Hôm nay chưa có báo cáo ngập mới nào. Vẫn còn 2 điểm ngập từ hôm trước chưa rút. Hôm nay ít mưa, khả năng mưa cao nhất 0%.",
          districts: [],
          worstStreet: null,
          worstLevelCm: null,
          rainOutlook: "Hôm nay ít mưa, khả năng mưa cao nhất 0%.",
          generatedAt: "2026-12-09T00:00:00.000Z",
          ai: false,
        },
        cached: false,
      }),
    }),
  );
  await page.goto("/");
  const scope = page.getByText("Phạm vi cả nước · Dự báo mưa: TP.HCM");
  await expect(scope).toHaveCount(1);
  if (testInfo.project.name === "desktop") await expect(scope).toBeVisible();
});

test("admin page requires sign-in and guest map recovery", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));

  // Khach chua dang nhap vao /admin bi dua ve trang dang nhap, khong thay
  // duoc noi dung quan tri.
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole("button", { name: "Đăng nhập", exact: true })).toBeVisible();
  await expect(page.getByText(/Báo cáo đang chờ duyệt/)).toHaveCount(0);

  // Ban do cong khai: khach van xem duoc ban do ma khong can dang nhap.
  await page.goto("/");
  await expect(page.getByText("Trực tiếp", { exact: true })).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
  await page.getByRole("button", { name: "Mua nhanh", exact: true }).click();
  await expect(page.getByText("Mua nhanh", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: /^Điểm ngập/ }).click();
  await page.route("**/api/reports?*", (route) =>
    route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: "QA service unavailable" }) }),
  );
  await page.getByRole("button", { name: "Tạm dừng", exact: true }).click();
  await page.getByRole("button", { name: "Bật lại", exact: true }).click();
  await expect(page.getByText("Mất kết nối", { exact: true })).toBeVisible();
  await page.unroute("**/api/reports?*");
  await page.getByRole("button", { name: "Thử lại", exact: true }).click();
  await expect(page.getByText("Trực tiếp", { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
