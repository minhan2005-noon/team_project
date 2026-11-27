// Run against the local Compose test stack. Each run uses its own accounts.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";

const origin = `http://localhost:${process.env.APP_PORT || "3100"}`;
const inbox = `http://localhost:${process.env.MAILPIT_PORT || "8025"}`;
const run = randomUUID();
const password = randomUUID() + "Aa1!";
const photo = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAcAAAADCAIAAADQoYKSAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMQWm2CiRhIEAUAifsTxpUauvAAAAAASUVORK5CYII=", "base64");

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

async function account(role) {
  const email = `qa-${role}-${run}@example.test`;
  const response = await api("/api/auth/sign-up/email", { method: "POST", body: { name: "Kiểm thử " + role, email, password } });
  const cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert.ok(cookie, "Expected a session cookie on signup");
  return { email, cookie };
}

async function signIn(email, password) {
  const response = await api("/api/auth/sign-in/email", { method: "POST", body: { email, password } });
  const cookie = response.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
  assert.ok(cookie, "Expected a session cookie on sign-in");
  return { email, cookie };
}

const sessionPath = "/api/account/sessions";
async function sessionsOf(user) {
  return (await (await api(sessionPath, { user })).json()).sessions;
}

const collection = "/api/reports";
const guest = await api(collection, { status: 401 });
assert.match(guest.headers.get("content-type"), /json/);
const owner = await account("owner");
const first = await account("first");
const second = await account("second");

await api(sessionPath, { status: 401 });
const ownerPhone = await signIn(owner.email, password);
const ownerTablet = await signIn(owner.email, password);
const ownSessions = await sessionsOf(owner);
assert.equal(ownSessions.length, 3);
assert.equal(ownSessions.filter(session => session.isCurrent).length, 1);
assert.ok(ownSessions.every(session => !Object.hasOwn(session, "token") && !Object.hasOwn(session, "ipAddress")));
await api("/api/auth/list-sessions", { user: owner, status: 404 });
const foreignSession = (await sessionsOf(first)).find(session => session.isCurrent);
await api(sessionPath, { method: "POST", user: owner, body: { action: "revoke", sessionId: foreignSession.id }, status: 404 });
await api(sessionPath, { method: "POST", user: owner, body: { action: "revoke", sessionId: ownSessions[0].id }, status: 400 });
const phoneSession = (await sessionsOf(ownerPhone)).find(session => session.isCurrent);
await api(sessionPath, { method: "POST", user: owner, body: { action: "revoke", sessionId: phoneSession.id }, status: 200 });
await api(sessionPath, { user: ownerPhone, status: 401 });
assert.equal((await sessionsOf(ownerTablet)).length, 2);
await api(sessionPath, { method: "POST", user: owner, body: { action: "revoke-others" }, status: 200 });
await api(collection, { user: ownerTablet, status: 401 });
assert.deepEqual((await sessionsOf(owner)).map(session => session.id), [ownSessions[0].id]);
assert.equal((await sessionsOf(first))[0].id, foreignSession.id);
console.log("PASS private session list, individual and bulk revocation");

await delay(10500); // Respect the auth service's per-IP signup rate limit.
const third = await account("third");
const reader = await account("reader");
console.log("PASS sign-up, session cookies and anonymous access control");

const form = { address: "Điểm kiểm thử " + run, latitude: 10.747, longitude: 106.635, waterLevelCm: 20,
  photoData: "data:image/png;base64," + photo.toString("base64"), description: "Dữ liệu kiểm thử tự động" };
