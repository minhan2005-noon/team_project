import assert from "node:assert/strict";
import test from "node:test";
import {
  hasJsonContentType,
  isTrustedMutation,
  readBoundedBody,
  RequestBodyTimeout,
  RequestBodyTooLarge,
} from "../src/lib/requestSecurity.ts";

const origin = "https://map.example.test";
const encoder = new TextEncoder();

test("mutations require a configured Origin and same-origin Fetch Metadata when present", () => {
  const rejected = [
    {},
    { origin: "null" },
    { origin: "https://other.example.test" },
    { origin, "sec-fetch-site": "same-site" },
    { origin, "sec-fetch-site": "cross-site" },
    { origin, "sec-fetch-site": "none" },
  ];

  for (const headers of rejected) {
    const request = new Request(origin, { method: "DELETE", headers });
    assert.equal(isTrustedMutation(request, [origin]), false, JSON.stringify(headers));
  }

  const headers = { origin, "sec-fetch-site": "same-origin" };
  assert.equal(isTrustedMutation(new Request(origin, { method: "POST", headers }), [origin]), true);
  assert.equal(isTrustedMutation(new Request(origin, { method: "POST", headers: { origin } }), [origin]), true);
});

test("JSON content type supports a charset and rejects missing or different types", () => {
  for (const [contentType, expected] of [
    ["Application/JSON; charset=utf-8", true],
    ["text/plain", false],
    ["application/json-extra", false],
    [null, false],
  ]) {
    const headers = contentType ? { "content-type": contentType } : {};
    assert.equal(hasJsonContentType(new Request(origin, { method: "POST", headers })), expected);
  }
});

function streamedRequest(source, headers) {
  return new Request(origin, { method: "POST", body: new ReadableStream(source), duplex: "half", headers });
}

test("a bounded read preserves the complete UTF-8 body at the byte limit", async () => {
  const text = '{"address":"Đường Phú Lâm"}';
  const bytes = encoder.encode(text);
  const request = streamedRequest({
    start(controller) {
      controller.enqueue(bytes.subarray(0, 13));
      controller.enqueue(bytes.subarray(13));
      controller.close();
    },
  });
  assert.ok(bytes.byteLength > text.length);
  const body = await readBoundedBody(request, bytes.byteLength, AbortSignal.timeout(1000));
  assert.equal(new TextDecoder().decode(body), text);
});

test("body limit applies with missing and misleading Content-Length", async () => {
  for (const headers of [{}, { "content-length": "2" }, { "content-length": "5" }]) {
    const request = streamedRequest({
      start(controller) {
        controller.enqueue(encoder.encode("abc"));
        controller.enqueue(encoder.encode("de"));
        controller.close();
      },
    }, headers);
    await assert.rejects(readBoundedBody(request, 4, AbortSignal.timeout(1000)), RequestBodyTooLarge);
  }
});

test("body deadline cancels a stalled reader", async () => {
  const deadline = new AbortController();
  let cancelled = false;
  const request = streamedRequest({
    cancel() { cancelled = true; },
  });
  const reading = readBoundedBody(request, 4, deadline.signal);
  deadline.abort();

  await assert.rejects(reading, RequestBodyTimeout);
  assert.equal(cancelled, true);
});
