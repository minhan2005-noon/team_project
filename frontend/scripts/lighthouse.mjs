import lighthouse from "lighthouse";
import { chromium } from "@playwright/test";
import { createServer } from "node:net";
import { mkdir, readFile, writeFile, mkdtemp, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { tmpdir } from "node:os";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import pg from "pg";

const { Pool } = pg;

const url = process.env.LIGHTHOUSE_URL || "http://localhost:3111/login";
const output = resolve(process.env.LIGHTHOUSE_OUTPUT || "../output/m3/lighthouse-local-login");
const server = createServer();
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const port = server.address().port;
await new Promise(resolve => server.close(resolve));
const profile = await mkdtemp(resolve(tmpdir(), "flood-lighthouse-"));
const browser = await chromium.launchPersistentContext(profile, { headless: true, args: [`--remote-debugging-port=${port}`] });

// Dang ky mo da dong (disableSignUp, 02/12/2026) nen khong tao tai khoan
// qua /api/auth/sign-up/email duoc nua (Better Auth tra 400). Tai khoan
// kiem thu duoc tao san trong DB kiem thu — cung cach docker/smoke.mjs
// chen user truc tiep vao DB — roi dang nhap lay phien nhu nguoi dung that.
// Mat khau bam dung dinh dang Better Auth (@better-auth/utils/password:
// scrypt N=16384 r=16 p=1, khoa 64 byte, luu "salt:hash" hex).
function hashPassword(plain) {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(plain.normalize("NFKC"), salt, 64, {
    N: 16384, r: 16, p: 1, maxmem: 128 * 16384 * 16 * 2,
  });
  return `${salt}:${key.toString("hex")}`;
}

async function testDbPassword() {
  if (process.env.POSTGRES_PASSWORD) return process.env.POSTGRES_PASSWORD;
  const env = await readFile(new URL("../../.env", import.meta.url), "utf8").catch(() => "");
  const line = env.split("\n").map(value => value.trim())
    .find(value => value.startsWith("POSTGRES_PASSWORD="));
  const value = line?.slice("POSTGRES_PASSWORD=".length).trim().replace(/^["']|["']$/g, "");
  if (!value) throw new Error("Can POSTGRES_PASSWORD trong moi truong hoac file .env o thu muc goc");
  return value;
}

// Tai khoan thanh vien thuong (MEMBER) — dung vai tro cua tai khoan moi
// dang ky truoc day: do luong trang ban do khi da dang nhap, khong phai
// trang quan tri.
async function seedAccount(email, password) {
  const pool = new Pool({
    host: "127.0.0.1",
    port: Number(process.env.TEST_DB_PORT || "55432"),
    user: "flood",
    password: await testDbPassword(),
    database: "flood",
  });
  try {
    const id = randomUUID();
    await pool.query(
      'INSERT INTO "user" (id, name, email, "emailVerified", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, true, $4, now(), now())',
      [id, "Lighthouse QA", email, "MEMBER"],
    );
    await pool.query(
      'INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") VALUES ($1, $2, \'credential\', $3, $4, now(), now())',
      [randomUUID(), id, id, hashPassword(password)],
    );
  } finally {
    await pool.end();
  }
}

// Better Auth gioi han rieng cho /sign-in/*: toi da 3 lan dang nhap moi
// 10 giay cho moi IP. Script nay chi dang nhap 1 lan (lan dang nhap gan
// nhat cua smoke test va e2e da cach nhieu phut), nhung van cho doi qua
// cua so 10 giay neu gap 429 — giong docker/smoke.mjs.
async function signIn(request, origin, email, password) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await request.post(origin + "/api/auth/sign-in/email", {
      headers: { origin },
      data: { email, password },
    });
    if (response.ok()) return response;
    if (response.status() !== 429 || attempt === 2) return response;
    console.log(`Sign-in bi gioi han 429, doi 11 giay roi thu lai (lan ${attempt + 2}/3)`);
    await delay(11_000);
  }
  throw new Error("Sign-in retry loop ended unexpectedly");
}

try {
  if (process.env.LIGHTHOUSE_AUTH === "true") {
    const origin = new URL(url).origin;
    if (!["localhost", "127.0.0.1"].includes(new URL(url).hostname)) {
      throw new Error("Automatic QA account creation is restricted to localhost.");
    }
    const email = "lh-" + randomUUID() + "@example.test";
    const password = randomUUID();
    await seedAccount(email, password);
    const signin = await signIn(browser.request, origin, email, password);
    if (!signin.ok()) throw new Error("Could not create a local Lighthouse session.");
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
