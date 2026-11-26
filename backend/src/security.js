import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { HttpError } from "./validation.js";

export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "X-Frame-Options": "DENY",
  "Referrer-Policy": "no-referrer",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Cross-Origin-Resource-Policy": "same-origin",
  "X-XSS-Protection": "0",
  "Cache-Control": "private, no-store",
};

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "metadata.google.internal",
  "metadata",
  "backend",
  "frontend",
  "ai",
  "db",
  "mailpit",
]);

function isPrivateIpv4(ip) {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

function isPrivateIpv6(ip) {
  const normalized = ip.toLowerCase();
  if (normalized === "::1" || normalized === "::") return true;
  if (normalized.startsWith("fe80:") || normalized.startsWith("fc") || normalized.startsWith("fd")) return true;
  if (normalized.startsWith("::ffff:")) {
    const v4 = normalized.slice(7);
    if (isIP(v4) === 4) return isPrivateIpv4(v4);
    return true;
  }
  return false;
}

export function isSafeExternalUrl(rawValue) {
  if (!rawValue) return true;
  let parsed;
  try {
    parsed = new URL(rawValue);
  } catch {
    return false;
  }
  if (!["http:", "https:"].includes(parsed.protocol)) return false;
  if (parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") return false;

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOSTNAMES.has(host)) return false;
  if (host.endsWith(".local") || host.endsWith(".internal") || host.endsWith(".localhost") || host.endsWith(".localdomain")) {
    return false;
  }
  // Reject integer/octal/hex IP representations (e.g., 2130706433 or 0x7f000001).
  if (/^(0x[0-9a-f]+|0[0-7]+|\d+)$/i.test(host)) return false;

  const ipVersion = isIP(host);
  if (ipVersion === 4) return !isPrivateIpv4(host);
  if (ipVersion === 6) return !isPrivateIpv6(host);
  return host.includes(".");
}

export function sanitizeText(value) {
  if (typeof value !== "string") return "";
  // Strip NUL and C0/C1 control characters except \n, \r, \t.
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g, "").trim();
}

export function isTrustedProxyAddress(ip) {
  if (!ip) return false;
  let clean = String(ip).toLowerCase();
  if (clean.startsWith("[")) clean = clean.slice(1);
  if (clean.endsWith("]")) clean = clean.slice(0, -1);
  if (clean === "::1" || clean === "127.0.0.1") return true;
  if (clean.startsWith("::ffff:")) return isTrustedProxyAddress(clean.slice(7));
  const version = isIP(clean);
  if (version === 4) {
    const [a, b] = clean.split(".").map(Number);
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
  }
  if (version === 6) return clean.startsWith("fc") || clean.startsWith("fd");
  return false;
}

