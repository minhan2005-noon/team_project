import { z } from "zod";
import { isSafeExternalUrl, sanitizeText } from "./security.js";

export class HttpError extends Error {
  constructor(status, message, code = "HTTP_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function normalizeVietnamesePhone(raw) {
  if (raw === undefined || raw === null) return "";
  let phone = String(raw).trim().replace(/[\s.\-()]/g, "");
  if (phone.startsWith("+84")) phone = "0" + phone.slice(3);
  return phone;
}

export function isValidVietnamesePhone(raw) {
  return /^0[35789]\d{8}$/.test(normalizeVietnamesePhone(raw));
}

const photo = z.string().trim().max(2048).refine(isSafeExternalUrl, {
  message: "Đường dẫn ảnh không hợp lệ hoặc trỏ tới địa chỉ nội bộ bị chặn.",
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
  // Ten nguoi bao (tuy chon, hien cong khai) va sdt (tuy chon, chi admin
  // thay). Sdt khong hop le KHONG bi chan o day (zod) ma de createReport
  // tu dong tu choi bao cao thay vi tra 400.
  reporterName: z.string().transform(sanitizeText).pipe(z.string().max(100)).nullable().optional(),
  reporterPhone: z.string().trim().max(32).nullable().optional(),
};

const hasSinglePhoto = obj => !(obj.photoData && obj.photoUrl);
// Bao nhanh (05/12/2026): tao bao cao moi khong bat buoc dia chi — co toa
// do la du; khong co dia chi thi luu "" va hien toa do, khong bia ten
// duong. Cap nhat (PATCH) van giu luat cu: sua dia chi thi phai nhap dia
// chi that (min 1 ky tu) qua updateSchema ben duoi.
export const createSchema = z.strictObject({ ...fields, address: safeString(0, 300).optional() }).refine(hasSinglePhoto);
export const updateSchema = z.strictObject(fields).partial().refine(hasSinglePhoto)
  .refine(obj => Object.keys(obj).length > 0);
export const voteSchema = z.strictObject({ verdict: z.enum(["DUNG", "SAI"]) });
// Xac nhan tai cho 05/12/2026: an danh, khong can dang nhap; server tu
// tinh khoang cach tu toa do gui len toi toa do bao cao (<= 200 m).
export const onsiteConfirmSchema = z.strictObject({
  verdict: z.enum(["CONFIRM", "CLEARED"]),
  latitude: fields.latitude,
  longitude: fields.longitude,
});
export const alertSubscriptionSchema = z.strictObject({
  latitude: fields.latitude,
  longitude: fields.longitude,
  radiusM: z.number().int().min(100).max(50000),
});
export const resolveSchema = z.strictObject({ status: z.enum(["ACTIVE", "RESOLVED", "REJECTED"]) });
export const commentSchema = z.strictObject({ content: safeString(1, 500) });
export const reservationSchema = z.strictObject({ productId: z.string().trim().min(1).max(64).regex(/^[a-zA-Z0-9_-]+$/) });

export async function readBody(req, schema) {
  if (req.headers["content-type"]?.split(";")[0].trim().toLowerCase() !== "application/json") {
    throw new HttpError(415, "Dữ liệu gửi lên không đúng định dạng.");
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
    throw new HttpError(400, "Nội dung gửi lên không đúng định dạng.");
  }
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const field = issue?.path[0];
    if (field === "photoUrl") {
      throw new HttpError(400, issue.message || "Đường dẫn ảnh không hợp lệ.", "SSRF_BLOCKED");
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

export function pagination(query) {
  const raw = query.get("limit") ?? "100";
  const limit = Number(raw);
  if (!/^\d{1,3}$/.test(raw) || limit < 1 || limit > 250) {
    throw new HttpError(400, "Mỗi trang có từ 1 đến 250 báo cáo.");
  }
  const cursor = query.get("cursor");
  let time = null;
  let id = null;
  if (cursor !== null) {
    try {
      if (cursor.length > 400) throw new Error();
      const key = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
      if (!Array.isArray(key) || key.length !== 2 || typeof key[1] !== "string" || key[1].length > 128 ||
          typeof key[0] !== "string" || new Date(key[0]).toISOString() !== key[0]) throw new Error();
      time = key[0];
      id = key[1];
    } catch {
      throw new HttpError(400, "Con trỏ phân trang không hợp lệ.");
    }
  }

  const statusRaw = query.get("status") ?? "ALL";
  if (!["ALL", "ACTIVE", "RESOLVED", "PENDING", "REJECTED"].includes(statusRaw)) {
    throw new HttpError(400, "Trạng thái lọc phải là ALL, ACTIVE, RESOLVED, PENDING hoặc REJECTED.");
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
    limit,
    time,
    id,
    status: statusRaw,
    severity: severityRaw,
    includeDisputed: query.get("includeDisputed") === "true",
    bbox: minLat !== null ? { minLat, maxLat, minLng, maxLng } : null,
  };
}
