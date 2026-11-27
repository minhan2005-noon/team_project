import { createHash } from "node:crypto";
import { HttpError } from "./validation.js";

const maxBytes = 2 * 1024 * 1024;
const maxEncodedLength = Math.ceil(maxBytes / 3) * 4;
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
  return bytes.length >= 12 && bytes.readUInt16BE(0) === 0xffd8
    && bytes[2] === 0xff && bytes.readUInt16BE(bytes.length - 2) === 0xffd9;
}

export function decodePhoto(value) {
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
  if (!isImage(bytes, mime)) throw new HttpError(415, "Nội dung tệp không khớp với định dạng ảnh hoặc chứa mã không hợp lệ.");
  return { bytes, mime, hash: createHash("sha256").update(bytes).digest("hex") };
}

// The caller holds the report row lock or created the report in this transaction.
// reportedWaterLevelCm la nhan anh (muc nuoc nguoi bao, muc 8). Truyen null thi
// giu nhan cu khi thay anh moi; xoa anh thi xoa luon nhan theo hang anh.
export async function savePhoto(db, id, photo, reportedWaterLevelCm = null) {
  if (!photo) {
    await db.query('DELETE FROM report_photo WHERE "reportId" = $1', [id]);
    return;
  }
  await db.query(`INSERT INTO report_photo ("reportId", data, mime, hash, "reportedWaterLevelCm") VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT ("reportId") DO UPDATE SET data = EXCLUDED.data, mime = EXCLUDED.mime, hash = EXCLUDED.hash,
    "reportedWaterLevelCm" = COALESCE(EXCLUDED."reportedWaterLevelCm", report_photo."reportedWaterLevelCm")`,
    [id, photo.bytes, photo.mime, photo.hash, reportedWaterLevelCm]);
}

export async function loadPhoto(db, id) {
  const { rows } = await db.query('SELECT data AS bytes, mime FROM report_photo WHERE "reportId" = $1', [id]);
  return rows[0] ?? null;
}
