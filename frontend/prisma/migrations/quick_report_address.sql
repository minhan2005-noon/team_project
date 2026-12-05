-- Bao nhanh 05/12/2026: cho phep bao cao khong co dia chi (chi co toa do).
-- Luu dia chi "" va hien toa do tren giao dien; khong bia ten duong.
-- CHECK cu tren Neon production la 1..300 ky tu nen INSERT dia chi "" se
-- loi neu khong chay migration nay. Chay lai duoc: bo moi CHECK nao tren
-- cot address (ke ca CHECK moi neu chay lan 2) roi them lai CHECK 0..300.
-- Sau khi merge: chay file nay tren Neon production (giong reporter_contact.sql
-- ngay 04/12/2026) truoc khi user test bao nhanh tren app/web.
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT conname FROM pg_constraint
           WHERE conrelid = 'flood_report'::regclass AND contype = 'c'
             AND pg_get_constraintdef(oid) LIKE '%address%' LOOP
    EXECUTE 'ALTER TABLE flood_report DROP CONSTRAINT ' || quote_ident(r.conname);
  END LOOP;
END $$;
ALTER TABLE flood_report ADD CONSTRAINT flood_report_address_check
  CHECK (length(trim(address)) BETWEEN 0 AND 300);
