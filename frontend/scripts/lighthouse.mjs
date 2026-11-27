import lighthouse from "lighthouse";
import { chromium } from "@playwright/test";
import { createServer } from "node:net";
import { mkdir, writeFile, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";

const url = process.env.LIGHTHOUSE_URL || "http://localhost:3111/login";
const target = new URL(url);
const localTarget = ["localhost", "127.0.0.1", "[::1]"].includes(target.hostname);
const authenticated = process.env.LIGHTHOUSE_AUTH === "true";
const isCI = process.env.CI === "true";
if ((authenticated || isCI) && !localTarget) {
  throw new Error("Authenticated and CI Lighthouse audits require a loopback QA target.");
}
const output = resolve(process.env.LIGHTHOUSE_OUTPUT || "../output/m3/lighthouse-local-login");
const server = createServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
await new Promise(resolve => server.close(resolve));
const profile = await mkdtemp(resolve(tmpdir(), "flood-lighthouse-"));
const browser = await chromium.launchPersistentContext(profile, { headless: true, args: [`--remote-debugging-port=${port}`] });
try {
  if (authenticated) {
    const { origin } = target;
    const signup = await browser.request.post(origin + "/api/auth/sign-up/email", {
      headers: { origin },
      data: { name: "Lighthouse QA", email: "lh-" + randomUUID() + "@example.test", password: randomUUID() },
    });
    if (!signup.ok()) throw new Error("Could not create a local Lighthouse session.");
  }
  const result = await lighthouse(url, {
    port, output: ["html", "json"], logLevel: "error",
    disableStorageReset: authenticated,
  });
  if (!result || result.lhr.runtimeError) throw new Error(result?.lhr.runtimeError?.message || "Lighthouse did not complete");
  const destination = new URL(result.lhr.finalDisplayedUrl);
  if (isCI && destination.origin !== target.origin) {
    throw new Error("A CI Lighthouse audit left its loopback QA origin.");
  }
  if (authenticated && (destination.origin !== target.origin || destination.pathname !== target.pathname)) {
    throw new Error("The authenticated audit was redirected away from the requested page.");
  }
  await mkdir(resolve(output, ".."), { recursive: true });
  await writeFile(output + ".html", result.report[0]);
  await writeFile(output + ".json", result.report[1]);
  const scores = Object.fromEntries(Object.entries(result.lhr.categories).map(([key,value]) => [key, Math.round(value.score * 100)]));
  console.log(JSON.stringify({ environment: localTarget ? "loopback-qa" : "external", authenticated, scores, fetchTime: result.lhr.fetchTime }));
} finally {
  await browser.close();
  await rm(profile, { recursive: true, force: true });
}
