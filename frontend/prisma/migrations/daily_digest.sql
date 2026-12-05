-- Ban tin ngap buoi sang bang AI 05/12/2026 (muc 5/10 — muc cuoi):
-- luu ban tin da tao trong ngay (khoa = ngay YYYY-MM-DD theo gio
-- Viet Nam) de tuyen /api/digest chi goi Groq toi da 1 lan/ngay.
-- content la toan bo ban tin dang JSON (xem Digest trong
-- frontend/src/lib/digest.ts). Chay lai duoc (IF NOT EXISTS).
-- Sau khi merge: chay file nay tren Neon production truoc khi user
-- mo ban tin tren production — neu khong chay, tuyen /api/digest
-- van tra ban tin nhung khong luu cache (goi Groq lai moi lan mo
-- trang, ton han muc mien phi).
CREATE TABLE IF NOT EXISTS daily_digest (
  date TEXT PRIMARY KEY,
  content JSONB NOT NULL,
  "generatedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT now()
);
