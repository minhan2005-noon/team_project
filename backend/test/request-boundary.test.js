import test from "node:test";
import assert from "node:assert/strict";
import { createApi } from "../src/app.js";

test("proxy users have independent limits and invalid credentials cannot skip the peer limit", async t => {
  const server = createApi({
    pool: { query: async () => ({ rows: [], rowCount: 0 }) },
    internalSecret: "test-internal-secret",
    rateLimits: { ipPreAuth: { max: 1, windowMs: 60_000 }, read: { max: 1, windowMs: 60_000 } },
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const url = `http://127.0.0.1:${server.address().port}/api/not-found`;
  let forwardedIp = 1;
  async function request(user, secret) {
    const response = await fetch(url, { headers: {
      "x-authenticated-user-id": user,
      "x-internal-auth": secret,
      "x-forwarded-for": `203.0.113.${forwardedIp++}`,
    } });
    await response.json();
    return response;
  }
  assert.equal((await request("user-a", "test-internal-secret")).status, 404);
  assert.equal((await request("user-b", "test-internal-secret")).status, 404);
  assert.equal((await request("user-a", "test-internal-secret")).status, 429);
  assert.equal((await request("forged-a", "invalid-secret")).status, 401);
  const blocked = await request("forged-b", "invalid-secret");
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
});
