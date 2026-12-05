/* Chuẩn hoá email người dùng gõ trước khi gửi cho Better Auth.
   Better Auth tự viết thường email ở phía server, nhưng KHÔNG tự cắt
   khoảng trắng đầu/cuối — email còn dính khoảng trắng (rất hay gặp khi
   gõ trên điện thoại: bàn phím tự thêm dấu cách sau khi chọn gợi ý)
   sẽ bị server trả 400 INVALID_EMAIL. Cắt trắng + viết thường ở client
   cho khớp với những gì server lưu và tra cứu. */
export function normalizeEmailInput(value: string): string {
  return value.trim().toLowerCase();
}
