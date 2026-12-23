import "dotenv/config";
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import argon from "argon2";
import request from "supertest";
import sharp from "sharp";

assert(process.env.DB_NAME?.endsWith("_test") && process.env.NODE_ENV !== "production" &&
  process.env.VERCEL !== "1" && process.env.MAIL_MODE === "console" &&
  process.env.MEDIA_MODE === "local", "Use a disposable *_test database with local mail and media.");
process.env.QUEST_SERVERLESS = "true";
const { default: app } = await import("../api/server.js");
const { db, sql } = await import("../backend/db.js");
const { server } = await import("../backend/server.js");
const { sharedStore, vercelClient } = await import("../backend/limits.js");
const post = (client, path) => client.post("/api/" + path).set("X-Quest", "1");
const owner = request.agent(app), peer = request.agent(app);
let uid, other, photo;
const report = {
  title: "Fabric bag", description: "Green strap", category_id: 6, location_id: 1,
  event_date: "2024-02-29", event_time: "11:11", kind: "Lost", private_detail: "Inner tag",
};
async function register(client) {
  const email = randomUUID() + "@quest.edu.pk", password = randomUUID();
  const result = await sql(
    "INSERT INTO users(email,full_name,role,department_id,phone,password_hash,verified) VALUES(?,'Tester','Staff',1,'03000000000',?,1)",
    [email, await argon.hash(password)],
  );
  await post(client, "auth/login").send({ email, password }).expect(200);
  return result.insertId;
}
before(async () => {
  const ddl = await readFile("database/vercel.sql", "utf8");
  for (const statement of ddl.split(";").filter((s) => s.trim())) await db.query(statement);
  uid = await register(owner);
  other = await register(peer);
  photo = await sharp({ create: { width: 4, height: 5, channels: 3, background: "green" } }).png().toBuffer();
});
after(() => db.end());

test("Vercel entry uses polling without a socket listener and enforces origin and session checks", async () => {
  assert.equal(server.listenerCount("upgrade"), 0);
  const { body, headers } = await owner.get("/api/session").expect(200);
  assert.equal(body.polling, true);
  assert.equal(body.user.id, uid);
  assert.match(headers["cache-control"], /no-store/);
  await post(owner, "read").set("Origin", "https://example.org").send({}).expect(403);
  await request(app).get("/api/feed").expect(401);
  await request(app).post("/api/upload").set("X-Quest", "1").expect(401);
  await owner.post("/api/upload").expect(403);
});

test("independent limiter instances share counts and use verified client IPs", async () => {
  const scope = randomUUID();
  const a = sharedStore(scope, 60000), b = sharedStore(scope, 60000);
  const hits = await Promise.all([a.increment("client"), b.increment("client")]);
  assert.deepEqual(hits.map((r) => r.totalHits).sort(), [1, 2]);
  assert.equal((await b.increment("other")).totalHits, 1);
  await a.resetKey("client");
  assert.equal((await b.increment("client")).totalHits, 1);
  assert.equal(vercelClient({ get: (h) => h === "x-vercel-forwarded-for" ? "192.0.2.1" : "192.0.2.2" }), "192.0.2.1");
  assert.equal(vercelClient({ get: () => "192.0.2.1, 192.0.2.2" }), "unknown");
});

const part = 3 * 1024 * 1024;
const start = (data, scope = "listing", size = data.length) => post(owner, "upload")
  .field("scope", scope).field("size", String(size)).attach("part", data.subarray(0, part), "photo.png");
const finish = (client, id, rest) => post(client, "upload").field("id", id).attach("part", rest, "photo.png");
const submit = (client, uploads, fields = {}) =>
  post(client, "report").send({ ...report, uploads, ...fields });

