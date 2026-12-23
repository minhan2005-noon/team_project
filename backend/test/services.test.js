import test from "node:test";
import assert from "node:assert/strict";
import { withScores } from "../src/services.js";

test("withScores forwards onsiteConfirmCount and onsiteClearedCount and preserves scoreBreakdown", async () => {
  const originalFetch = globalThis.fetch;
  let capturedBody = null;
  globalThis.fetch = async (_url, init) => {
    capturedBody = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({
        results: [
          {
            id: "r1",
            trustScore: 3.5,
            hidden: false,
            confidenceLevel: "HIGH",
            riskFlags: ["ONSITE_CONFIRMED"],
            aiReason: "Model huấn luyện",
            nearbyCount: 0,
            authorReputation: "NEW",
            scoreBreakdown: { engine: "ml", onsiteBonus: 0.5 },
          },
        ],
      }),
    };
  };
  try {
    const out = await withScores(
      "http://ai.local:8000",
      [
        {
          id: "r1",
          confirmCount: 2,
          disputeCount: 0,
          createdAt: "2026-11-26T10:00:00Z",
          waterLevelCm: 30,
          onsiteConfirmCount: 2,
          onsiteClearedCount: 0,
        },
      ],
      "secret",
    );
    assert.equal(capturedBody.reports[0].onsiteConfirmCount, 2);
    assert.equal(capturedBody.reports[0].onsiteClearedCount, 0);
    assert.equal(out[0].aiFallback, false);
    assert.equal(out[0].scoreBreakdown.engine, "ml");
    assert.deepEqual(out[0].riskFlags, ["ONSITE_CONFIRMED"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("withScores local fallback mirrors ONSITE_CONFIRMED and ONSITE_CLEARED_SIGNAL", async () => {
  const out = await withScores("http://127.0.0.1:9", [
    {
      id: "r2",
      confirmCount: 1,
      disputeCount: 0,
      createdAt: new Date().toISOString(),
      waterLevelCm: 25,
      onsiteConfirmCount: 1,
      onsiteClearedCount: 3,
    },
  ]);
  assert.equal(out[0].aiFallback, true);
  assert.ok(out[0].riskFlags.includes("ONSITE_CONFIRMED"));
  assert.ok(out[0].riskFlags.includes("ONSITE_CLEARED_SIGNAL"));
});
