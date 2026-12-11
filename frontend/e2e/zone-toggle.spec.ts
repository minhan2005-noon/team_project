import { expect, test } from "@playwright/test";

/* Nut bat/tat "Vung hay ngap" + nut "Bao nhanh" (11/12/2026).
   - The vung hay ngap cu la the kinh 380px o goc duoi trai ban do;
     nay chi con 1 nut gon: tat thi the ghi chu bien mat va lop vung
     tren ban do cung an, bat thi ca hai hien lai (ghi chu chi hien
     tren desktop; tren dien thoai an di de nut Bao nhanh khong phai
     doi cho theo chieu cao the).
   - Nut "Bao nhanh" bi cat nua o mep duoi vi class .btn-sheen tu
     dat position: relative, de mat class absolute cua Tailwind nen
     nut roi ve cuoi luong trong main: nut phai nam tron trong khung
     main va diem giua nut phai bam duoc (khong bi tam chan che).
     Tren dien thoai nut nay xep tren nut vung hay ngap. */
const ZONE = {
  centerLat: 10.7526,
  centerLng: 106.6535,
  radiusM: 300,
  count: 3,
  lastAt: "2026-12-11T00:00:00.000Z",
  streets: ["Đường Hậu Giang"],
};

test("nut vung hay ngap bat/tat + nut Bao nhanh khong bi cat", async ({ page }, testInfo) => {
  await page.route("**/api/flood-zones", (route) =>
    route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ zones: [ZONE] }),
    }),
  );
  await page.goto("/");
  await expect(page.getByText("Trực tiếp", { exact: true })).toBeVisible();

  const toggle = page.getByRole("switch", { name: "Bật hoặc tắt lớp vùng hay ngập" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  // Lop vung dang hien: 1 vong tron net dut #DCA473, kem ghi chu ngan.
  const zoneCircle = page.locator('path[stroke="#DCA473"]');
  await expect(zoneCircle).toHaveCount(1);
  const note = page.getByText("Vùng từng ngập nhiều lần — không phải ngập lúc này.");
  await expect(note).toHaveCount(1);
  // Ghi chu chi hien tren desktop; tren dien thoai an di de nut
  // Bao nhanh khong phai doi cho theo chieu cao the.
  if (testInfo.project.name === "desktop") await expect(note).toBeVisible();

  // Tat -> ghi chu bien mat, lop vung an, nhung nut bat/tat van con.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "false");
  await expect(note).toHaveCount(0);
  await expect(zoneCircle).toHaveCount(0);
  await expect(toggle).toBeVisible();

  // Bat lai -> ca ghi chu va lop vung hien lai.
  await toggle.click();
  await expect(toggle).toHaveAttribute("aria-checked", "true");
  await expect(note).toHaveCount(1);
  await expect(zoneCircle).toHaveCount(1);

  // Nut Bao nhanh nam tron trong khung ban do (main), khong troi ra
  // ngoai hay bi cat o mep duoi, va bam duoc o diem giua nut.
  const quick = page.getByRole("button", { name: "Báo nhanh", exact: true });
  await expect(quick).toBeVisible();
  const boxes = await page.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Báo nhanh");
    const main = document.querySelector("main");
    if (!btn || !main) return null;
    const r = btn.getBoundingClientRect();
    const m = main.getBoundingClientRect();
    const cx = r.x + r.width / 2;
    const cy = r.y + r.height / 2;
    const hit = document.elementFromPoint(cx, cy);
    return {
      btn: { x: r.x, y: r.y, right: r.right, bottom: r.bottom },
      main: { x: m.x, y: m.y, right: m.right, bottom: m.bottom },
      hitIsButton: !!hit && (hit === btn || btn.contains(hit)),
      vw: window.innerWidth,
      vh: window.innerHeight,
    };
  });
  expect(boxes).not.toBeNull();
  expect(boxes!.btn.x).toBeGreaterThanOrEqual(boxes!.main.x);
  expect(boxes!.btn.y).toBeGreaterThanOrEqual(boxes!.main.y);
  expect(boxes!.btn.right).toBeLessThanOrEqual(boxes!.main.right);
  expect(boxes!.btn.bottom).toBeLessThanOrEqual(boxes!.main.bottom);
  expect(boxes!.btn.bottom).toBeLessThanOrEqual(boxes!.vh);
  expect(boxes!.hitIsButton).toBe(true);
});
