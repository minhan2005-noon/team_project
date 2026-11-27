import { createHash } from "node:crypto";
import sharp from "sharp";
import { HttpError } from "./validation.js";

const maxBytes = 2 * 1024 * 1024;
const maxEncodedLength = Math.ceil(maxBytes / 3) * 4;
const maxDimension = 8192;
const maxPixels = 16 * 1024 * 1024;
const sanitizationVersion = 1;
const pngSignature = Buffer.from("89504e470d0a1a0a", "hex");

const POLYGLOT_MARKERS = [
  Buffer.from("<script"),
  Buffer.from("<svg"),
  Buffer.from("<?php"),
  Buffer.from("<!doctype html"),
  Buffer.from("<html"),
  Buffer.from("javascript:"),
];

function hasPolyglotMarkup(bytes) {
  // Scan the entire image buffer (max 2 MiB) case-insensitively to catch mid-file COM/EXIF polyglots.
  const lower = Buffer.from(bytes.toString("latin1").toLowerCase(), "latin1");
  return POLYGLOT_MARKERS.some(marker => lower.includes(marker));
}

function isImage(bytes, mime) {
  if (hasPolyglotMarkup(bytes)) return false;
  if (mime === "image/png") {
    return bytes.length >= 45 && bytes.subarray(0, 8).equals(pngSignature)
      && bytes.readUInt32BE(8) === 13 && bytes.toString("latin1", 12, 16) === "IHDR"
      && bytes.toString("latin1", bytes.length - 8, bytes.length - 4) === "IEND";
  }
  if (mime === "image/webp") {
    return bytes.length >= 20 && bytes.toString("latin1", 0, 4) === "RIFF"
      && bytes.readUInt32LE(4) === bytes.length - 8 && bytes.toString("latin1", 8, 12) === "WEBP"
      && ["VP8 ", "VP8L", "VP8X"].includes(bytes.toString("latin1", 12, 16));
  }
  return mime === "image/jpeg" && bytes.length >= 12 && bytes.readUInt16BE(0) === 0xffd8
    && bytes[2] === 0xff && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
}

function badPhoto() {
  return new HttpError(415, "Nội dung tệp không khớp với định dạng ảnh hoặc chứa mã không hợp lệ.");
}

function largeDimensions() {
  return new HttpError(413, "Ảnh có chiều rộng, chiều cao hoặc tổng số điểm ảnh vượt giới hạn.");
}

async function sanitizePhotoBytes(bytes, mime) {
  if (bytes.length > maxBytes) throw new HttpError(413, "Ảnh vượt quá 2 MiB.");
  if (!isImage(bytes, mime)) throw badPhoto();

  let output;
  try {
    const image = sharp(bytes, { limitInputPixels: maxPixels, failOn: "warning" });
    const { format, width, height } = await image.metadata();
    if (mime !== `image/${format}` || !width || !height) throw badPhoto();
    if (width > maxDimension || height > maxDimension || width * height > maxPixels) throw largeDimensions();
    // Decode and re-encode to discard embedded metadata. Apply EXIF orientation to the pixels.
    output = await image.autoOrient().toFormat(format).toBuffer();
  } catch (error) {
    if (error instanceof HttpError) throw error;
    if (error.message === "Input image exceeds pixel limit") throw largeDimensions();
    throw badPhoto();
  }
  if (output.length > maxBytes) throw new HttpError(413, "Ảnh sau khi xử lý vượt quá 2 MiB.");
  return output;
}

export async function decodePhoto(value) {
  const header = typeof value === "string" && /^data:(image\/(?:png|jpeg|webp));base64,/.exec(value);
  if (!header) throw new HttpError(415, "Chỉ nhận tệp ảnh JPEG, PNG hoặc WebP.");
  const encoded = value.slice(header[0].length);
  if (encoded.length > maxEncodedLength) throw new HttpError(413, "Ảnh vượt quá 2 MiB.");
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length > maxBytes) throw new HttpError(413, "Ảnh vượt quá 2 MiB.");
  if (!bytes.length || bytes.toString("base64") !== encoded) {
    throw new HttpError(400, "Nội dung ảnh không hợp lệ.");
  }
  const mime = header[1];
  const sanitized = await sanitizePhotoBytes(bytes, mime);
  return { bytes: sanitized, mime, hash: createHash("sha256").update(bytes).digest("hex") };
}

function sanitizedChecksum(bytes, mime) {
  return createHash("sha256").update(mime).update("\0").update(bytes).digest("hex");
}

// The caller holds the report row lock or created the report in this transaction.
export async function savePhoto(db, id, photo) {
  if (!photo) {
    await db.query('DELETE FROM report_photo WHERE "reportId" = $1', [id]);
    return;
  }
  await db.query(`INSERT INTO report_photo ("reportId", data, mime, hash, "sanitizationVersion", "sanitizedHash")
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT ("reportId") DO UPDATE SET data = EXCLUDED.data, mime = EXCLUDED.mime, hash = EXCLUDED.hash,
                                          "sanitizationVersion" = EXCLUDED."sanitizationVersion",
                                          "sanitizedHash" = EXCLUDED."sanitizedHash"`,
    [id, photo.bytes, photo.mime, photo.hash, sanitizationVersion, sanitizedChecksum(photo.bytes, photo.mime)]);
}

export async function loadPhoto(db, id) {
  const { rows } = await db.query(
    'SELECT data AS bytes, mime, "sanitizationVersion", "sanitizedHash" FROM report_photo WHERE "reportId" = $1',
    [id],
  );
  return rows[0] ?? null;
}

export async function prepareStoredPhoto(photo) {
  if (!photo) return null;
  const { bytes, mime } = photo;
  // Older workers can replace data while leaving the new marker columns intact.
  // The checksum must match both the current bytes and MIME before trusting it.
  if (photo.sanitizationVersion === sanitizationVersion && photo.sanitizedHash === sanitizedChecksum(bytes, mime)) {
    return { bytes, mime };
  }
  try {
    return { bytes: await sanitizePhotoBytes(bytes, mime), mime };
  } catch (error) {
    if (error instanceof HttpError) throw new HttpError(404, "Ảnh đính kèm không khả dụng.");
    throw error;
  }
}
