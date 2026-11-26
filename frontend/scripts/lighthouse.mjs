import lighthouse from "lighthouse";
import { chromium } from "@playwright/test";
import { createServer } from "node:net";
import { mkdir, writeFile, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

const url = process.env.LIGHTHOUSE_URL || "http://localhost:3111/login";
const output = resolve(process.env.LIGHTHOUSE_OUTPUT || "../output/m3/lighthouse-local-login");
const server = createServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
await new Promise(resolve => server.close(resolve));
const profile = await mkdtemp(resolve(tmpdir(), "flood-lighthouse-"));
const browser = await chromium.launchPersistentContext(profile, { headless: true, args: [`--remote-debugging-port=${port}`] });
try {
  if (process.env.LIGHTHOUSE_AUTH === "true") {
    const origin = new URL(url).origin;
    if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      throw new Error("Automatic QA account creation is restricted to localhost.");
    }
    const signup = await browser.request.post(origin + "/api/auth/sign-up/email", {
      headers: { origin },
      data: { name: "Lighthouse QA", email: "lh-" + randomUUID() + "@example.test", password: randomUUID() },
    });
    if (!signup.ok()) throw new Error("Could not create a local Lighthouse session.");
  }
  const result = await lighthouse(url, {
    port, output: ["html", "json"], logLevel: "error",
    disableStorageReset: process.env.LIGHTHOUSE_AUTH === "true",
  });
  if (!result || result.lhr.runtimeError) throw new Error(result?.lhr.runtimeError?.message || "Lighthouse did not complete");
  if (process.env.LIGHTHOUSE_AUTH === "true" &&
      new URL(result.lhr.finalDisplayedUrl).pathname !== new URL(url).pathname) {
    throw new Error("The authenticated audit was redirected away from the requested page.");
  }
  await mkdir(resolve(output, ".."), { recursive: true });
  await writeFile(output + ".html", result.report[0]);
  await writeFile(output + ".json", result.report[1]);
  const scores = Object.fromEntries(Object.entries(result.lhr.categories).map(([key,value]) => [key, Math.round(value.score * 100)]));
  console.log(JSON.stringify({ url: result.lhr.finalDisplayedUrl, scores, fetchTime: result.lhr.fetchTime }));
} finally {
  await browser.close();
  await rm(profile, { recursive: true, force: true });
}
