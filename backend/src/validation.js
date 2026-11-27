import { z } from "zod";
import { isSafeExternalUrl, sanitizeText } from "./security.js";

export class HttpError extends Error {
  constructor(status, message, code = "HTTP_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const photo = z.string().trim().max(2048).refine(isSafeExternalUrl, {
  message: "Đường dẫn ảnh không hợp lệ hoặc trỏ tới địa chỉ nội bộ bị chặn.",
}).refine(value => value === "", {
  message: "Hãy tải ảnh JPEG, PNG hoặc WebP lên thay cho liên kết ảnh ngoài.",
});

const safeString = (minLen, maxLen) =>
  z.string().transform(sanitizeText).pipe(z.string().min(minLen).max(maxLen));

const fields = {
  latitude: z.number().finite().min(-90).max(90),
  longitude: z.number().finite().min(-180).max(180),
  address: safeString(1, 300),
  waterLevelCm: z.number().int().min(0).max(500),
  photoUrl: photo.optional(),
  photoData: z.string().nullable().optional(),
  description: z.string().transform(sanitizeText).pipe(z.string().max(2000)).optional(),
};

const hasSinglePhoto = obj => !(obj.photoData && obj.photoUrl);
export const createSchema = z.strictObject(fields).refine(hasSinglePhoto);
export const updateSchema = z.strictObject(fields).partial().refine(hasSinglePhoto)
  .refine(obj => Object.keys(obj).length > 0);
export const voteSchema = z.strictObject({ verdict: z.enum(["DUNG", "SAI"]) });
export const resolveSchema = z.strictObject({ status: z.enum(["ACTIVE", "RESOLVED"]) });
export const commentSchema = z.strictObject({ content: safeString(1, 500) });
export const reservationSchema = z.strictObject({ productId: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/) });

export async function readBody(req, schema) {
  if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HttpError(415, "Gửi dữ liệu dưới dạng application/json.");
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > 3 * 1024 * 1024) {
      req.resume();
      throw new HttpError(413, "Dữ liệu gửi lên quá lớn.");
    }
    chunks.push(chunk);
  }
  let value;
  try {
    value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "Nội dung JSON không hợp lệ.");
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    if (field === "photoUrl") {
      const code = typeof value?.photoUrl === "string" && isSafeExternalUrl(value.photoUrl)
        ? "PHOTO_URL_DISABLED" : "SSRF_BLOCKED";
      throw new HttpError(400, issue.message || "Đường dẫn ảnh không hợp lệ.", code);
    }
    throw new HttpError(400, field ? `Giá trị không hợp lệ ở trường ${field}.` : "Dữ liệu không hợp lệ.");
  }
  return parsed.data;
}

function parseOptionalCoord(query, key, limit) {
  const raw = query.get(key);
  if (raw === null || raw === "") return null;
  const val = Number(raw);
  if (!Number.isFinite(val) || Math.abs(val) > limit) {
    throw new HttpError(400, `Tham số tọa độ ${key} không hợp lệ.`);
  }
  return val;
}

function readPage(query, defaultLimit, maxLimit, itemName) {
  const raw = query.get("limit") ?? String(defaultLimit);
  const limit = Number(raw);
  if (!/^\d{1,3}$/.test(raw) || limit < 1 || limit > maxLimit) {
    throw new HttpError(400, `Mỗi trang có từ 1 đến ${maxLimit} ${itemName}.`);
  }
  const cursor = query.get("cursor");
  let time = null;
  let id = null;
  if (cursor !== null) {
    try {
      if (!/^[a-zA-Z0-9_-]{1,400}$/.test(cursor)) throw new Error();
      const bytes = Buffer.from(cursor, "base64url");
      if (bytes.toString("base64url") !== cursor) throw new Error();
      const key = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
      if (!Array.isArray(key) || key.length !== 2) throw new Error();

      const [createdAt, rowId] = key;
      if (typeof createdAt !== "string" || !/^(?!0000)\d{4}-/.test(createdAt) ||
          new Date(createdAt).toISOString() !== createdAt ||
          typeof rowId !== "string" || !rowId || rowId.length > 128 || rowId.includes("\0") ||
          !rowId.isWellFormed()) throw new Error();
      time = createdAt;
      id = rowId;
    } catch {
      throw new HttpError(400, "Con trỏ phân trang không hợp lệ.");
    }
  }
  return { limit, time, id };
}

export function commentPagination(query) {
  return readPage(query, 50, 50, "bình luận");
}

export function pagination(query) {
  const page = readPage(query, 100, 250, "báo cáo");
  const statusRaw = query.get("status") ?? "ALL";
  if (!["ALL", "ACTIVE", "RESOLVED"].includes(statusRaw)) {
    throw new HttpError(400, "Trạng thái lọc phải là ALL, ACTIVE hoặc RESOLVED.");
  }

  const severityRaw = query.get("severity") ?? "all";
  if (!["all", "nhe", "vua", "nang"].includes(severityRaw)) {
    throw new HttpError(400, "Mức độ ngập lọc không hợp lệ.");
  }

  const minLat = parseOptionalCoord(query, "minLat", 90);
  const maxLat = parseOptionalCoord(query, "maxLat", 90);
  const minLng = parseOptionalCoord(query, "minLng", 180);
  const maxLng = parseOptionalCoord(query, "maxLng", 180);
  const bboxFlags = [minLat, maxLat, minLng, maxLng].map(v => v !== null);
  if (bboxFlags.some(Boolean) && !bboxFlags.every(Boolean)) {
    throw new HttpError(400, "Cần cung cấp đủ minLat, maxLat, minLng, maxLng khi lọc theo khung bản đồ.");
  }
  if (minLat !== null && (minLat > maxLat || minLng > maxLng)) {
    throw new HttpError(400, "Khung tọa độ bản đồ không hợp lệ.");
  }

  return {
    ...page,
    status: statusRaw,
    severity: severityRaw,
    includeDisputed: query.get("includeDisputed") === "true",
    bbox: minLat !== null ? { minLat, maxLat, minLng, maxLng } : null,
  };
}

const auditDateSchema = z.iso.date().refine(value => !value.startsWith("0000"));

export function auditPagination(query) {
  const page = readPage(query, 40, 100, "sự kiện");

  const status = query.get("status");
  if (status !== null && !["SUCCESS", "BLOCKED", "ERROR"].includes(status)) {
    throw new HttpError(400, "Kết quả sự kiện phải là SUCCESS, BLOCKED hoặc ERROR.");
  }
  const action = query.get("action");
  if (action !== null && !/^[A-Z][A-Z0-9_]{0,63}$/.test(action)) {
    throw new HttpError(400, "Loại sự kiện không hợp lệ.");
  }
  const from = query.get("from");
  const to = query.get("to");
  if ((from !== null && !auditDateSchema.safeParse(from).success) ||
      (to !== null && !auditDateSchema.safeParse(to).success) ||
      (from !== null && to !== null && from > to)) {
    throw new HttpError(400, "Khoảng ngày không hợp lệ. Dùng định dạng YYYY-MM-DD theo UTC.");
  }
  return { ...page, status, action, from, to };
}
