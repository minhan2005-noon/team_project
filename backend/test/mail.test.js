import test from "node:test";
import assert from "node:assert/strict";
import net from "node:net";
import { mailConfigFromEnv, sendMail } from "../src/mail.js";

// May SMTP gia toi thieu: chao hoi, EHLO, AUTH LOGIN, MAIL/RCPT/DATA/QUIT.
function startFakeSmtp(t) {
  const seen = { auth: false, message: "" };
  const server = net.createServer(socket => {
    socket.write("220 test smtp ready\r\n");
    let buffer = "";
    let dataMode = false;
    let authStep = 0;
    socket.on("data", chunk => {
      buffer += chunk.toString("latin1");
      let idx;
      while ((idx = buffer.indexOf("\r\n")) >= 0) {
        const line = buffer.slice(0, idx);
        buffer = buffer.slice(idx + 2);
        if (dataMode) {
          if (line === ".") {
            dataMode = false;
            socket.write("250 OK queued\r\n");
          } else {
            seen.message += line + "\n";
          }
          continue;
        }
        const [verb] = line.split(" ");
        if (verb === "EHLO") socket.write("250-localhost\r\n250-AUTH LOGIN PLAIN\r\n250 OK\r\n");
        else if (verb === "AUTH") { seen.auth = true; authStep = 1; socket.write("334 VXNlcm5hbWU6\r\n"); }
        else if (authStep === 1) { authStep = 2; socket.write("334 UGFzc3dvcmQ6\r\n"); }
        else if (authStep === 2) { authStep = 0; socket.write("235 OK\r\n"); }
        else if (verb === "MAIL") socket.write("250 OK\r\n");
        else if (verb === "RCPT") socket.write("250 OK\r\n");
        else if (verb === "DATA") { dataMode = true; socket.write("354 End data\r\n"); }
        else if (verb === "QUIT") socket.write("221 Bye\r\n");
        else socket.write("500 unknown\r\n");
      }
    });
  });
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      t.after(() => new Promise(done => server.close(done)));
      resolve({ seen, port: server.address().port });
    });
  });
}

const baseConfig = port => ({ host: "127.0.0.1", port, secure: false, user: "", pass: "", from: "Ban do diem ngap <noreply@flood.test>" });

test("sendMail gui duoc mail qua SMTP gia (khong auth)", async t => {
  const { seen, port } = await startFakeSmtp(t);
  await sendMail({ to: "a@example.test", subject: "Co diem ngap moi", text: "Muc nuoc: 25 cm" }, baseConfig(port));
  assert.equal(seen.auth, false);
  assert.match(seen.message, /To: a@example\.test/);
  assert.match(seen.message, /Subject: Co diem ngap moi/);
  assert.match(seen.message, /Muc nuoc: 25 cm/);
});

test("sendMail gui duoc mail co AUTH LOGIN va tieu de tieng Viet", async t => {
  const { seen, port } = await startFakeSmtp(t);
  await sendMail(
    { to: "b@example.test", subject: "Có điểm ngập mới gần bạn: Hậu Giang", text: "Xin chao" },
    { ...baseConfig(port), user: "user@example.test", pass: "secret" },
  );
  assert.equal(seen.auth, true);
  assert.match(seen.message, /Subject: =\?UTF-8\?B\?/);
});

test("sendMail tu choi khi khong noi duoc SMTP", async () => {
  await assert.rejects(
    sendMail({ to: "a@example.test", subject: "x", text: "y" }, baseConfig(1)),
    /ECONNREFUSED/,
  );
});

test("sendMail tu choi dia chi nhan sai dinh dang", async t => {
  const { port } = await startFakeSmtp(t);
  await assert.rejects(
    sendMail({ to: "khong-phai-email", subject: "x", text: "y" }, baseConfig(port)),
    /khong hop le/,
  );
});

test("mailConfigFromEnv dung mac dinh mailpit va Gmail", () => {
  assert.deepEqual(
    mailConfigFromEnv({}),
    { host: "mailpit", port: 1025, secure: false, user: "", pass: "", from: "Ban do diem ngap <noreply@flood.test>" },
  );
  assert.equal(mailConfigFromEnv({ SMTP_HOST: "smtp.gmail.com" }).port, 587);
  assert.equal(mailConfigFromEnv({ SMTP_HOST: "smtp.gmail.com", SMTP_PORT: "465" }).secure, true);
  assert.equal(mailConfigFromEnv({ SMTP_HOST: "mailpit", SMTP_PORT: "1025" }).port, 1025);
});
