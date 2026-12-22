import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, randomInt } from "node:crypto";
import { once } from "node:events";
import argon from "argon2";
import sharp from "sharp";
import request from "supertest";
import { io } from "socket.io-client";
import { app, server } from "../backend/server.js";
import { db, sql, options, env } from "../backend/db.js";

assert(
  options.database.endsWith("_test") && env.NODE_ENV !== "production" &&
    env.MAIL_MODE === "console" && env.MEDIA_MODE === "local",
  "Use an isolated *_test database with console mail and local media.",
);

const post = (client, path, body) => client.post("/api/" + path).set("X-Quest", "1").send(body);
const feed = async (client) => (await client.get("/api/feed").expect(200)).body;
const password = randomUUID();
const email = () => randomUUID() + "@quest.edu.pk";
async function account(admin = false) {
  const client = request.agent(app);
  const address = email();
  const { insertId: id } = await sql(
    "INSERT INTO users(email,full_name,role,department_id,phone,password_hash,verified,admin) VALUES(?,?,'Staff',1,?,?,1,?)",
    [address, "Test Member", "03000000000", await argon.hash(password), Number(admin)],
  );
  const login = (agent) => post(agent, "auth/login", { email: address.toUpperCase(), password }).expect(200);
  const { headers } = await login(client);
  return { client, id, login, cookie: headers["set-cookie"][0].split(";")[0] };
}
const lost = {
  kind: "Lost", title: "Striped notebook", description: "White cover",
  event_date: "2024-02-29", event_time: "10:00", category_id: 6,
  location_id: 1, color: "Green", private_detail: "small mark",
};
const found = { ...lost, kind: "Found", office_id: 1 };
const report = async (who, fields) => (await post(who, "report", fields).expect(200)).body.id;
const status = (who, key, value) => post(who, "report/" + key + "/status", { status: value }).expect(200);
let owner, finder, admin;
before(async () => {
  owner = (await account()).client;
  finder = (await account()).client;
  admin = (await account(true)).client;
});
after(async () => {
  if (server.listening) await new Promise((resolve) => server.close(resolve));
  await db.end();
});

test("logout disconnects all sockets for that session and preserves another login", async (t) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const user = await account();
  const other = request.agent(app);
  const second = (await user.login(other)).headers["set-cookie"][0].split(";")[0];
  const url = "http://127.0.0.1:" + server.address().port;
  const wait = (s, event) => once(s, event, { signal: AbortSignal.timeout(5000) });
  const connect = (cookie) => {
    const socket = io(url, {
      extraHeaders: { Cookie: cookie }, transports: ["websocket"],
      reconnection: false, forceNew: true, autoConnect: false,
    });
    t.after(() => { socket.disconnect(); });
    return socket;
  };
  const sockets = [user.cookie, user.cookie, second].map(connect);
  await Promise.all(sockets.map((s) => {
    const ready = wait(s, "connect");
    s.connect();
    return ready;
  }));
  const disconnected = sockets.slice(0, 2).map((s) => wait(s, "disconnect"));
  await post(user.client, "logout", {}).expect(200);
  for (const [reason] of await Promise.all(disconnected)) assert.equal(reason, "io server disconnect");
  await user.client.get("/api/feed").expect(401);
  const revoked = connect(user.cookie);
  const denied = wait(revoked, "connect_error");
  revoked.connect();
  await denied;
  await other.get("/api/feed").expect(200);
  const refresh = wait(sockets[2], "refresh");
  await post(finder, "message", { report: await report(other, lost), body: "Test" }).expect(200);
  await refresh;
  const suspended = wait(sockets[2], "disconnect");
  await post(admin, "admin", { action: "user", id: user.id, active: false }).expect(200);
  await suspended;
});

test("restoring a hidden report matches new candidates without duplicate alerts", async () => {
  const key = await report(owner, lost);
  const hide = (hidden) => post(admin, "admin", { action: "report", id: key, hidden }).expect(200);
  await hide(true);
  const candidate = await report(finder, found);
  const matches = async () => (await feed(owner)).matches.filter(
    (m) => m.lost_id === key && m.found_id === candidate,
  );
  assert.equal((await matches()).length, 0);
  await hide(false);
  assert.equal((await matches())[0].score, 100);
  await hide(true);
  await hide(false);
  assert.equal((await matches()).length, 1);
  const alerts = (await feed(owner)).alerts.filter((a) => a.target === "item/" + candidate);
  assert.equal(alerts.length, 1);
});

