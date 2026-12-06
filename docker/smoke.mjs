// Run against the local Compose test stack. Each run uses its own accounts.
import assert from "node:assert/strict";
import { randomBytes, randomUUID, scryptSync } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";

const origin = `http://localhost:${process.env.APP_PORT || "3100"}`;
const inbox = `http://localhost:${process.env.MAILPIT_PORT || "8025"}`;
const run = randomUUID();
const password = randomUUID() + "Aa1!";
const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");

async function api(path, { method = "GET", body, user, status } = {}) {
  const headers = { origin };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (user?.cookie) headers.cookie = user.cookie;
  const response = await fetch(origin + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual", signal: AbortSignal.timeout(15000),
  });
  if (status === undefined ? !response.ok : response.status !== status) {
    throw new Error(`${method} ${path} returned ${response.status}`);
  }
  return response;
}

const collection = "/api/reports";
// Ban do cong khai (02/12/2026): xem danh sach bao cao khong can dang nhap.
const guest = await api(collection, { status: 200 });
assert.match(guest.headers.get("content-type"), /json/);
const guestList = await guest.json();
assert.ok(Array.isArray(guestList.reports));
console.log("PASS public map: anonymous read of report list");

// Dang ky mo da dong (disableSignUp, 02/12/2026) nen khong tao tai khoan
// qua /api/auth/sign-up/email duoc nua (Better Auth tra 400
// EMAIL_PASSWORD_SIGN_UP_DISABLED). Tai khoan kiem thu duoc tao san trong
// DB kiem thu — cung cach backend test chen user truc tiep vao DB — roi
// dang nhap lay cookie phien nhu nguoi dung that.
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
  const env = await readFile(new URL("../.env", import.meta.url), "utf8").catch(() => "");
  const line = env.split("\n").map(value => value.trim())
    .find(value => value.startsWith("POSTGRES_PASSWORD="));
  const value = line?.slice("POSTGRES_PASSWORD=".length).trim().replace(/^["']|["']$/g, "");
  assert.ok(value, "Can POSTGRES_PASSWORD trong moi truong hoac file .env o thu muc goc");
  return value;
}

async function seedAccounts() {
  const require = createRequire(import.meta.url);
  let pg;
  try {
    pg = require("../backend/node_modules/pg");
  } catch {
    throw new Error("Khong thay pg: chay `npm ci` trong backend/ truoc khi chay smoke test.");
  }
  const pool = new pg.Pool({
    host: "127.0.0.1",
    port: Number(process.env.TEST_DB_PORT || "55432"),
    user: "flood",
    password: await testDbPassword(),
    database: "flood",
  });
  // Cot banned/banReason/banExpires/impersonatedBy do migration
  // public_reports_admin.sql tao (compose chay file nay luc khoi dong);
  // tai khoan ADMIN de duyet bao cao + xem thong ke/nhat ky.
  const roles = { owner: "MEMBER", first: "MEMBER", second: "MEMBER", third: "MEMBER", reader: "MEMBER", admin: "ADMIN" };
  const seeded = {};
  try {
    const hash = hashPassword(password);
    for (const [role, dbRole] of Object.entries(roles)) {
      const id = randomUUID();
      const email = `qa-${role}-${run}@example.test`;
      await pool.query(
        'INSERT INTO "user" (id, name, email, "emailVerified", role, "createdAt", "updatedAt") VALUES ($1, $2, $3, true, $4, now(), now())',
        [id, "Kiểm thử " + role, email, dbRole],
      );
      await pool.query(
        'INSERT INTO "account" (id, "accountId", "providerId", "userId", password, "createdAt", "updatedAt") VALUES ($1, $2, \'credential\', $3, $4, now(), now())',
        [randomUUID(), id, id, hash],
      );
      seeded[role] = email;
    }
  } finally {
    await pool.end();
  }
  return seeded;
}

const seededEmails = await seedAccounts();

// Better Auth gioi han rieng cho /sign-in/*: toi da 3 lan dang nhap moi
// 10 giay cho moi IP (special rule mac dinh cua better-auth, ghi de gioi
// han chung window 60 / max 60 o frontend/src/lib/auth.ts; bucket tinh
// theo IP + duong dan). Neu gap 429 thi doi qua cua so 10 giay roi thu
// lai — khong sua gioi han production, chi cho smoke test cho doi.
async function signIn(email, plainPassword) {
  let lastError;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await api("/api/auth/sign-in/email", { method: "POST", body: { email, password: plainPassword } });
    } catch (error) {
      lastError = error;
      if (!String(error.message).includes("returned 429") || attempt === 2) throw error;
      console.log(`Sign-in ${email} bi gioi han 429, doi 11 giay roi thu lai (lan ${attempt + 2}/3)`);
      await delay(11_000);
    }
  }
  throw lastError;
}

