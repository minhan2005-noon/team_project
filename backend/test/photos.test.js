import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { decodePhoto } from "../src/photos.js";

// These are three encodings of a one-pixel white image.
const samples = {
  png: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAACXBIWXMAAAPoAAAD6AG1e1JrAAAADElEQVQImWP4//8/AAX+Av5Y8msOAAAAAElFTkSuQmCC",
  jpeg: "/9j/2wBDAAYEBQYFBAYGBQYHBwYIChAKCgkJChQODwwQFxQYGBcUFhYaHSUfGhsjHBYWICwgIyYnKSopGR8tMC0oMCUoKSj/2wBDAQcHBwoIChMKChMoGhYaKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCgoKCj/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAj/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAP/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKpAB//Z",
  webp: "UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAUAmJaQAA3AA/vz0AAA=",
};

test("uploaded photos keep the original bytes and SHA-256", () => {
  for (const [format, encoded] of Object.entries(samples)) {
    const photo = decodePhoto(`data:image/${format};base64,${encoded}`);
    assert.equal(photo.mime, `image/${format}`);
    assert.deepEqual(photo.bytes, Buffer.from(encoded, "base64"));
    assert.equal(photo.hash, createHash("sha256").update(photo.bytes).digest("hex"));
  }
});

test("rejects unsupported formats, broken encoding and mismatched headers", () => {
  assert.throws(() => decodePhoto("data:image/gif;base64,R0lG"), { status: 415 });
  assert.throws(() => decodePhoto("data:image/png;base64,???="), { status: 400 });
  assert.throws(() => decodePhoto("data:image/png;base64," + samples.webp), { status: 415 });
});

test("rejects more than 2 MiB including at the base64 padding boundary", () => {
  const encoded = Buffer.alloc(2 * 1024 * 1024 + 1).toString("base64");
  assert.throws(() => decodePhoto("data:image/png;base64," + encoded), { status: 413 });
});
