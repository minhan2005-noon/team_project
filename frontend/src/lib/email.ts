import nodemailer from "nodemailer";

/* Gửi mã OTP đặt lại mật khẩu qua email.
   - Nếu có EMAIL_USER + EMAIL_PASS (Gmail SMTP, dùng App Password 16 ký tự)
     thì gửi mail thật.
   - Chưa có thì chỉ in mã ra console của server (để test luồng quên mật khẩu
     khi chạy dev). Đây là chế độ test, KHÔNG dùng cho bản demo trước lớp.
   - Muốn dùng Resend thay Gmail thì thay thân hàm này bằng resend.emails.send,
     giữ nguyên chữ ký hàm (email, otp) để khỏi sửa chỗ khác. */

export async function sendOTPEmail(email: string, otp: string) {
  const user = process.env.EMAIL_USER;
  const pass = process.env.EMAIL_PASS;
  if (user && pass) {
    const transporter = nodemailer.createTransport({
      service: "gmail",
      auth: { user, pass },
    });
    await transporter.sendMail({
      from: user,
      to: email,
      subject: "Mã xác minh đặt lại mật khẩu — Bản đồ điểm ngập",
      text: `Mã xác minh của bạn là: ${otp}\nMã hết hạn sau 5 phút. Không chia sẻ mã này cho ai.`,
    });
    return;
  }
  console.log(`[DEV-OTP] Mã xác minh cho ${email}: ${otp}`);
}