async function account(role) {
  const response = await signIn(seededEmails[role], password);
  const cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert.ok(cookie, "Expected a session cookie on sign-in");
  return { email: seededEmails[role], cookie };
}

// Dang nhap 6 tai khoan lien nhau se vuot gioi han 3 lan / 10 giay o tren
// (tai khoan thu 4 bi 429), nen chia thanh nhom 3 va nghi 11 giay giua
// cac nhom — vuot cua so 10 giay nen bo dem quay ve 0.
const signInRoles = ["owner", "first", "second", "third", "reader", "admin"];
const accounts = {};
for (let i = 0; i < signInRoles.length; i += 3) {
  if (i > 0) await delay(11_000);
  for (const role of signInRoles.slice(i, i + 3)) {
    accounts[role] = await account(role);
  }
}
const { owner, first, second, third, reader, admin } = accounts;
console.log("PASS test accounts seeded in DB and signed in");

const form = { address: "Điểm kiểm thử " + run, latitude: 10.747, longitude: 106.635, waterLevelCm: 20,
  photoData: "data:image/png;base64," + photo.toString("base64"), description: "Dữ liệu kiểm thử tự động" };
async function report(path, method, user, body) {
  const result = await api(path, { method, user, body });
  return (await result.json()).report;
}
const original = await report(collection, "POST", owner, form);
const path = collection + "/" + original.id;
const vote = path + "/verification";
assert.equal(original.isOwner, true);
assert.equal(original.hidden, false);
assert.ok(Number.isFinite(original.trustScore));
assert.equal(original.duplicatePhoto, false);
// Hang doi duyet (02/12/2026): bao moi la PENDING, chua hien cong khai.
assert.equal(original.status, "PENDING");
const publicList = await (await api(collection)).json();
assert.ok(!publicList.reports.some(item => item.id === original.id));
await api(path, { status: 404 });
await api(original.photoUrl, { user: reader, status: 404 });
await api(vote, { method: "POST", user: first, body: { verdict: "DUNG" }, status: 403 });
// Quan tri vien duyet thi bao moi hien cong khai.
const approved = await report(path + "/resolve", "PATCH", admin, { status: "ACTIVE" });
assert.equal(approved.status, "ACTIVE");
const fetched = await api(original.photoUrl, { user: reader });
assert.equal(fetched.headers.get("content-type"), "image/png");
assert.deepEqual(Buffer.from(await fetched.arrayBuffer()), photo);
const twin = await report(collection, "POST", first, { ...form, address: "Ảnh trùng " + run });
assert.equal(twin.duplicatePhoto, true);
assert.equal(twin.status, "PENDING");
assert.equal((await report(path, "GET", owner)).duplicatePhoto, true);
await api(collection + "/" + twin.id, { method: "DELETE", user: first, status: 204 });
const edited = await report(path, "PATCH", owner, { waterLevelCm: 24 });
assert.equal(edited.waterLevelCm, 24);
assert.equal(edited.duplicatePhoto, false);
assert.equal(edited.photoUrl, original.photoUrl);
await api(path, { method: "PATCH", user: reader, body: { waterLevelCm: 9 }, status: 403 });
const page = await (await api(collection + "?limit=1", { user: reader })).json();
assert.ok(page.reports.some(item => item.id === original.id));
console.log("PASS report CRUD, approval queue, photo storage, duplicate detection and ownership");

