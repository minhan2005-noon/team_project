import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import sharp from "sharp";
import { decodePhoto, prepareStoredPhoto } from "../src/photos.js";

const pixels = { create: { width: 7, height: 3, channels: 3, background: "#12ab34" } };
const dataUrl = (format, original) => `data:image/${format};base64,${original.toString("base64")}`;

test("uploaded JPEG, PNG and WebP strip identifying metadata without changing the original duplicate hash", async () => {
  for (const format of ["jpeg", "png", "webp"]) {
    const original = await sharp(pixels)
      .toFormat(format)
      .withMetadata({ orientation: 6 })
      .withExif({
        IFD0: { Software: "Test device model" },
        IFD3: {
          GPSLatitudeRef: "N",
          GPSLatitude: "12/1 30/1 0/1",
          GPSLongitudeRef: "E",
          GPSLongitude: "105/1 30/1 0/1",
        },
      })
      .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/">test metadata</x:xmpmeta>')
      .toBuffer();
    const before = await sharp(original).metadata();
    assert.ok(before.exif);
    assert.ok(before.xmp);
    assert.equal(before.orientation, 6);

    const photo = await decodePhoto(dataUrl(format, original));
    const decoded = await sharp(photo.bytes).metadata();
    assert.equal(photo.mime, `image/${format}`);
    assert.equal(decoded.format, format);
    assert.equal(decoded.exif, undefined);
    assert.equal(decoded.xmp, undefined);
    assert.equal(decoded.icc, undefined);
    assert.equal(decoded.orientation, undefined);
    assert.deepEqual([decoded.width, decoded.height], [3, 7]);
    assert.equal(photo.hash, createHash("sha256").update(original).digest("hex"));
    assert.notDeepEqual(photo.bytes, original);
  }
});

test("rejects unsupported formats, broken encoding and mismatched headers", async () => {
  const webp = await sharp(pixels).webp().toBuffer();
  await assert.rejects(decodePhoto("data:image/gif;base64,R0lG"), { status: 415 });
  await assert.rejects(decodePhoto("data:image/png;base64,???="), { status: 400 });
  await assert.rejects(decodePhoto(dataUrl("png", webp)), { status: 415 });
});

test("rejects more than 2 MiB including at the base64 padding boundary", async () => {
  await assert.rejects(decodePhoto(dataUrl("png", Buffer.alloc(2 * 1024 * 1024 + 1))), { status: 413 });
});

test("rejects valid images whose dimensions or decoded pixels exceed the limits", async () => {
  const wide = await sharp({ create: { ...pixels.create, width: 8193, height: 1 } }).png().toBuffer();
  const large = await sharp({ create: { ...pixels.create, width: 4097, height: 4097 } }).png().toBuffer();
  await assert.rejects(decodePhoto(dataUrl("png", wide)), { status: 413 });
  await assert.rejects(decodePhoto(dataUrl("png", large)), { status: 413 });
});

test("legacy photos are sanitized when served, and invalid originals are unavailable", async () => {
  const mime = "image/jpeg";
  const bytes = await sharp(pixels).jpeg().withExif({ IFD0: { Software: "Legacy camera" } }).toBuffer();
  const legacy = await prepareStoredPhoto({ bytes, mime, sanitizationVersion: 0 });
  assert.equal(legacy.mime, mime);
  assert.equal((await sharp(legacy.bytes).metadata()).exif, undefined);
  await assert.rejects(prepareStoredPhoto({ bytes: Buffer.from("not an image"), mime, sanitizationVersion: 0 }), { status: 404 });
});

test("a sanitized marker is trusted only while its bytes and MIME match the saved checksum", async () => {
  const original = await sharp(pixels).png().withExif({ IFD0: { Software: "Old writer" } }).toBuffer();
  const clean = await decodePhoto(dataUrl("png", original));
  const stored = {
    ...clean,
    sanitizationVersion: 1,
    sanitizedHash: createHash("sha256").update(clean.mime).update("\0").update(clean.bytes).digest("hex"),
  };
  assert.equal((await prepareStoredPhoto(stored)).bytes, clean.bytes);
  const replacement = await prepareStoredPhoto({ ...stored, bytes: original });
  assert.equal((await sharp(replacement.bytes).metadata()).exif, undefined);
  await assert.rejects(prepareStoredPhoto({ ...stored, mime: "image/jpeg" }), { status: 404 });
});
