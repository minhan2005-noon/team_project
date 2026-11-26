import test from "node:test";
import assert from "node:assert/strict";
import { contentSecurityPolicy } from "../src/lib/contentSecurityPolicy.ts";

test("production script policy requires a nonce and blocks inline handlers and eval", () => {
  const policy = contentSecurityPolicy("request-nonce", false);
  assert.ok(policy.includes("'nonce-request-nonce'"));
  assert.ok(policy.includes("script-src-attr 'none'"));
  assert.ok(policy.includes("'strict-dynamic'"));
  const scripts = policy.split("; ").find(value => value.startsWith("script-src "));
  assert.equal(scripts.includes("'unsafe-inline'"), false);
  assert.equal(scripts.includes("'unsafe-eval'"), false);
  assert.ok(contentSecurityPolicy("other-nonce", true).includes("'unsafe-eval'"));
});