function canonicalIp(raw) {
  if (typeof raw !== "string") return "";
  const ip = raw.trim().toLowerCase();
  if (isIP(ip) === 4) return ip;
  if (isIP(ip) !== 6) return "";
  const normalized = new URL(`http://[${ip}]/`).hostname.slice(1, -1);
  const mapped = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(normalized);
  if (!mapped) return normalized;
  const high = parseInt(mapped[1], 16);
  const low = parseInt(mapped[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join(".");
}

export function extractContext(req, { trustForwarded = false } = {}) {
  const rawReqId = req.headers["x-request-id"];
  const requestId = typeof rawReqId === "string" && /^[a-zA-Z0-9_-]{8,64}$/.test(rawReqId)
    ? rawReqId
    : randomUUID();
  // Forwarded metadata additionally requires successful internal authentication.
  const remoteAddress = canonicalIp(req.socket?.remoteAddress);
  const forwarded = req.headers["x-forwarded-for"];
  const ipRaw = trustForwarded && typeof forwarded === "string" && isTrustedProxyAddress(remoteAddress)
    ? canonicalIp(forwarded.split(",")[0]) || remoteAddress
    : remoteAddress;
  const ipAddress = ipRaw;
  const uaRaw = req.headers["user-agent"] ?? "";
  const userAgent = sanitizeText(String(uaRaw)).slice(0, 240);
  return { requestId, ipAddress, userAgent };
}

function sha256Bytes(value) {
  return createHash("sha256").update(String(value)).digest();
}

export function verifyInternalSecret(req, expectedSecret, { allowEmpty = false } = {}) {
  if (!expectedSecret) {
    if (allowEmpty) return;
    throw new HttpError(503, "Dịch vụ chưa cấu hình khóa xác thực nội bộ.");
  }
  const provided = req.headers["x-internal-auth"];
  if (typeof provided !== "string" || !provided) {
    throw new HttpError(401, "Yêu cầu nội bộ chưa được xác thực.");
  }
  const a = sha256Bytes(provided);
  const b = sha256Bytes(expectedSecret);
  if (!timingSafeEqual(a, b)) {
    throw new HttpError(401, "Mã xác thực dịch vụ nội bộ không hợp lệ.");
  }
}

export class SlidingRateLimiter {
  constructor(limits = {}, { maxBuckets = 2_000 } = {}) {
    this.limits = {
      ipPreAuth: { max: 240, windowMs: 60_000 },
      read: { max: 180, windowMs: 60_000 },
      mutate: { max: 45, windowMs: 60_000 },
      reportCreate: { max: 12, windowMs: 60_000 },
      commentCreate: { max: 25, windowMs: 60_000 },
      shopReserve: { max: 20, windowMs: 60_000 },
      ...limits,
    };
    this.buckets = new Map();
    this.bucketCounts = new Map();
    this.maxBuckets = maxBuckets;
    this.lastPruned = Date.now();
  }

  consume(policy, actorKey) {
    if (!Object.hasOwn(this.limits, policy)) policy = "mutate";
    const rule = this.limits[policy];
    const now = Date.now();
    if (now - this.lastPruned >= 60_000) {
      this.prune(now);
    }
    const key = `${policy}:${actorKey}`;
    // Preserve active limits when capacity is exhausted, instead of evicting
    // existing actors and allowing requests to reset their window.
    if (!this.buckets.has(key) && (this.bucketCounts.get(policy) ?? 0) >= this.maxBuckets) {
      return { allowed: false, remaining: 0, limit: rule.max, resetSeconds: 60 };
    }
    if (!this.buckets.has(key)) this.bucketCounts.set(policy, (this.bucketCounts.get(policy) ?? 0) + 1);
    const cutoff = now - rule.windowMs;
    const entries = (this.buckets.get(key) ?? []).filter(ts => ts > cutoff);
    if (entries.length >= rule.max) {
      const oldest = entries[0];
      const resetSeconds = Math.max(1, Math.ceil((oldest + rule.windowMs - now) / 1000));
      this.buckets.set(key, entries);
      return { allowed: false, remaining: 0, limit: rule.max, resetSeconds };
    }
    entries.push(now);
    this.buckets.set(key, entries);
    return {
      allowed: true,
      remaining: Math.max(0, rule.max - entries.length),
      limit: rule.max,
      resetSeconds: Math.ceil(rule.windowMs / 1000),
    };
  }

  prune(now) {
    const maxWindow = Math.max(...Object.values(this.limits).map(l => l.windowMs));
    const cutoff = now - maxWindow;
    for (const [key, entries] of this.buckets.entries()) {
      const kept = entries.filter(ts => ts > cutoff);
      if (kept.length) this.buckets.set(key, kept);
      else {
        this.buckets.delete(key);
        const policy = key.slice(0, key.indexOf(":"));
        this.bucketCounts.set(policy, this.bucketCounts.get(policy) - 1);
      }
    }
    this.lastPruned = now;
  }

  policySummary() {
    return Object.fromEntries(
      Object.entries(this.limits).map(([k, v]) => [k, { maxRequests: v.max, windowSeconds: Math.round(v.windowMs / 1000) }]),
    );
  }
}

export async function recordAudit(db, {
  actorUserId = null,
  action,
  targetType,
  targetId = "",
  ctx = {},
  status = "SUCCESS",
  metadata = {},
}, { required = false } = {}) {
  try {
    await db.query(
      `INSERT INTO audit_log
        (id, "actorUserId", action, "targetType", "targetId", "ipAddress", "userAgent", "requestId", status, metadata)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb)`,
      [
        randomUUID(),
        actorUserId,
        String(action).slice(0, 64),
        String(targetType).slice(0, 64),
        String(targetId).slice(0, 128),
        String(ctx.ipAddress ?? "").slice(0, 64),
        String(ctx.userAgent ?? "").slice(0, 240),
        String(ctx.requestId ?? "").slice(0, 64),
        status,
        JSON.stringify(metadata),
      ],
    );
  } catch (err) {
    if (required) throw err;
    console.error("Audit log insert failed:", err.code ?? err.name ?? err.message);
  }
}
