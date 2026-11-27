// Run against the local test stack. The account and report belong to this run.
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const origin = `http://localhost:${process.env.APP_PORT || "3100"}`;
const sessions = "/api/account/sessions";
const reports = "/api/reports";
const run = randomUUID();

async function request(path, status, { method = "GET", cookie, source = origin, site, body } = {}) {
  const headers = new Headers();
  if (source !== null) headers.set("origin", source);
  if (site) headers.set("sec-fetch-site", site);
  if (cookie) headers.set("cookie", cookie);
  const streamed = body instanceof ReadableStream;
  if (body !== undefined) headers.set("content-type", "application/json");
  const result = await fetch(origin + path, {
    method,
    headers,
    body: streamed ? body : JSON.stringify(body),
    duplex: streamed ? "half" : undefined,
    redirect: "manual",
    signal: AbortSignal.timeout(15_000),
  });
  assert.equal(result.status, status, `${method} ${path}`);
  return result;
}

function jsonWithPadding(paddingBytes) {
  const encode = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      controller.enqueue(encode.encode('{"padding":"'));
      controller.enqueue(encode.encode("a".repeat(paddingBytes)));
      controller.enqueue(encode.encode('"}'));
      controller.close();
    },
  });
}

let previousNonce;
for (const path of ["/login", "/register", "/forgot-password", "/gioi-thieu", "/login"]) {
  const response = await request(path, 200);
  const policy = response.headers.get("content-security-policy") || "";
  const nonce = /'nonce-([^']+)'/.exec(policy)?.[1];
  assert.ok(nonce, `Expected a nonce on ${path}`);
  assert.notEqual(nonce, previousNonce);
  previousNonce = nonce;
  assert.ok(!policy.includes("'unsafe-eval'"));
  assert.match(policy, /script-src-attr 'none'/);
  assert.match(response.headers.get("cache-control") || "", /no-store/);
  const scripts = (await response.text()).match(/<script\b[^>]*>/g) || [];
  assert.ok(scripts.length);
  for (const script of scripts) assert.ok(script.includes(`nonce="${nonce}"`), `${path} script must use its response nonce`);
}

const registration = await request("/api/auth/sign-up/email", 200, {
  method: "POST",
  body: { name: "Kiểm thử ranh giới API", email: `qa-security-${run}@example.test`, password: run + "Aa1!" },
});
const cookie = registration.headers.getSetCookie().map(value => value.split(";")[0]).join("; ");
assert.ok(cookie, "Expected a session cookie on signup");

for (const path of [sessions, reports]) {
  for (const rejected of [{ source: null }, { source: "https://untrusted.example" }, { site: "same-site" }]) {
    await request(path, 403, { ...rejected, method: "POST", cookie, body: {} });
  }
}

await request(sessions, 413, { method: "POST", cookie, body: jsonWithPadding(1024) });
await request(reports, 413, { method: "POST", cookie, body: jsonWithPadding(3 * 1024 * 1024) });
await request(sessions, 200, { method: "POST", cookie, site: "same-origin", body: { action: "revoke-others" } });

const photoData = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAcAAAADCAIAAADQoYKSAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAAEUlEQVQImWMQWm2CiRhIEAUAifsTxpUauvAAAAAASUVORK5CYII=";
const created = await request(reports, 201, {
  method: "POST", cookie, site: "same-origin",
  body: { address: `Điểm kiểm thử ${run}`, latitude: 10.75, longitude: 106.65, waterLevelCm: 20, photoData },
});
const { report } = await created.json();
await request(`${reports}/${report.id}`, 403, { method: "DELETE", cookie, source: null });
const photo = await request(report.photoUrl, 200, { cookie });
assert.equal(photo.headers.get("content-type"), "image/png");
assert.equal(photo.headers.get("content-disposition"), "inline");
assert.equal(photo.headers.get("cross-origin-resource-policy"), "same-origin");
assert.match(photo.headers.get("content-security-policy") || "", /(?:^|[;,]\s*)sandbox(?:[;,]|$)/);
await photo.arrayBuffer();
await request(`${reports}/${report.id}`, 204, { method: "DELETE", cookie, site: "same-origin" });
console.log("PASS mutation origin, streamed body limits, report photo headers and authorized deletion");
