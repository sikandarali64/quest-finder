import { Router } from "express";
import { rateLimit } from "express-rate-limit";
import argon from "argon2";
import { createHash, randomBytes, randomInt } from "node:crypto";
import nodemailer from "nodemailer";
import { sql, env, prod, check, str, departmentId, transaction } from "./db.js";
const mailer =
  env.MAIL_MODE === "smtp"
    ? nodemailer.createTransport({
        host: env.SMTP_HOST,
        port: +env.SMTP_PORT || 587,
        secure: +env.SMTP_PORT === 465,
        requireTLS: true,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS },
      })
    : null;
if (
  prod &&
  (!mailer ||
    !env.SMTP_HOST ||
    !env.SMTP_PASS ||
    !env.SMTP_USER ||
    !env.MAIL_FROM ||
    !env.APP_URL?.startsWith("https://") ||
    !env.DB_PASSWORD)
)
  throw Error("Configure production SMTP, HTTPS and database settings.");
export async function mail(to, subject, text) {
  if (mailer)
    return mailer.sendMail({ from: env.MAIL_FROM, to, subject, text });
  if (env.NODE_ENV !== "test") console.log("[Local mail]", to, subject, text);
}
export const auth = Router();
export const token = (cookie) =>
  createHash("sha256")
    .update(cookie?.match(/(?:^|; *)quest=([a-f0-9]{64})(?:;|$)/)?.[1] || "")
    .digest("hex");
export async function identity(cookie) {
  const [u] = await sql(
    "SELECT u.id,full_name,email,phone,role,roll_no,department_id,admin FROM users u JOIN sessions s ON s.user_id=u.id WHERE token=? AND expires>NOW() AND verified AND active",
    [token(cookie)],
  );
  return u;
}
async function session(r, res, uid) {
  const raw = randomBytes(32).toString("hex");
  const previous = token(r.headers.cookie);
  await sql("DELETE FROM sessions WHERE token=? OR expires<=NOW()", [previous]);
  r.app.locals.disconnectSession(previous);
  await sql("INSERT INTO sessions VALUES (?,?,NOW()+INTERVAL 12 HOUR)", [
    token("quest=" + raw),
    uid,
  ]);
  res
    .cookie("quest", raw, {
      httpOnly: true,
      secure: prod,
      sameSite: "strict",
      maxAge: 43200000,
    })
    .json({ ok: true });
}
const address = (v) => {
  const a = str(v, 150, 1).toLowerCase();
  check(
    /^[a-z0-9._+-]+@quest[.]edu[.]pk$/.test(a),
    "Use your official @quest.edu.pk email.",
  );
  return a;
};
export const phone = (v) => {
  v = str(v, 22, 7);
  check(
    /^\+?[0-9 -]+$/.test(v) && v.replace(/\D/g, "").length >= 7,
    "Check your phone number.",
  );
  return v;
};
auth.get("/session", async (r, res) =>
  res.json({
    user: (await identity(r.headers.cookie)) || null,
    local: !mailer,
    departments: await sql("SELECT * FROM departments ORDER BY name"),
  }),
);
auth.post("/logout", async (r, res) => {
  const current = token(r.headers.cookie);
  await sql("DELETE FROM sessions WHERE token=?", [current]);
  r.app.locals.disconnectSession(current);
  res.clearCookie("quest").json({ ok: true });
});
auth.use(
  "/auth",
  rateLimit({
    limit: 24,
    windowMs: 900000,
    message: { error: "Too many attempts. Try again in 15 minutes." },
  }),
);
auth.post(
  "/auth/code",
  rateLimit({
    limit: 6,
    windowMs: 600000,
    message: { error: "Please wait before requesting another code." },
  }),
  async (r, res) => {
    const email = address(r.body.email),
      p = r.body.purpose;
    check(["signup", "reset"].includes(p));
    const value = String(randomInt(100000, 1000000));
    const hash = await argon.hash(value);
    const [user] = await sql("SELECT id FROM users WHERE email=?", [email]);
    if (!!user === (p === "reset")) {
      await sql(
        "INSERT INTO email_otps VALUES (?,?,?,NOW()+INTERVAL 10 MINUTE,0) ON DUPLICATE KEY UPDATE digest=?,expires=NOW()+INTERVAL 10 MINUTE,attempts=0",
        [email, p, hash, hash],
      );
      await mail(
        email,
        "QUEST Finder · " + p,
        "Your code is " +
          value +
          ". It expires in ten minutes. Do not share it.",
      );
    }
    res.json({ ok: true });
  },
);
async function consume(email, p, code) {
  const valid = await transaction(async (q) => {
    const [rec] = await q(
      "SELECT digest FROM email_otps WHERE email=? AND purpose=? AND expires>NOW() AND attempts<5 FOR UPDATE",
      [email, p],
    );
    if (!rec) return false;
    if (!(await argon.verify(rec.digest, str(code, 6)))) {
      await q(
        "UPDATE email_otps SET attempts=attempts+1 WHERE email=? AND purpose=?",
        [email, p],
      );
      return false;
    }
    await q("DELETE FROM email_otps WHERE email=? AND purpose=?", [email, p]);
    return true;
  });
  check(valid, "Invalid or expired code. Request another code if necessary.");
}
auth.post("/auth/:mode", async (r, res) => {
  const b = r.body,
    email = address(b.email),
    mode = r.params.mode;
  check(
    typeof b.password === "string" &&
      b.password.length >= 10 &&
      b.password.length <= 128,
    "Use 10–128 characters.",
  );
  if (mode === "login") {
    const [u] = await sql("SELECT * FROM users WHERE email=?", [email]);
    check(
      u?.active &&
        u.verified &&
        (await argon.verify(u.password_hash, b.password)),
      "Check your login details or account status.",
      401,
    );
    return session(r, res, u.id);
  }
  check(
    ["reset", "signup"].includes(mode) && b.confirmation === b.password,
    "Passwords must match.",
  );
  const hash = await argon.hash(b.password, { type: argon.argon2id });
  if (mode === "reset") {
    await consume(email, mode, b.code);
    const uid = await transaction(async (q) => {
      await q("UPDATE users SET password_hash=? WHERE email=?", [hash, email]);
      const [user] = await q("SELECT id FROM users WHERE email=?", [email]);
      check(user, "Invalid or expired code.");
      await q("DELETE FROM sessions WHERE user_id=?", [user.id]);
      return user.id;
    });
    r.app.locals.disconnectUser(uid);
    return res.json({ ok: true });
  }
  check(
    ["Student", "Faculty", "Staff"].includes(b.role),
    "Choose your university role.",
  );
  const values = [
    email,
    str(b.full_name, 80, 2),
    b.role,
    await departmentId(b.department_id),
    b.role === "Student" ? str(b.roll_no, 35, 2) : null,
    phone(b.phone),
    hash,
    Number(email === env.ADMIN_EMAIL?.trim().toLowerCase()),
  ];
  await consume(email, mode, b.code);
  const result = await sql(
    "INSERT INTO users(email,full_name,role,department_id,roll_no,phone,password_hash,admin,verified) VALUES (?,?,?,?,?,?,?,?,1)",
    values,
  );
  await session(r, res, result.insertId);
});
