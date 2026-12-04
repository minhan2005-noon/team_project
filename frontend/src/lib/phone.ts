/* Số điện thoại Việt Nam: chuẩn hóa + kiểm tra hợp lệ.
   Dùng ở form báo điểm ngập (kiểm tra ngay lúc gõ, không chặn gửi —
   số sai thì server tự từ chối và trả lý do). */

/* Bỏ khoảng trắng, chấm, gạch ngang, ngoặc; +84 ở đầu đổi thành 0. */
export function normalizeVietnamesePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  let phone = raw.trim().replace(/[\s.\-()]/g, "");
  if (phone.startsWith("+84")) phone = "0" + phone.slice(3);
  return phone;
}

/* Hợp lệ: 10 số, bắt đầu 03, 05, 07, 08 hoặc 09. Chuỗi rỗng -> false. */
export function isValidVietnamesePhone(raw: string | null | undefined): boolean {
  if (!raw) return false;
  return /^0[35789]\d{8}$/.test(normalizeVietnamesePhone(raw));
}
