import assert from "node:assert/strict";
import test from "node:test";
import {
  SlidingRateLimiter,
  extractContext,
  isSafeExternalUrl,
  sanitizeText,
  verifyInternalSecret,
} from "../src/security.js";
import { decodePhoto } from "../src/photos.js";

test("SSRF guard blocks internal, loopback, metadata, credentialed, and non-standard port URLs", () => {
  const unsafe = [
    "http://127.0.0.1/test.png",
    "http://localhost:3000/img.png",
    "http://169.254.169.254/latest/meta-data/",
    "http://10.0.0.5/secret.jpg",
    "http://192.168.1.1/admin.png",
    "http://172.16.0.12/internal.png",
    "http://[::1]/img.png",
    "http://backend:4000/health",
    "http://ai.internal/score",
    "https://user:pass@example.com/a.png",
    "https://example.com:8443/a.png",
    "http://2130706433/a.png",
    "http://0x7f000001/a.png",
    "ftp://example.com/a.png",
  ];
  for (const url of unsafe) {
    assert.equal(isSafeExternalUrl(url), false, `Expected unsafe URL to be blocked: ${url}`);
  }

  const safe = [
    "",
    "https://salt.tikicdn.com/ts/product/78/63/4f/a49cc3178e565d09ff5c245497573a2e.jpg",
    "https://down-vn.img.susercontent.com/file/vn-11134207-7r98o-lviowr34qj508e",
    "http://cdn.example.com/photo.webp",
  ];
  for (const url of safe) {
    assert.equal(isSafeExternalUrl(url), true, `Expected safe URL to be allowed: ${url}`);
  }
});

test("sanitizeText strips NUL and control characters while keeping Vietnamese text", () => {
  assert.equal(sanitizeText("  Đường Hậu Giang\u0000\u0007  "), "Đường Hậu Giang");
  assert.equal(sanitizeText("Dòng 1\nDòng 2\tOK"), "Dòng 1\nDòng 2\tOK");
});

test("verifyInternalSecret fails closed by default and allows empty only when explicitly opted in", () => {
  assert.throws(() => verifyInternalSecret({ headers: {} }, ""), { status: 503 });
  assert.doesNotThrow(() => verifyInternalSecret({ headers: {} }, "", { allowEmpty: true }));
  assert.throws(() => verifyInternalSecret({ headers: {} }, "top-secret"), { status: 401 });
  assert.throws(() => verifyInternalSecret({ headers: { "x-internal-auth": "wrong" } }, "top-secret"), { status: 401 });
  assert.doesNotThrow(() => verifyInternalSecret({ headers: { "x-internal-auth": "top-secret" } }, "top-secret"));
});

test("SlidingRateLimiter enforces per-policy limits and reports resetSeconds", () => {
  const limiter = new SlidingRateLimiter({ reportCreate: { max: 2, windowMs: 60_000 } });
  assert.equal(limiter.consume("reportCreate", "user-1").allowed, true);
  assert.equal(limiter.consume("reportCreate", "user-1").allowed, true);
  const blocked = limiter.consume("reportCreate", "user-1");
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.resetSeconds >= 1);
  // Different user is unaffected
  assert.equal(limiter.consume("reportCreate", "user-2").allowed, true);
});

test("forwarded IP requires internal authentication and a private proxy peer", () => {
  const viaProxy = extractContext({
    headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.5" },
    socket: { remoteAddress: "172.18.0.3" },
  }, { trustForwarded: true });
  assert.equal(viaProxy.ipAddress, "203.0.113.9");
  const viaLoopback = extractContext({
    headers: { "x-forwarded-for": "203.0.113.9" },
    socket: { remoteAddress: "::ffff:127.0.0.1" },
  }, { trustForwarded: true });
  assert.equal(viaLoopback.ipAddress, "203.0.113.9");
  // Direct public client: a spoofed X-Forwarded-For must be ignored so the
  // pre-auth rate limiter keys on the real peer address.
  const spoofed = extractContext({
    headers: { "x-forwarded-for": "1.2.3.4" },
    socket: { remoteAddress: "203.0.113.77" },
  }, { trustForwarded: true });
  assert.equal(spoofed.ipAddress, "203.0.113.77");
  assert.equal(extractContext({
    headers: { "x-forwarded-for": "1.2.3.4" }, socket: { remoteAddress: "172.18.0.3" },
  }).ipAddress, "172.18.0.3");
  assert.equal(extractContext({
    headers: { "x-forwarded-for": "invalid" }, socket: { remoteAddress: "::ffff:127.0.0.1" },
  }, { trustForwarded: true }).ipAddress, "127.0.0.1");
  assert.equal(extractContext({
    headers: {}, socket: { remoteAddress: "2001:0DB8:0000:0000:0000:0000:0000:0001" },
  }).ipAddress, "2001:db8::1");
});

test("rate limiter bounds new actor state without resetting active limits", () => {
  const limiter = new SlidingRateLimiter({ read: { max: 1, windowMs: 60_000 } }, { maxBuckets: 2 });
  assert.equal(limiter.consume("read", "first").allowed, true);
  assert.equal(limiter.consume("read", "second").allowed, true);
  for (let i = 0; i < 100; i++) assert.equal(limiter.consume("read", "new-" + i).allowed, false);
  assert.equal(limiter.buckets.size, 2);
  assert.equal(limiter.consume("read", "first").allowed, false);
  assert.equal(limiter.consume("mutate", "first").allowed, true);
  limiter.prune(Date.now() + 60_001);
  assert.equal(limiter.consume("read", "new").allowed, true);
});

test("decodePhoto rejects PNG polyglot containing embedded <script> or <svg> anywhere in buffer", async () => {
  const pngHeader = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
  const padding = Buffer.alloc(6000, 0x41);
  const payload = Buffer.from("<script>alert(1)</script>");
  const pngEnd = Buffer.from("49454e44ae426082", "hex");
  const polyglot = Buffer.concat([pngHeader, padding, payload, padding, pngEnd]).toString("base64");
  await assert.rejects(decodePhoto("data:image/png;base64," + polyglot), { status: 415 });
});
