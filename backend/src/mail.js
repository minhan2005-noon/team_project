import net from "node:net";
import tls from "node:tls";

// Gui mail bang SMTP thuan (chi dung node:net/node:tls, khong them dependency),
// dung lai co che cua project: Gmail SMTP nhu frontend/src/lib/email.ts
// (SMTP_HOST/SMTP_PORT/EMAIL_USER/EMAIL_PASS/SMTP_FROM).
// Mac dinh local Docker: host "mailpit", cong 1025 (giong frontend trong
// compose.yaml). Mail chi la best-effort: loi gui khong bao gio lam fail
// viec tao bao cao (nguoi goi bat loi va chi log).

const TIMEOUT_MS = 10000;

export function mailConfigFromEnv(env = process.env) {
  const host = env.SMTP_HOST || "mailpit";
  const port = env.SMTP_PORT
    ? Number(env.SMTP_PORT)
    : (host === "mailpit" ? 1025 : 587);
  return {
    host,
    port,
    secure: port === 465,
    user: env.EMAIL_USER || "",
    pass: env.EMAIL_PASS || "",
    from: env.SMTP_FROM || "Ban do diem ngap <noreply@flood.test>",
  };
}

function extractAddress(from) {
  const match = /<([^<>]+)>/.exec(from);
  return (match ? match[1] : from).trim();
}

function encodeSubject(subject) {
  if (/^[\x00-\x7F]*$/.test(subject)) return subject;
  return `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`;
}

function buildMessage(from, to, subject, text) {
  const body = String(text).replace(/\r?\n/g, "\r\n");
  const stuffed = body.split("\r\n").map(line => line.startsWith(".") ? "." + line : line).join("\r\n");
  return [
    `From: ${from}`,
    `To: ${to}`,
    `Subject: ${encodeSubject(subject)}`,
    "Content-Type: text/plain; charset=utf-8",
    "Content-Transfer-Encoding: 8bit",
    "",
    stuffed,
    "",
  ].join("\r\n");
}

class SmtpConnection {
  constructor(socket, config) {
    this.socket = socket;
    this.config = config;
    this.buffer = "";
    this.pending = [];
    this.current = null;
    this.capabilities = new Set();
    this.failed = null;
    socket.on("data", chunk => this.onData(chunk));
    socket.on("error", err => this.failAll(err));
    socket.on("close", () => this.failAll(new Error("Ket noi SMTP bi dong.")));
    socket.setTimeout(TIMEOUT_MS, () => this.failAll(new Error("SMTP timeout.")));
  }

  static connect(config) {
    return new Promise((resolve, reject) => {
      const socket = config.secure
        ? tls.connect({ host: config.host, port: config.port, servername: config.host })
        : net.connect({ host: config.host, port: config.port });
      const conn = new SmtpConnection(socket, config);
      conn.nextResponse().then(
        res => (res.code === 220 ? resolve(conn) : reject(new Error(`SMTP greeting tra ${res.code}.`))),
        reject,
      );
    });
  }

  onData(chunk) {
    this.buffer += chunk.toString("latin1");
    let idx;
    while ((idx = this.buffer.indexOf("\r\n")) >= 0) {
      const line = this.buffer.slice(0, idx);
      this.buffer = this.buffer.slice(idx + 2);
      this.onLine(line);
    }
  }

  onLine(line) {
    if (!this.current) this.current = { code: Number(line.slice(0, 3)), lines: [] };
    this.current.lines.push(line.slice(4));
    if (line[3] !== "-") {
      const done = this.current;
      this.current = null;
      const waiter = this.pending.shift();
      if (waiter) waiter.resolve(done);
    }
  }

  failAll(err) {
    if (this.failed) return;
    this.failed = err;
    while (this.pending.length) this.pending.shift().reject(err);
  }

  nextResponse() {
    if (this.failed) return Promise.reject(this.failed);
    return new Promise((resolve, reject) => this.pending.push({ resolve, reject }));
  }

