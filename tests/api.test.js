import { test, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import request from "supertest";
import { app } from "../backend/server.js";
import { db, sql, options, env } from "../backend/db.js";
import { maintenance } from "../backend/reports.js";
import argon from "argon2";
import sharp from "sharp";
assert(
  options.database.endsWith("_test") &&
    !["production"].includes(env.NODE_ENV) &&
    env.MAIL_MODE === "console" &&
    env.MEDIA_MODE !== "cloudinary",
  "Use an isolated *_test DB and local mail/media.",
);
const agent = () => request.agent(app),
  a = agent(),
  b = agent(),
  c = agent();
const post = (u, path, data) =>
  u
    .post("/api/" + path)
    .set("X-Quest", "1")
    .send(data);
const get = (u, path = "feed") => u.get("/api/" + path);
const ok = async (p) => {
  const r = await p;
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body;
};
const pw = randomUUID(),
  prefix = randomUUID().slice(0, 8);
async function create(u, n) {
  const email = prefix + n + "@quest.edu.pk";
  const profile = {
    email,
    password: pw,
    confirmation: pw,
    full_name: "Test " + n,
    phone: "03000000000",
    role: "Student",
    department_id: 1,
    roll_no: prefix + n,
    admin: true,
  };
  await ok(post(u, "auth/code", { email, purpose: "signup" }));
  await post(u, "auth/signup", { ...profile, code: "invalid" }).expect(400);
  const code = "567831";
  await sql("UPDATE email_otps SET digest=? WHERE email=?", [
    await argon.hash(code),
    email,
  ]);
  await ok(post(u, "auth/signup", { ...profile, code }));
  const { user } = await ok(get(u, "session"));
  assert.equal(user.admin, 0);
  return user;
}
after(() => db.end());
test("accounts, handovers, private media, matching, moderation and report ownership", async () => {
  await get(a).expect(401);
  await a.post("/api/auth/code").send({}).expect(403);
  await post(a, "auth/code", {
    email: "test@example.org",
    purpose: "signup",
  }).expect(400);
  const owner = await create(a, "owner"),
    finder = await create(b, "finder");
  await create(c, "third");
  await get(b, "admin").expect(403);
  const f = await ok(get(a));
  const base = {
    title: "Olive wallet",
    description: "Small leather wallet",
    event_date: "2026-01-02",
    event_time: "10:05",
    color: "Olive",
    category_id: f.categories.find((x) => x.name === "Wallet").id,
    location_id: 1,
    private_detail: "Hidden pattern",
  };
  const lost = await ok(post(a, "report", { ...base, kind: "Lost" }));
  const key = lost.id;
  await post(b, "report/" + key + "/status", { status: "Recovered" }).expect(
    403,
  );
  await post(b, "report", { ...base, kind: "Lost", id: key }).expect(403);
  const picture = await sharp({
    create: { width: 16, height: 16, channels: 3, background: "red" },
  })
    .png()
    .toBuffer();
  await b
    .post("/api/report")
    .set("X-Quest", "1")
    .field({ ...base, kind: "Found", office_id: 1 })
    .attach("listing", Buffer.from("bad image"), "bad.png")
    .expect(400);
  const found = await ok(
    b
      .post("/api/report")
      .set("X-Quest", "1")
      .field({ ...base, kind: "Found", office_id: 1 })
      .attach("listing", picture, "sample.png")
      .attach("proof", picture, "private.png"),
  );
  const row = (data, i) => data.items.find((x) => x.id === i);
  const first = await ok(get(a));
  assert(
    first.matches.some((m) => m.lost_id === key && m.found_id === found.id),
  );
  const item = row(first, found.id);
  assert.equal(item.office_id, null);
  assert.equal(item.private_detail, null);
  await get(a, "image/" + item.photos[0]).expect(200);
  const privateId = row(await ok(get(b)), found.id).proof_image;
  await get(a, "image/" + privateId).expect(404);
  await get(b, "image/" + privateId).expect(200);
  const path = "report/" + found.id + "/claim";
  await post(a, path, { state: "Requested", proof_text: "private" }).expect(
    403,
  );
  await ok(
    post(b, "report", {
      ...base,
      id: found.id,
      kind: "Found",
      received: "yes",
      office_id: 1,
      instructions: "Ask at desk",
    }),
  );
  await ok(post(a, path, { state: "Requested", proof_text: "private" }));
  await ok(post(a, path, { state: "Unavailable" }));
  await ok(post(a, path, { state: "Requested", proof_text: "private" }));
  await ok(post(a, path, { state: "Collected" }));
  assert.equal(row(await ok(get(a)), found.id).status, "Active");
  const listing = "image/" + item.photos[0];
  await ok(post(b, "report/" + found.id + "/status", { status: "Returned" }));
  await get(a, listing).expect(200);
  await get(b, listing).expect(200);
  await get(c, listing).expect(404);
  await get(a, "image/" + privateId).expect(404);
  await sql("UPDATE reports SET hidden=1 WHERE id=?", [found.id]);
  await get(a, listing).expect(404);
  // Restore the fixture for the archive and retry checks.
  await sql("UPDATE reports SET hidden=0,status='Active',closed_at=NULL WHERE id=?", [found.id]);
  const chat = await ok(post(b, "message", { report: key, body: "Found it" }));
  await get(c, "chat/" + chat.id).expect(403);
  await ok(post(a, "message", { chat: chat.id, body: "Thanks" }));
  assert.equal((await ok(get(b, "chat/" + chat.id))).messages.length, 2);
  await ok(post(a, "block", { chat: chat.id, block: true }));
  await post(b, "message", { chat: chat.id, body: "Hi" }).expect(403);
  await ok(post(a, "abuse", { chat: chat.id, reason: "demo abuse" }));
  await ok(post(a, "report/" + key + "/status", { status: "Recovered" }));
  assert(!row(await ok(get(b)), key));
  await sql("UPDATE users SET admin=1 WHERE id=?", [owner.id]);
  await ok(get(a, "admin"));
  await ok(post(a, "admin", { action: "user", id: finder.id }));
  await get(b).expect(401);
  await sql(
    "UPDATE reports SET active_since=NOW()-INTERVAL 40 DAY WHERE id=?",
    [found.id],
  );
  const reminder = await ok(post(a, "report", { ...base, kind: "Lost" }));
  await sql("UPDATE reports SET active_since=NOW()-INTERVAL 10 DAY WHERE id=?", [reminder.id]);
  const original = db.getConnection;
  let failed = false;
  // Simulate one failed notification inside a real MySQL transaction.
  db.getConnection = async () => {
    const connection = await original.call(db);
    const execute = connection.execute.bind(connection);
    connection.execute = async (query, args) => {
      if (query.startsWith("INSERT INTO notifications") && args[2] === "item/" + found.id) {
        failed = true;
        throw Object.assign(new Error("Test failure"), { code: "TEST_INSERT_FAILURE" });
      }
      return execute(query, args);
    };
    return connection;
  };
  try {
    await maintenance();
  } finally {
    db.getConnection = original;
  }
  assert(failed);
  assert.equal(row(await ok(get(a)), found.id).status, "Active");
  const notices = async (id) => (await sql("SELECT id FROM notifications WHERE target=? AND (body LIKE 'Report archived%' OR body LIKE 'Is your report%')", ["item/" + id])).length;
  assert.equal(await notices(found.id), 0);
  assert.equal(await notices(reminder.id), 1);
  await maintenance();
  await maintenance();
  assert.equal(await notices(found.id), 1);
  assert.equal(await notices(reminder.id), 1);
  await get(a, listing).expect(200);
  await get(c, listing).expect(404);
  assert.equal(row(await ok(get(a)), found.id).status, "Archived");
  await sql("UPDATE claims SET state='Withdrawn' WHERE report_id=?", [found.id]);
  await get(a, listing).expect(404);
  assert.equal(row(await ok(get(a)), found.id), undefined);
  await ok(post(a, "logout", {}));
  await get(a).expect(401);
  await ok(post(a, "auth/login", { email: owner.email, password: pw }));
  await ok(post(a, "auth/code", { email: owner.email, purpose: "reset" }));
  await sql("UPDATE email_otps SET digest=? WHERE email=?", [
    await argon.hash("987654"),
    owner.email,
  ]);
  await ok(
    post(a, "auth/reset", {
      email: owner.email,
      code: "987654",
      password: pw + "a",
      confirmation: pw + "a",
    }),
  );
  await get(a).expect(401);
});