async function report(path, method, user, body) {
  const result = await api(path, { method, user, body });
  return (await result.json()).report;
}
const original = await report(collection, "POST", owner, form);
const path = collection + "/" + original.id;
assert.equal(original.isOwner, true);
assert.equal(original.hidden, false);
assert.ok(Number.isFinite(original.trustScore));
assert.equal(original.duplicatePhoto, false);
const fetched = await api(original.photoUrl, { user: reader });
assert.equal(fetched.headers.get("content-type"), "image/png");
const servedPhoto = Buffer.from(await fetched.arrayBuffer());
assert.deepEqual(servedPhoto.subarray(0, 8), photo.subarray(0, 8));
assert.equal(servedPhoto.readUInt32BE(16), photo.readUInt32BE(16));
assert.equal(servedPhoto.readUInt32BE(20), photo.readUInt32BE(20));
const twin = await report(collection, "POST", first, { ...form, address: "Ảnh trùng " + run });
assert.equal(twin.duplicatePhoto, true);
assert.equal((await report(path, "GET", owner)).duplicatePhoto, true);
await api(collection + "/" + twin.id, { method: "DELETE", user: first, status: 204 });
const edited = await report(path, "PATCH", owner, { waterLevelCm: 24 });
assert.equal(edited.waterLevelCm, 24);
assert.equal(edited.duplicatePhoto, false);
assert.equal(edited.photoUrl, original.photoUrl);
await api(path, { method: "PATCH", user: reader, body: { waterLevelCm: 9 }, status: 403 });
const page = await (await api(collection + "?limit=1", { user: reader })).json();
assert.ok(page.reports.some(item => item.id === original.id));
console.log("PASS report CRUD, photo storage, duplicate detection and ownership");

const vote = path + "/verification";
const confirmed = await report(vote, "POST", first, { verdict: "DUNG" });
assert.equal(confirmed.confirmCount, 1);
assert.ok(confirmed.trustScore > original.trustScore);
await api(vote, { method: "POST", user: first, body: { verdict: "DUNG" }, status: 409 });
await report(vote, "PATCH", first, { verdict: "SAI" });
await report(vote, "POST", second, { verdict: "SAI" });
const disputed = await report(vote, "POST", third, { verdict: "SAI" });
assert.equal(disputed.hidden, true);
await api(path, { user: reader, status: 404 });
const disputedList = await (await api(collection + "?includeDisputed=true", { user: reader })).json();
assert.ok(disputedList.reports.some(item => item.id === original.id && item.hidden === true));
assert.equal((await report(path + "?includeDisputed=true", "GET", reader)).hidden, true);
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
const insights = await (await api(collection + "/insights", { user: reader })).json();
assert.ok(["LOW", "MODERATE", "HIGH", "CRITICAL"].includes(insights.riskLevel));
const shopData = await (await api("/api/shop", { user: reader })).json();
assert.ok(shopData.products.length > 0);
const prod = shopData.products[0];
const hold = await (await api("/api/shop/reservations", { method: "POST", user: reader, body: { productId: prod.id }, status: 201 })).json();
assert.ok(hold.reservation.code.startsWith("RSV-"));
await api("/api/shop/reservations", { method: "POST", user: reader, body: { productId: prod.id }, status: 409 });
await api(`/api/shop/reservations/${hold.reservation.id}`, { method: "DELETE", user: reader, status: 204 });
const ownerAudit = await (await api("/api/audit", { user: owner })).json();
assert.ok(ownerAudit.logs.some(l => l.action === "SECURITY_SSRF_BLOCK"));
const blockedAudit = await (await api("/api/audit?action=SECURITY_SSRF_BLOCK&status=BLOCKED&limit=1", { user: owner })).json();
assert.equal(blockedAudit.logs.length, 1);
assert.equal(blockedAudit.logs[0].action, "SECURITY_SSRF_BLOCK");
assert.deepEqual(blockedAudit.summary, ownerAudit.summary);
await api("/api/audit?limit=0", { user: owner, status: 400 });
console.log("PASS comments, resolve, AI insights, shop 30-min hold, SSRF guard and audit log");

await api(path, { method: "DELETE", user: owner, status: 204 });
await api(path, { user: owner, status: 404 });
console.log("PASS verification, AI hiding, vote withdrawal and deletion");

const ownerBeforeReset = await signIn(owner.email, password);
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
await api(collection, { user: owner, status: 401 });
await api(sessionPath, { user: ownerBeforeReset, status: 401 });
await api("/api/auth/sign-in/email", { method: "POST", body: { email: owner.email, password }, status: 401 });
const ownerAfterReset = await signIn(owner.email, newPassword);
assert.equal((await sessionsOf(ownerAfterReset)).length, 1);
assert.equal((await sessionsOf(first))[0].id, foreignSession.id);
console.log("PASS local SMTP delivery, OTP reset, prior session revocation and sign-in");