  async command(text, expect) {
    if (this.failed) throw this.failed;
    const expected = Array.isArray(expect) ? expect : [expect];
    const promise = this.nextResponse();
    this.socket.write(text + "\r\n");
    const res = await promise;
    if (!expected.includes(res.code)) {
      throw new Error(`SMTP: "${text.split(" ")[0]}" tra ${res.code} (can ${expected.join(" hoac ")}).`);
    }
    return res;
  }

  rememberCapabilities(ehloResponse) {
    for (const line of ehloResponse.lines.slice(1)) {
      const word = line.trim().split(/\s+/)[0]?.toUpperCase();
      if (word) this.capabilities.add(word);
    }
  }

  async upgradeToTls() {
    const oldSocket = this.socket;
    oldSocket.removeAllListeners("data");
    oldSocket.removeAllListeners("error");
    oldSocket.removeAllListeners("close");
    oldSocket.setTimeout(0);
    const secureSocket = tls.connect({
      socket: oldSocket,
      host: this.config.host,
      servername: this.config.host,
    });
    this.socket = secureSocket;
    this.buffer = "";
    secureSocket.on("data", chunk => this.onData(chunk));
    secureSocket.on("error", err => this.failAll(err));
    secureSocket.on("close", () => this.failAll(new Error("Ket noi SMTP bi dong.")));
    secureSocket.setTimeout(TIMEOUT_MS, () => this.failAll(new Error("SMTP timeout.")));
    await new Promise((resolve, reject) => {
      secureSocket.once("secureConnect", resolve);
      secureSocket.once("error", reject);
    });
  }

  close() {
    try { this.socket.destroy(); } catch { /* socket da dong */ }
  }
}

export async function sendMail({ to, subject, text }, config = mailConfigFromEnv()) {
  if (!to || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    throw new Error("Dia chi email nhan khong hop le.");
  }
  const conn = await SmtpConnection.connect(config);
  try {
    const ehlo = await conn.command("EHLO flood-map", 250);
    conn.rememberCapabilities(ehlo);
    if (!config.secure && conn.capabilities.has("STARTTLS")) {
      await conn.command("STARTTLS", 220);
      await conn.upgradeToTls();
      const ehlo2 = await conn.command("EHLO flood-map", 250);
      conn.rememberCapabilities(ehlo2);
    }
    if (config.user && config.pass && conn.capabilities.has("AUTH")) {
      await conn.command("AUTH LOGIN", 334);
      await conn.command(Buffer.from(config.user, "utf8").toString("base64"), 334);
      await conn.command(Buffer.from(config.pass, "utf8").toString("base64"), 235);
    }
    await conn.command(`MAIL FROM:<${extractAddress(config.from)}>`, 250);
    await conn.command(`RCPT TO:<${to}>`, [250, 251]);
    await conn.command("DATA", 354);
    const dataPromise = conn.nextResponse();
    conn.socket.write(buildMessage(config.from, to, subject, text) + ".\r\n");
    const dataRes = await dataPromise;
    if (dataRes.code !== 250) throw new Error(`SMTP: DATA tra ${dataRes.code} (can 250).`);
    await conn.command("QUIT", 221);
  } finally {
    conn.close();
  }
}

export async function sendAlertEmails(recipients, report) {
  if (!recipients?.length) return { sent: 0, failed: 0 };
  const config = mailConfigFromEnv();
  let sent = 0;
  let failed = 0;
  for (const recipient of recipients) {
    try {
      await sendMail({
        to: recipient.email,
        subject: `Co diem ngap moi gan ban: ${report.address}`,
        text: `Ban do diem ngap vua ghi nhan mot diem ngap moi trong khu vuc ban theo doi.\n\nDia diem: ${report.address}\nMuc nuoc: ${report.waterLevelCm} cm\nToa do: ${report.latitude}, ${report.longitude}\nThoi gian: ${report.createdAt}\n\nMo ung dung de xem chi tiet tren ban do.`,
      }, config);
      sent += 1;
    } catch (err) {
      failed += 1;
      console.error("Gui email canh bao ngap that bai:", recipient.email, err.code ?? err.message);
    }
  }
  return { sent, failed };
}
