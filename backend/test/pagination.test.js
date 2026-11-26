import assert from "node:assert/strict";
import test from "node:test";
import { auditPagination, commentPagination, pagination } from "../src/validation.js";

const createdAt = "2026-04-02T10:11:12.345Z";
const rowId = "báo-cáo_01";
const encode = (...key) => Buffer.from(JSON.stringify(key)).toString("base64url");
const parsers = [pagination, commentPagination, auditPagination];

test("report, comment, and audit pagination accept cursors returned by the API", () => {
  for (const parse of parsers) {
    const page = parse(new URLSearchParams({ cursor: encode(createdAt, rowId), limit: "7" }));
    assert.deepEqual({ time: page.time, id: page.id, limit: page.limit }, { time: createdAt, id: rowId, limit: 7 });

    const first = parse(new URLSearchParams());
    assert.equal(first.time, null);
    assert.equal(first.id, null);
  }
});

test("all pagination endpoints reject malformed or database-incompatible cursors", () => {
  const malformed = [
    "",
    "invalid",
    encode(createdAt, rowId) + "=",
    encode(createdAt),
    encode("0000-04-02T10:11:12.345Z", rowId),
    encode("2026-02-30T10:11:12.345Z", rowId),
    encode(createdAt, ""),
    encode(createdAt, "a\0b"),
    encode(createdAt, "\ud800"),
  ];
  for (const parse of parsers) {
    for (const cursor of malformed) {
      assert.throws(() => parse(new URLSearchParams({ cursor })), { status: 400 });
    }
  }
});