test("inactive offices may be retained but cannot receive new handovers", async () => {
  const office = { name: "Test " + randomUUID(), sample: true, active: true, action: "office" };
  await post(admin, "admin", office).expect(200);
  const { id } = (await feed(admin)).offices.find((o) => o.name === office.name);
  const plan = { ...found, office_id: id };
  const received = { ...plan, received: "yes", instructions: "Visit reception" };
  const pending = await report(finder, plan);
  const completed = await report(finder, received);
  await post(admin, "admin", { ...office, id, active: false }).expect(200);
  await report(finder, { ...received, id: completed, title: "Updated notebook" });
  await report(finder, { ...plan, id: pending, title: "Pending notebook" });
  await post(finder, "report", plan).expect(400);
  await post(finder, "report", { ...received, id: pending }).expect(400);
  await post(finder, "report", { ...received, id: completed, office_id: 1 }).expect(400);
  await post(finder, "report", { ...plan, id: completed }).expect(400);
  const saved = (await feed(finder)).items.find((a) => a.id === completed);
  assert.equal(saved.title, "Updated notebook");
  assert.equal(saved.office_id, id);
  assert(saved.submitted_at);
});

test("withdrawal removes closed listing access and keeps active listings visible", async () => {
  const png = await sharp({ create: { width: 8, height: 8, channels: 3, background: "blue" } }).png().toBuffer();
  const { body: { id } } = await finder.post("/api/report").set("X-Quest", "1")
    .field({ ...found, received: "yes", instructions: "Visit reception" })
    .attach("listing", png, "test.png").expect(200);
  const claim = "report/" + id + "/claim";
  await post(owner, claim, { state: "Requested", proof_text: "Test mark" }).expect(200);
  await post(owner, claim, { state: "Withdrawn" }).expect(200);
  const item = async (client) => (await feed(client)).items.find((i) => i.id === id);
  const image = "/api/image/" + (await item(owner)).photos[0];
  await owner.get(image).expect(200);
  for (const action of ["Archived", "Returned"]) {
    await status(finder, id, action);
    assert.equal(await item(owner), undefined);
    await owner.get(image).expect(404);
    assert.equal((await item(finder)).status, action);
    await finder.get(image).expect(200);
    if (action === "Archived") await status(finder, id, "Active");
  }
});

test("archived conversations keep history, reject replies and reopen with the listing", async () => {
  const key = await report(owner, lost);
  const chat = (await post(finder, "message", { report: key, body: "Test" }).expect(200)).body.id;
  const readOnly = async (client) => (await feed(client)).chats.find((c) => c.id === chat).read_only;
  await status(owner, key, "Archived");
  for (const client of [owner, finder]) {
    assert.equal(await readOnly(client), 1);
    await post(client, "message", { chat, body: "Reply" }).expect(400);
    assert.equal((await client.get("/api/chat/" + chat).expect(200)).body.messages.length, 1);
  }
  await status(owner, key, "Active");
  assert.equal(await readOnly(finder), 0);
  await post(finder, "message", { chat, body: "Reply" }).expect(200);
});

test("registration normalizes university email and validates departments before consuming OTP", async () => {
  const client = request.agent(app);
  const address = email();
  const code = String(randomInt(100000, 1000000));
  await sql("INSERT INTO email_otps VALUES (?,'signup',?,NOW()+INTERVAL 10 MINUTE,0)", [address, await argon.hash(code)]);
  const profile = {
    email: " " + address.toUpperCase() + " ", password, confirmation: password, code,
    role: "Staff", full_name: "Test Staff", phone: "03000000000", department_id: 2147483647,
  };
  await post(client, "auth/signup", profile).expect(400);
  await post(client, "auth/signup", { ...profile, department_id: 1 }).expect(200);
  await post(client, "profile", { ...profile, full_name: "Invalid change" }).expect(400);
  const { user } = (await client.get("/api/session")).body;
  assert.equal(user.email, address);
  assert.equal(user.full_name, profile.full_name);
  assert.equal(user.department_id, 1);
  await post(admin, "admin", { action: "office", name: "Test", sample: true, department_id: 2147483647 }).expect(400);
});

test("calendar validation rejects rollover dates and accepts leap days", async () => {
  for (const event_date of ["2026-02-30", "2025-02-29", "2024-04-31", "0000-01-01", "2024-13-01"])
    await post(owner, "report", { ...lost, event_date }).expect(400);
  const key = await report(owner, lost);
  assert.equal((await feed(owner)).items.find((i) => i.id === key).event_date, "2024-02-29");
});

test("confirmed handovers need nonblank instructions on create and edit", async () => {
  const id = await report(finder, found);
  for (const instructions of [undefined, "", "   "]) {
    const handover = { ...found, received: "yes", instructions };
    await post(finder, "report", handover).expect(400);
    await post(finder, "report", { ...handover, id }).expect(400);
  }
  await report(finder, { ...found, id, received: "yes", instructions: "Visit the desk" });
  await post(finder, "report", { ...found, id, received: "yes", instructions: " " }).expect(400);
  assert.equal((await feed(finder)).items.find((i) => i.id === id).instructions, "Visit the desk");
});