test("upload parts are private, size limited, validated by Sharp, expiring and one use", async () => {
  await start(photo, "proof", 5 * 1024 * 1024 + 1).expect(400);
  await start(photo, "invalid").expect(400);
  const bad = (await start(Buffer.from("invalid")).expect(200)).body.id;
  await submit(owner, [bad]).expect(400);
  const id = (await start(photo).expect(200)).body.id;
  await submit(peer, [id]).expect(400);
  await submit(owner, [id, id]).expect(400);
  await sql("UPDATE quest_uploads SET expires=NOW() WHERE id=?", [id]);
  await submit(owner, [id]).expect(400);
  const restricted = (await start(photo).expect(200)).body.id;
  const [category] = await sql("SELECT id FROM categories WHERE name='Keys'");
  await submit(owner, [restricted], { category_id: category.id }).expect(400);
});

test("four 5 MiB photos use bounded requests and preserve private proof permissions", async () => {
  const full = Buffer.alloc(5 * 1024 * 1024);
  photo.copy(full);
  const ids = [];
  for (const scope of ["listing", "listing", "listing", "proof"]) {
    const id = (await start(full, scope).expect(200)).body.id;
    if (!ids.length) {
      await submit(owner, [id]).expect(400);
      await finish(peer, id, full.subarray(part)).expect(400);
    }
    await finish(owner, id, full.subarray(part)).expect(200);
    ids.push(id);
  }
  const result = await submit(owner, ids).expect(200);
  await submit(owner, ids).expect(400);
  const data = (await owner.get("/api/feed").expect(200)).body;
  const item = data.items.find((r) => r.id === result.body.id);
  assert.equal(item.photos.length, 3);
  await peer.get("/api/image/" + item.photos[0]).expect(200);
  await peer.get("/api/image/" + item.proof_image).expect(404);
  await owner.get("/api/image/" + item.proof_image).expect(200);
  const [row] = await sql("SELECT COUNT(*) n FROM quest_uploads WHERE user_id=? AND expires>NOW()", [uid]);
  assert.equal(row.n, 0);
});

test("polling retrieves new messages and refuses a revoked session", async () => {
  const lost = (await post(owner, "report").send(report).expect(200)).body.id;
  const chat = (await post(peer, "message").send({ report: lost, body: "Found it" }).expect(200)).body.id;
  const feed = (await owner.get("/api/feed").expect(200)).body;
  assert.equal(Number(feed.chats.find((c) => c.id === chat).message_count), 1);
  const history = (await owner.get("/api/chat/" + chat).expect(200)).body;
  assert.equal(history.messages[0].body, "Found it");
  await sql("DELETE FROM sessions WHERE user_id=?", [other]);
  await peer.get("/api/feed").expect(401);
  await owner.get("/api/feed").expect(200);
});

test("the private schedule removes only expired helper rows while report maintenance is paused", async () => {
  const { POST } = await import("../api/maintenance.js");
  const url = "https://example.org/api/maintenance";
  assert.equal((await POST(new Request(url, { method: "POST" }))).status, 400);
  const a = (await start(photo).expect(200)).body.id;
  const b = (await start(photo).expect(200)).body.id;
  await sql("UPDATE quest_uploads SET expires=NOW() WHERE id=?", [a]);
  const reportId = (await post(owner, "report").send(report).expect(200)).body.id;
  await sql("UPDATE reports SET active_since=NOW()-INTERVAL 100 DAY WHERE id=?", [reportId]);
  const response = await POST(new Request(url, {
    method: "POST",
    headers: {
      "ce-specversion": "1.0", "ce-type": "com.vercel.schedule.v1beta",
      "ce-source": "test", "ce-id": randomUUID(), "ce-vssscheduledat": new Date().toISOString(),
      "ce-vssscheduleid": randomUUID(), "ce-vssschedulename": "housekeeping",
      "ce-vssnamespace": "default", "ce-vssschedulesource": "static", "ce-vssexpression": "0 * * * *",
    },
  }));
  assert.equal(response.status, 200);
  const rows = await sql("SELECT id FROM quest_uploads WHERE id IN (?,?)", [a, b]);
  assert(rows.length === 1 && rows[0].id === b);
  const [kept] = await sql("SELECT status,reminded FROM reports WHERE id=?", [reportId]);
  assert.equal(kept.status, "Active");
  assert.equal(kept.reminded, 0);
});
