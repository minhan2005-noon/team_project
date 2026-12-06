-- Xac nhan tai cho: BO LUU VI TRI GPS cua nguoi xac nhan (A4, 06/12/2026).
-- Bang onsite_confirmation truoc day luu latitude/longitude cua nguoi xac
-- nhan du comment o backend/src/reports.js, database/do.sql va
-- onsite_confirmation.sql deu noi khong luu; khong co cho nao doc lai
-- 2 cot nay (chi dem so luot theo verdict). Tu nay chi luu hash SHA-256
-- cua IP + verdict; toa do trong request chi dung 1 lan de tinh khoang
-- cach <= 200 m o phia server roi bo.
-- Chay lai duoc (IF EXISTS). Sau khi merge: chay file nay tren Neon
-- production (giong reporter_contact.sql ngay 04/12/2026) de xoa toa do
-- da luu. Khong chay thi API van chay duoc vi INSERT moi khong dung
-- 2 cot nay nua — nhung toa do cu van nam trong DB.
ALTER TABLE onsite_confirmation DROP COLUMN IF EXISTS latitude;
ALTER TABLE onsite_confirmation DROP COLUMN IF EXISTS longitude;
