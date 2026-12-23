import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createMailer } from "../backend/mail.js";

const gmail = {
  NODE_ENV: "production",
  MAIL_MODE: "gmail_api",
  MAIL_FROM: "QUEST Finder <sender@example.org>",
  GMAIL_CLIENT_ID: randomUUID(),
  GMAIL_CLIENT_SECRET: randomUUID(),
  GMAIL_REFRESH_TOKEN: randomUUID(),
};
const mail = {
  from: gmail.MAIL_FROM,
  to: "student@example.org",
  subject: "QUEST Finder · signup",
  text: "Example message",
};

function mockGoogle(t, statuses = []) {
  const calls = { refreshes: 0, messages: [] };
  let access;
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.method, "POST");
    assert.equal(options.redirect, "error");
    assert(options.signal instanceof AbortSignal);
    if (url === "https://oauth2.googleapis.com/token") {
      const form = options.body;
      assert(form instanceof URLSearchParams);
      assert(form.get("client_id") === gmail.GMAIL_CLIENT_ID);
      assert(form.get("client_secret") === gmail.GMAIL_CLIENT_SECRET);
      assert(form.get("refresh_token") === gmail.GMAIL_REFRESH_TOKEN);
      assert.equal(form.get("grant_type"), "refresh_token");
      calls.refreshes++;
      await new Promise((resolve) => setImmediate(resolve));
      access = randomUUID();
      return Response.json({ access_token: access, expires_in: 3600 });
    }
    assert.equal(url, "https://gmail.googleapis.com/gmail/v1/users/me/messages/send");
    assert(access && options.headers.Authorization === "Bearer " + access);
    assert.equal(options.headers["Content-Type"], "application/json");
    const { raw } = JSON.parse(options.body);
    assert(/^[A-Za-z0-9_-]+$/.test(raw));
    calls.messages.push(Buffer.from(raw, "base64url").toString());
    return new Response(null, { status: statuses.shift() ?? 200 });
  });
  return calls;
}

test("Gmail sends MIME mail, shares concurrent refreshes and renews before expiry", async (t) => {
  const calls = mockGoogle(t);
  const mailer = createMailer(gmail);
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  await Promise.all([mailer.sendMail(mail), mailer.sendMail(mail)]);
  await mailer.sendMail({ ...mail, subject: "QUEST Finder · Update" });
  assert.equal(calls.refreshes, 1);
  assert.equal(calls.messages.length, 3);
  const [message] = calls.messages;
  assert(message.includes("From: " + mail.from + "\r\n"));
  assert(message.includes("To: " + mail.to + "\r\n"));
  assert(message.includes("Subject: =?UTF-8?"));
  assert(message.includes("\r\n\r\n" + mail.text));
  assert(!message.includes(gmail.GMAIL_REFRESH_TOKEN));
  now += 3570 * 1000;
  await mailer.sendMail(mail);
  assert.equal(calls.refreshes, 2);
  assert.equal(calls.messages.length, 4);
});

test("Gmail refreshes and retries the same message once on 401", async (t) => {
  const calls = mockGoogle(t, [401, 200]);
  await createMailer(gmail).sendMail(mail);
  assert.equal(calls.refreshes, 2);
  assert.equal(calls.messages.length, 2);
  assert(calls.messages[0] === calls.messages[1]);
});

test("Gmail stops on a second 401 and never retries ambiguous failures", async (t) => {
  const calls = mockGoogle(t, [401, 401, 503]);
  const mailer = createMailer(gmail);
  await assert.rejects(mailer.sendMail(mail), { code: "GMAIL_DELIVERY_FAILED" });
  assert.equal(calls.messages.length, 2);
  await assert.rejects(mailer.sendMail(mail), { code: "GMAIL_DELIVERY_FAILED" });
  assert.equal(calls.messages.length, 3);
  assert.equal(calls.refreshes, 3);
});

test("OAuth failures are sanitized and do not poison subsequent refreshes", async (t) => {
  const mailer = createMailer(gmail);
  const responses = [
    () => new Response(gmail.GMAIL_CLIENT_SECRET, { status: 400 }),
    () => new Response(gmail.GMAIL_REFRESH_TOKEN),
    () => Response.json({ expires_in: 3600 }),
    () => { throw Error(gmail.GMAIL_CLIENT_SECRET); },
  ];
  const mock = t.mock.method(globalThis, "fetch", () => responses.shift()());
  for (let i = 0; i < 4; i++) {
    await assert.rejects(mailer.sendMail(mail), (error) =>
      error.message === "Gmail delivery failed." && !error.cause && !error.public,
    );
  }
  assert.equal(mock.mock.callCount(), 4);
  mock.mock.restore();
  const calls = mockGoogle(t);
  await mailer.sendMail(mail);
  assert.equal(calls.refreshes, 1);
});

test("mail configuration fails closed and keeps local console delivery out of production", () => {
  for (const key of ["MAIL_FROM", "GMAIL_CLIENT_ID", "GMAIL_CLIENT_SECRET", "GMAIL_REFRESH_TOKEN"]) {
    assert.throws(() => createMailer({ ...gmail, [key]: " " }), new RegExp(key));
  }
  assert.throws(() => createMailer({ ...gmail, MAIL_MODE: "console" }));
  assert.throws(() => createMailer({ MAIL_MODE: "gmial_api" }));
  assert.equal(createMailer({ MAIL_MODE: "console" }), null);
});

test("production SMTP still requires sender and login settings and uses TLS", () => {
  const smtp = {
    NODE_ENV: "production",
    MAIL_MODE: "smtp",
    MAIL_FROM: mail.from,
    SMTP_HOST: "smtp.example.org",
    SMTP_USER: "sender@example.org",
    SMTP_PASS: randomUUID(),
  };
  for (const key of ["SMTP_HOST", "SMTP_USER", "SMTP_PASS", "MAIL_FROM"]) {
    assert.throws(() => createMailer({ ...smtp, [key]: "" }));
  }
  const { options } = createMailer(smtp);
  assert.equal(options.host, smtp.SMTP_HOST);
  assert.equal(options.port, 587);
  assert.equal(options.requireTLS, true);
  assert.equal(options.secure, false);
  assert(options.auth.user === smtp.SMTP_USER && options.auth.pass === smtp.SMTP_PASS);
  assert.equal(createMailer({ ...smtp, SMTP_PORT: "465" }).options.secure, true);
});