const confirmed = await report(vote, "POST", first, { verdict: "DUNG" });
assert.equal(confirmed.confirmCount, 1);
assert.ok(confirmed.trustScore > original.trustScore);
await api(vote, { method: "POST", user: first, body: { verdict: "DUNG" }, status: 409 });
await report(vote, "PATCH", first, { verdict: "SAI" });
await report(vote, "POST", second, { verdict: "SAI" });
const disputed = await report(vote, "POST", third, { verdict: "SAI" });
assert.equal(disputed.hidden, true);
await api(path, { user: reader, status: 404 });
// A2 (06/12/2026): ?includeDisputed=true chi mo bao an cho quan tri vien;
// nguoi thuong gui tham so nay cung khong thay bao an.
const disputedList = await (await api(collection + "?includeDisputed=true", { user: reader })).json();
assert.ok(!disputedList.reports.some(item => item.id === original.id));
await api(path + "?includeDisputed=true", { user: reader, status: 404 });
// Quan tri vien van thay bao an voi tham so nay.
const adminDisputedList = await (await api(collection + "?includeDisputed=true", { user: admin })).json();
assert.ok(adminDisputedList.reports.some(item => item.id === original.id && item.hidden === true));
assert.equal((await report(path + "?includeDisputed=true", "GET", admin)).hidden, true);
// Break hidden-report deadlock: a new voter can vote DUNG on a disputed report to help restore visibility
const rescued = await report(vote, "POST", reader, { verdict: "DUNG" });
assert.equal(rescued.hidden, false);
await report(vote, "DELETE", reader);
assert.equal((await report(path, "GET", owner)).hidden, true);
await report(vote, "DELETE", third);
assert.equal((await report(path, "GET", reader)).hidden, false);

// Security: SSRF guard blocks metadata / loopback photo URLs
await api(collection, {
  method: "POST",
  user: owner,
  body: { address: "SSRF check", latitude: 10.75, longitude: 106.65, waterLevelCm: 20, photoUrl: "http://169.254.169.254/latest/meta-data/" },
  status: 400,
});

// Comments + Resolve lifecycle
const commentCreated = await (await api(path + "/comments", { method: "POST", user: reader, body: { content: "Nước rút bớt" }, status: 201 })).json();
assert.equal(commentCreated.comment.content, "Nước rút bớt");
await api(path + `/comments/${commentCreated.comment.id}`, { method: "DELETE", user: first, status: 403 });
await api(path + `/comments/${commentCreated.comment.id}`, { method: "DELETE", user: reader, status: 204 });
const resolved = await report(path + "/resolve", "PATCH", owner, { status: "RESOLVED" });
assert.equal(resolved.status, "RESOLVED");

// AI Insights + Shop 30-min atomic reservation + Audit log
// Thong ke va nhat ky chi quan tri vien (dot cong khai 02/12/2026).
await api(collection + "/insights", { user: reader, status: 403 });
const insights = await (await api(collection + "/insights", { user: admin })).json();
assert.ok(["LOW", "MODERATE", "HIGH", "CRITICAL"].includes(insights.riskLevel));
const shopData = await (await api("/api/shop", { user: reader })).json();
assert.ok(shopData.products.length > 0);
const prod = shopData.products[0];
const hold = await (await api("/api/shop/reservations", { method: "POST", user: reader, body: { productId: prod.id }, status: 201 })).json();
assert.ok(hold.reservation.code.startsWith("RSV-"));
await api("/api/shop/reservations", { method: "POST", user: reader, body: { productId: prod.id }, status: 409 });
await api(`/api/shop/reservations/${hold.reservation.id}`, { method: "DELETE", user: reader, status: 204 });
await api("/api/audit", { user: owner, status: 403 });
const ownerAudit = await (await api("/api/audit", { user: admin })).json();
assert.ok(ownerAudit.logs.some(l => l.action === "SECURITY_SSRF_BLOCK"));
console.log("PASS comments, resolve, AI insights, shop 30-min hold, SSRF guard and audit log");

await api(path, { method: "DELETE", user: owner, status: 204 });
await api(path, { user: owner, status: 404 });
console.log("PASS verification, AI hiding, vote withdrawal and deletion");

await api("/api/auth/email-otp/request-password-reset", { method: "POST", body: { email: owner.email } });
let otp;
for (let attempt = 0; attempt < 20 && !otp; attempt++) {
  const message = await fetch(inbox + "/view/latest.txt?query=" + encodeURIComponent("to:" + owner.email), { signal: AbortSignal.timeout(5000) });
  if (message.ok) otp = (await message.text()).match(/\b\d{6}\b/)?.[0];
  if (!otp) await delay(500);
}
assert.ok(otp, "Expected an OTP in the local test inbox");
const newPassword = randomUUID() + "Bb2!";
await api("/api/auth/email-otp/check-verification-otp", { method: "POST", body: { email: owner.email, type: "forget-password", otp } });
await api("/api/auth/email-otp/reset-password", { method: "POST", body: { email: owner.email, password: newPassword, otp } });
const login = await signIn(owner.email, newPassword);
assert.ok(login.headers.getSetCookie().length);
console.log("PASS local SMTP delivery, OTP check, password reset and sign-in");
