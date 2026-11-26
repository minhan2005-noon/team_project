import nodemailer from "nodemailer";

export async function sendOTPEmail(email: string, otp: string) {
  const { EMAIL_USER: user, EMAIL_PASS: pass, SMTP_HOST: host } = process.env;
  let transport;
  if (host) {
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host, port, secure: port === 465,
      ...(user && pass ? { auth: { user, pass } } : {}),
    });
  } else if (user && pass) {
    transport = nodemailer.createTransport({ service: "gmail", auth: { user, pass } });
  } else {
    throw new Error("Chưa cấu hình SMTP cho email đặt lại mật khẩu.");
  }
  await transport.sendMail({
    from: process.env.SMTP_FROM || user || "Bản đồ ngập <no-reply@localhost>",
    to: email,
    subject: "Mã xác minh đặt lại mật khẩu — Bản đồ điểm ngập",
    text: `Mã xác minh của bạn là: ${otp}\nMã hết hạn sau 5 phút. Không chia sẻ mã này cho ai.`,
  });
}
