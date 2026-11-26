import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 45_000,
  use: { baseURL: process.env.E2E_BASE_URL || "http://localhost:3111", trace: "retain-on-failure", reducedMotion: "reduce" },
  reporter: [["list"], ["html", { outputFolder: "../output/m3/playwright", open: "never" }]],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
