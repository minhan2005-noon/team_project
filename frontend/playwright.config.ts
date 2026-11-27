import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.E2E_BASE_URL || "http://localhost:3111";
if (process.env.CI === "true" && !["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname)) {
  throw new Error("CI browser tests require a loopback QA target.");
}

export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  timeout: 45_000,
  use: { baseURL, trace: "retain-on-failure", reducedMotion: "reduce" },
  reporter: [["list"], ["html", { outputFolder: "../output/m3/playwright", open: "never" }]],
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
});
