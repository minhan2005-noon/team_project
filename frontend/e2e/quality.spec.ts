import { expect, test } from "@playwright/test";
import { randomUUID } from "node:crypto";

test("auth labels, keyboard navigation and anonymous API protection", async ({ page, request }) => {
  await page.goto("/login");
  await expect(page.getByRole("main")).toBeVisible();
  await page.getByLabel("Email", { exact:true }).fill("unknown@example.test");
  await page.getByLabel("Mật khẩu", { exact:true }).fill("test-password");
  await page.getByLabel("Mật khẩu", { exact:true }).press("Tab");
  await expect(page.getByRole("button", { name:"Đăng nhập", exact:true })).toBeFocused();
  expect((await request.get("/api/reports")).status()).toBe(401);
});

test("touch tabs, loading recovery and persistent report editing", async ({ page }) => {
  const errors: string[]=[];
  page.on("pageerror", error => errors.push(error.message));
  const address="QA M3 " + randomUUID();
  await page.goto("/register");
  await page.getByLabel("Tên hiển thị").fill("QA M3");
  await page.getByLabel("Email",{exact:true}).fill("m3-"+randomUUID()+"@example.test");
  await page.getByLabel("Mật khẩu",{exact:true}).fill(randomUUID()+"A1!");
  const submit = async () => {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url().endsWith("/api/auth/sign-up/email") && r.request().method() === "POST"),
      page.getByRole("button",{name:"Đăng ký",exact:true}).click(),
    ]);
    return response;
  };
  let signup = await submit();
  if (signup.status() === 429) {
    // The HTTP smoke test may share this IP. Respect the real auth rate window.
    await page.waitForTimeout(10_500);
    signup = await submit();
  }
  expect(signup.ok()).toBe(true);
  await expect(page.getByText("Trực tiếp",{exact:true})).toBeVisible();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1)).toBe(true);

  await page.evaluate(() => localStorage.setItem("flood-chat-log", '["Minh chứng chat cũ"]'));
  await page.reload();
  await expect(page.locator(".leaflet-container")).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem("flood-chat-log"))).toBeNull();

  const chatRequests: unknown[] = [];
  await page.route("**/api/chat", async route => {
    chatRequests.push(route.request().postDataJSON());
    await route.fulfill({ json: { ok: true, text: "Phản hồi QA đã giả lập." } });
  });
  const chatButton = page.getByRole("button", { name: "Mở trợ lý chat" });
  const closeChat = page.getByRole("button", { name: "Đóng chat" });
  await chatButton.click();
  const consent = page.getByRole("checkbox", { name: "Cho phép gửi câu hỏi này đến Gemini" });
  const question = "Vì sao đường hay ngập?";
  const chatInput = page.getByRole("textbox", { name: "Nhập câu hỏi" });
  const sendChat = page.locator("form").filter({ has: chatInput }).getByRole("button", { name: "Gửi", exact: true });
  await expect(consent).not.toBeChecked();
  await chatInput.fill(question);
  await sendChat.click();
  await expect(page.getByText(question, { exact: true })).toBeVisible();
  await expect(consent).toBeEnabled();
  expect(chatRequests).toHaveLength(0);

  await consent.check();
  await chatInput.fill(question);
  await sendChat.click();
  await expect(page.getByText("Phản hồi QA đã giả lập.", { exact: true })).toBeVisible();
  expect(chatRequests).toEqual([{
    consent: true,
    question,
    intent: expect.any(String),
    visibleReports: expect.any(String),
    severeReports: expect.any(String),
  }]);
  await expect(consent).not.toBeChecked();
  await consent.check();
  await closeChat.click();
  await chatButton.click();
  await expect(consent).not.toBeChecked();
  await expect(page.getByRole("button", { name: "Tải log" })).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("flood-chat-log"))).toBeNull();
  await closeChat.click();
  await page.unroute("**/api/chat");

  await page.getByRole("button",{name:"Mua nhanh",exact:true}).click();
  await expect(page.getByText("Mua nhanh",{exact:true})).toBeVisible();
  await page.getByRole("button",{name:/^Điểm ngập/}).click();
  await page.route("**/api/reports?*",route=>route.fulfill({status:503,contentType:"application/json",body:JSON.stringify({error:"QA service unavailable"})}));
  await page.getByRole("button",{name:"Tạm dừng",exact:true}).click();
  await page.getByRole("button",{name:"Bật lại",exact:true}).click();
  await expect(page.getByText("Mất kết nối",{exact:true})).toBeVisible();
  await page.unroute("**/api/reports?*");
  await page.getByRole("button",{name:"Thử lại",exact:true}).click();
  await expect(page.getByText("Trực tiếp",{exact:true})).toBeVisible();
  // Create through the authenticated API, then verify editing/deletion using the UI.
  const headers = { origin: new URL(page.url()).origin };
  const response=await page.request.post("/api/reports",{headers,data:{address,latitude:10.75,longitude:106.64,waterLevelCm:20}});
  expect(response.status()).toBe(201);
  const {report}=await response.json();
  try {
    await page.reload();
    await page.getByText(address,{exact:true}).first().click();
    await page.getByRole("button",{name:"Sửa báo cáo",exact:true}).click();
    await page.getByLabel("Tên đường / địa điểm",{exact:false}).fill(address+" updated");
    await page.getByRole("button",{name:"Lưu thay đổi",exact:true}).click();
    await page.reload();
    await expect(page.getByText(address+" updated",{exact:true}).first()).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    const deletion=await page.request.delete("/api/reports/"+report.id,{headers});
    expect(deletion.status()).toBe(204);
  }
});
